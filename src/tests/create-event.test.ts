import { CreateEventPayload, CreateEventUseCase } from "../application/usecases/create-event.usecase"
import { Category } from "../domain/entities/category"
import { Event } from "../domain/entities/event"
import { User } from "../domain/entities/user"
import { Venue } from "../domain/entities/venue"
import { AuthenticationRequiredError } from "../domain/errors/authentication-required.error"
import { ForbiddenError } from "../domain/errors/forbidden.error"
import { ValidationError } from "../domain/errors/validation.error"
import { MemoryCategoryRepository } from "../infrastructure/repositories/memory-category-repository"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"
import { MemoryVenueRepository } from "../infrastructure/repositories/memory-venue-repository"
import { FixedDateGenerator } from "./utils/fixed-date-generator"
import { StaticIdGenerator } from "./utils/static-id-generator"

describe("Create event", () => {
    const alice = new User({
        id: "alice",
        name: "Alice",
        email: "alice@example.com",
        passwordHash: "test-password-hash",
        role: "organizer",
    })

    describe("Event validation", () => {
        const now = new Date("2026-12-14T09:00:00.000Z")
        const validProps = {
            id: "event-1",
            title: "Meetup TypeScript",
            description: "TypeScript talks",
            startDate: new Date("2027-01-15T18:30:00.000Z"),
            venueId: "venue-1",
            capacity: 50,
            price: 1250,
            organizerId: "alice",
            categoryId: "tech",
            imageUrl: null,
            createdAt: now,
            updatedAt: now,
        }

        it("accepts a non-negative integer price in cents", () => {
            expect(() => new Event(validProps).validateOrThrow(now)).not.toThrow()
            expect(() => new Event({ ...validProps, price: 0 }).validateOrThrow(now)).not.toThrow()
        })

        it.each([1.5, Number.MAX_SAFE_INTEGER + 1])("rejects an invalid cent amount %p", (price) => {
            expect(() => new Event({ ...validProps, price }).validateOrThrow(now)).toThrow(ValidationError)
        })

        it.each([
            { description: " " },
            { startDate: new Date("invalid") },
            { venueId: " " },
            { categoryId: " " },
            { imageUrl: "not-an-url" },
        ])("returns a validation error for invalid event data %#", (changes) => {
            expect(() => new Event({ ...validProps, ...changes }).validateOrThrow(now)).toThrow(ValidationError)
        })
    })
    const now = new Date("2026-12-14T09:00:00.000Z")

    let eventRepository: MemoryEventRepository
    let venueRepository: MemoryVenueRepository
    let usecase: CreateEventUseCase

    const validPayload = {
        title: "Meetup TypeScript",
        description: "Soirée de talks autour de TypeScript",
        startDate: new Date("2027-01-15T18:30:00.000Z"),
        venueId: "venue-1",
        capacity: 50,
        price: "10",
        categoryId: "tech",
        organizer: alice.props,
    }

    beforeEach(() => {
        eventRepository = new MemoryEventRepository()
        venueRepository = new MemoryVenueRepository([
            new Venue({ id: "venue-1", name: "Conference hall", city: "Paris" }),
        ])
        usecase = new CreateEventUseCase(
            eventRepository,
            new MemoryCategoryRepository([
                new Category({ id: "tech", name: "Technology" }),
                new Category({ id: "music", name: "Music" }),
                new Category({ id: "sport", name: "Sport" }),
            ]),
            venueRepository,
            new StaticIdGenerator(),
            new FixedDateGenerator(now)
        )
    })

    describe("Scenario: valid payload", () => {
        it("should return the created event", async () => {
            const event = await usecase.execute(validPayload)
            expect(event.props.id).toEqual("event-1")
        })

        it("should save the event", async () => {
            const created = await usecase.execute(validPayload)
            const event = await eventRepository.findById(created.props.id)

            expect(event).not.toBeNull()
            expect(event!.props.title).toEqual("Meetup TypeScript")
            expect(event!.props.organizerId).toEqual("alice")
            expect(event!.props.createdAt).toEqual(now)
            expect(event!.props.price).toBe(1000)
        })

        it("should be free when no price is given", async () => {
            const { price, ...withoutPrice } = validPayload
            const created = await usecase.execute(withoutPrice)
            const event = await eventRepository.findById(created.props.id)
            expect(event!.props.price).toEqual(0)
        })

        it.each([
            ["12.50", 1250],
            ["0.29", 29],
            ["0.07", 7],
            ["10.99", 1099],
            ["90071992547409.90", 9007199254740990],
        ])("should store %p euros as %p integer cents", async (price, expectedCents) => {
            const created = await usecase.execute({ ...validPayload, price })
            const event = await eventRepository.findById(created.props.id)

            expect(event?.props.price).toBe(expectedCents)
        })

        it("should save an optional valid image URL", async () => {
            const imageUrl = "https://example.com/event.jpg"
            const created = await usecase.execute({ ...validPayload, imageUrl })
            const event = await eventRepository.findById(created.props.id)

            expect(event?.props.imageUrl).toBe(imageUrl)
        })
    })

    describe("Scenario: no title", () => {
        it("should throw an error", async () => {
            await expect(usecase.execute({ ...validPayload, title: "   " })).rejects.toThrow("Title is required")
        })
    })

    describe("Scenario: start date in the past", () => {
        it("should throw an error", async () => {
            const payload = { ...validPayload, startDate: new Date("2026-12-01T10:00:00.000Z") }
            await expect(usecase.execute(payload)).rejects.toThrow("Start date must be in the future")
        })
    })

    describe("Scenario: no venue", () => {
        it("should throw an error", async () => {
            await expect(usecase.execute({ ...validPayload, venueId: "" })).rejects.toThrow("Venue is required")
        })
    })

    describe("Scenario: invalid capacity", () => {
        it.each([0, -5, 2.5])("should throw an error for capacity %p", async (capacity) => {
            await expect(usecase.execute({ ...validPayload, capacity })).rejects.toThrow("Capacity must be at least 1")
        })
    })

    describe("Scenario: negative price", () => {
        it("should throw an error", async () => {
            await expect(usecase.execute({ ...validPayload, price: "-1" })).rejects.toThrow(ValidationError)
        })
    })

    describe("Scenario: unknown category", () => {
        it("should throw an error", async () => {
            const save = jest.spyOn(eventRepository, "save")
            await expect(usecase.execute({ ...validPayload, categoryId: "cooking" })).rejects.toThrow(ValidationError)
            expect(save).not.toHaveBeenCalled()
        })
    })

    describe("Scenario: organizer not authenticated", () => {
        it("should throw an error", async () => {
            await expect(usecase.execute({ ...validPayload, organizer: null })).rejects.toThrow(AuthenticationRequiredError)
        })
    })

    it.each(["participant", "administrator"] as const)("rejects an organizer with role %s", async (role) => {
        const organizer = { ...alice.props, role }
        const save = jest.spyOn(eventRepository, "save")
        await expect(usecase.execute({ ...validPayload, organizer })).rejects.toThrow(ForbiddenError)
        expect(save).not.toHaveBeenCalled()
    })

    it("propagates venue repository failures without saving", async () => {
        const failure = new Error("Venue repository unavailable")
        jest.spyOn(venueRepository, "exists").mockRejectedValue(failure)
        const save = jest.spyOn(eventRepository, "save")

        await expect(usecase.execute(validPayload)).rejects.toBe(failure)
        expect(save).not.toHaveBeenCalled()
    })

    describe("Scenario: invalid payload", () => {
        it("should not save anything", async () => {
            const save = jest.spyOn(eventRepository, "save")
            await expect(usecase.execute({ ...validPayload, title: "" })).rejects.toThrow()
            expect(save).not.toHaveBeenCalled()
        })

        const invalidCases: Array<{ name: string; changes: Partial<CreateEventPayload> }> = [
            { name: "empty description", changes: { description: "   " } },
            { name: "invalid date", changes: { startDate: new Date("invalid") } },
            { name: "date equal to now", changes: { startDate: now } },
            { name: "unknown venue", changes: { venueId: "unknown-venue" } },
            { name: "invalid image URL", changes: { imageUrl: "not-an-url" } },
            { name: "price with more than two decimals", changes: { price: "1.005" } },
            { name: "price with extra decimal precision", changes: { price: "0.30000000000000004" } },
            { name: "non-finite price", changes: { price: "Infinity" } },
            { name: "NaN price", changes: { price: "NaN" } },
            { name: "price exceeding safe cents", changes: { price: "90071992547409.92" } },
            { name: "price not representable in the numeric response", changes: { price: "90071992547409.91" } },
            { name: "price too large for safe integer cents", changes: { price: "9007199254740991" } },
        ]

        it.each(invalidCases)("should reject $name without saving", async ({ changes }) => {
            const save = jest.spyOn(eventRepository, "save")

            await expect(usecase.execute({ ...validPayload, ...changes })).rejects.toThrow(ValidationError)
            expect(save).not.toHaveBeenCalled()
        })
    })
})
