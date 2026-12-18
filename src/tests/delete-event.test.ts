import { DeleteEventUseCase } from "../application/usecases/delete-event.usecase"
import { Event } from "../domain/entities/event"
import { AuthenticationRequiredError } from "../domain/errors/authentication-required.error"
import { EventNotFoundError } from "../domain/errors/event-not-found.error"
import { ForbiddenError } from "../domain/errors/forbidden.error"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"

describe("Delete event", () => {
    const owner = { id: "alice", role: "organizer" } as const
    const admin = { id: "admin", role: "administrator" } as const
    const now = new Date("2026-12-01T09:00:00.000Z")
    const props = {
        id: "event-1", title: "Meetup", description: "Description",
        startDate: new Date("2027-01-15T18:30:00.000Z"),
        venueId: "venue-1", categoryId: "tech", capacity: 50, price: 1250,
        organizerId: "alice", imageUrl: null, createdAt: now, updatedAt: now,
    }

    let repository: MemoryEventRepository
    let useCase: DeleteEventUseCase

    beforeEach(async () => {
        repository = new MemoryEventRepository()
        useCase = new DeleteEventUseCase(repository)
        await repository.save(new Event(props))
        await repository.save(new Event({ ...props, id: "event-2" }))
    })

    it.each([["owner", owner], ["administrator", admin]])(
        "deletes only the requested event for the %s", async (_label, actor) => {
            await expect(useCase.execute("event-1", actor)).resolves.toBeUndefined()
            expect(await repository.findById("event-1")).toBeNull()
            expect((await repository.findById("event-2"))?.props).toEqual({ ...props, id: "event-2" })
        }
    )

    it("allows deletion of an event that has already started", async () => {
        await repository.update(new Event({ ...props, startDate: new Date("2000-01-01T00:00:00Z") }))
        await useCase.execute("event-1", owner)
        expect(await repository.findById("event-1")).toBeNull()
    })

    it.each([
        [null, AuthenticationRequiredError],
        [{ id: "bob", role: "participant" } as const, ForbiddenError],
        [{ id: "bob", role: "organizer" } as const, ForbiddenError],
    ])("refuses an unauthorized actor without deleting", async (actor, error) => {
        const remove = jest.spyOn(repository, "deleteById")
        await expect(useCase.execute("event-1", actor)).rejects.toBeInstanceOf(error)
        expect(remove).not.toHaveBeenCalled()
        expect((await repository.findById("event-1"))?.props).toEqual(props)
    })

    it("returns not found for an unknown event or one removed before deletion", async () => {
        await expect(useCase.execute("unknown", owner)).rejects.toBeInstanceOf(EventNotFoundError)
        jest.spyOn(repository, "deleteById").mockResolvedValue(false)
        await expect(useCase.execute("event-1", owner)).rejects.toBeInstanceOf(EventNotFoundError)
    })

    it("propagates repository failures", async () => {
        const failure = new Error("storage unavailable")
        jest.spyOn(repository, "deleteById").mockRejectedValue(failure)
        await expect(useCase.execute("event-1", owner)).rejects.toBe(failure)
        expect((await repository.findById("event-1"))?.props).toEqual(props)
    })
})
