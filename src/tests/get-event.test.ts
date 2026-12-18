import { GetEventUseCase } from "../application/usecases/get-event.usecase"
import { Event } from "../domain/entities/event"
import { EventNotFoundError } from "../domain/errors/event-not-found.error"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"

describe("Get event", () => {
    it("returns the stored event by ID", async () => {
        const repository = new MemoryEventRepository()
        const now = new Date("2026-12-18T09:00:00.000Z")
        const event = new Event({
            id: "event-1",
            title: "Meetup TypeScript",
            description: "TypeScript talks",
            startDate: new Date("2027-01-15T18:30:00.000Z"),
            venueId: "venue-1",
            capacity: 50,
            price: 1250,
            organizerId: "user-1",
            categoryId: "tech",
            imageUrl: null,
            createdAt: now,
            updatedAt: now,
        })
        await repository.save(event)

        await expect(new GetEventUseCase(repository).execute("event-1")).resolves.toEqual(event)
    })

    it("rejects an unknown ID with an explicit error", async () => {
        const usecase = new GetEventUseCase(new MemoryEventRepository())
        await expect(usecase.execute("unknown")).rejects.toThrow(EventNotFoundError)
    })
})
