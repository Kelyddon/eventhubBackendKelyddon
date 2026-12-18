import { UpdateEventUseCase } from "../application/usecases/update-event.usecase"
import { Category } from "../domain/entities/category"
import { Event } from "../domain/entities/event"
import { Venue } from "../domain/entities/venue"
import { AuthenticationRequiredError } from "../domain/errors/authentication-required.error"
import { EventAlreadyStartedError } from "../domain/errors/event-already-started.error"
import { EventNotFoundError } from "../domain/errors/event-not-found.error"
import { ForbiddenError } from "../domain/errors/forbidden.error"
import { ValidationError } from "../domain/errors/validation.error"
import { MemoryCategoryRepository } from "../infrastructure/repositories/memory-category-repository"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"
import { MemoryVenueRepository } from "../infrastructure/repositories/memory-venue-repository"
import { FixedDateGenerator } from "./utils/fixed-date-generator"

describe("Update event", () => {
    const now = new Date("2026-12-14T09:00:00.000Z")
    const owner = { id: "alice", role: "organizer" } as const
    const administrator = { id: "admin", role: "administrator" } as const
    const original = {
        id: "event-1", title: "Meetup", description: "Description",
        startDate: new Date("2027-01-15T18:30:00.000Z"),
        venueId: "venue-1", categoryId: "tech", capacity: 50, price: 1250,
        organizerId: "alice", imageUrl: "https://example.com/image.jpg",
        createdAt: new Date("2026-12-01T09:00:00.000Z"),
        updatedAt: new Date("2026-12-01T09:00:00.000Z"),
    }

    let repository: MemoryEventRepository
    let categoryRepository: MemoryCategoryRepository
    let venueRepository: MemoryVenueRepository
    let useCase: UpdateEventUseCase

    beforeEach(async () => {
        repository = new MemoryEventRepository()
        categoryRepository = new MemoryCategoryRepository([
            new Category({ id: "tech", name: "Technology" }),
            new Category({ id: "music", name: "Music" }),
        ])
        venueRepository = new MemoryVenueRepository([
            new Venue({ id: "venue-1", name: "Hall", city: "Paris" }),
            new Venue({ id: "venue-2", name: "Theater", city: "Lyon" }),
        ])
        useCase = new UpdateEventUseCase(repository, categoryRepository, venueRepository, new FixedDateGenerator(now))
        await repository.save(new Event(original))
    })

    it("updates requested fields for the owner and preserves system fields", async () => {
        const changes = {
            title: "New title", description: "New description",
            startDate: new Date("2027-02-15T18:30:00Z"),
            venueId: "venue-2", categoryId: "music", capacity: 100,
            price: "0.29", imageUrl: null,
            id: "forged", organizerId: "other", createdAt: new Date(0),
        }
        const result = await useCase.execute(original.id, owner, changes)
        expect(result.props).toEqual({
            ...original, title: changes.title, description: changes.description,
            startDate: changes.startDate, venueId: changes.venueId, categoryId: changes.categoryId,
            capacity: changes.capacity, price: 29, imageUrl: null, updatedAt: now,
        })
        expect((await repository.findById(original.id))?.props).toEqual(result.props)
    })

    it("allows an administrator to update another user's event without changing omitted fields", async () => {
        const result = await useCase.execute(original.id, administrator, { title: "Moderated" })
        expect(result.props).toEqual({ ...original, title: "Moderated", updatedAt: now })
    })

    it.each([
        [null, AuthenticationRequiredError],
        [{ id: "bob", role: "participant" } as const, ForbiddenError],
        [{ id: "bob", role: "organizer" } as const, ForbiddenError],
    ])("rejects unauthorized actors without saving", async (actor, error) => {
        const update = jest.spyOn(repository, "update")
        await expect(useCase.execute(original.id, actor, { title: "New" })).rejects.toBeInstanceOf(error)
        expect(update).not.toHaveBeenCalled()
        expect((await repository.findById(original.id))?.props).toEqual(original)
    })

    it("reports an unknown event and an event removed before saving", async () => {
        await expect(useCase.execute("unknown", owner, { title: "New" })).rejects.toBeInstanceOf(EventNotFoundError)
        jest.spyOn(repository, "update").mockResolvedValue(null)
        await expect(useCase.execute(original.id, owner, { title: "New" })).rejects.toBeInstanceOf(EventNotFoundError)
    })

    it.each([
        new Date("2026-12-14T08:59:59.999Z"),
        new Date("2026-12-14T09:00:00.000Z"),
    ])("refuses to postpone an event that started at %s", async startDate => {
        await repository.update(new Event({ ...original, startDate }))
        const update = jest.spyOn(repository, "update")
        await expect(useCase.execute(original.id, owner, {
            startDate: new Date("2028-01-01T00:00:00Z"),
        })).rejects.toBeInstanceOf(EventAlreadyStartedError)
        expect(update).not.toHaveBeenCalled()
        expect((await repository.findById(original.id))?.props.startDate).toEqual(startDate)
    })

    it("checks again that the event has not started before saving", async () => {
        const times = [now, original.startDate]
        const advancingClock = { now: jest.fn().mockImplementation(() => times.shift()) }
        const changingTimeUseCase = new UpdateEventUseCase(repository, categoryRepository, venueRepository, advancingClock)
        const update = jest.spyOn(repository, "update")
        await expect(changingTimeUseCase.execute(original.id, owner, { title: "New" }))
            .rejects.toBeInstanceOf(EventAlreadyStartedError)
        expect(update).not.toHaveBeenCalled()
    })

    it("checks again that a newly proposed start date is still future before saving", async () => {
        const proposedStart = new Date("2026-12-14T09:00:01.000Z")
        const times = [now, proposedStart]
        const advancingClock = { now: jest.fn().mockImplementation(() => times.shift()) }
        const changingTimeUseCase = new UpdateEventUseCase(repository, categoryRepository, venueRepository, advancingClock)
        const update = jest.spyOn(repository, "update")
        await expect(changingTimeUseCase.execute(original.id, owner, { startDate: proposedStart }))
            .rejects.toBeInstanceOf(ValidationError)
        expect(update).not.toHaveBeenCalled()
    })

    it.each([
        {},
        { title: " " },
        { description: "" },
        { startDate: now },
        { startDate: new Date("invalid") },
        { venueId: " " },
        { categoryId: " " },
        { venueId: "unknown" },
        { categoryId: "unknown" },
        { capacity: 0 },
        { capacity: 1.5 },
        { capacity: Number.MAX_SAFE_INTEGER + 1 },
        { price: "-1" },
        { price: "1.001" },
        { price: "90071992547409.91" },
        { imageUrl: "invalid" },
    ])("rejects invalid changes without modifying the event: %p", async changes => {
        const update = jest.spyOn(repository, "update")
        await expect(useCase.execute(original.id, owner, changes)).rejects.toBeInstanceOf(ValidationError)
        expect(update).not.toHaveBeenCalled()
        expect((await repository.findById(original.id))?.props).toEqual(original)
    })

    it("propagates reference repository failures without saving", async () => {
        const failure = new Error("Venue repository unavailable")
        jest.spyOn(venueRepository, "exists").mockRejectedValue(failure)
        const update = jest.spyOn(repository, "update")
        await expect(useCase.execute(original.id, owner, { title: "New" })).rejects.toBe(failure)
        expect(update).not.toHaveBeenCalled()
    })
})
