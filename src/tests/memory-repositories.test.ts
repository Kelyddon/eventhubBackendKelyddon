import { Category } from "../domain/entities/category"
import { Event } from "../domain/entities/event"
import { User } from "../domain/entities/user"
import { Venue } from "../domain/entities/venue"
import { MemoryCategoryRepository } from "../infrastructure/repositories/memory-category-repository"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"
import { MemoryUserRepository } from "../infrastructure/repositories/memory-user-repository"
import { MemoryVenueRepository } from "../infrastructure/repositories/memory-venue-repository"

describe("Memory user repository", () => {
    let repository: MemoryUserRepository
    let user: User

    beforeEach(() => {
        repository = new MemoryUserRepository()
        user = new User({
            id: "user-1",
            name: "Alice",
            email: "alice@example.com",
            passwordHash: "test-password-hash",
            role: "organizer",
        })
    })

    it("saves a user and finds them by ID or normalized email", async () => {
        await repository.save(user)

        expect(await repository.findById("user-1")).toEqual(user)
        expect(await repository.findByEmail(" ALICE@example.com ")).toEqual(user)
        expect(await repository.findById("unknown")).toBeNull()
        expect(await repository.findByEmail("unknown@example.com")).toBeNull()
    })

    it("rejects duplicate emails without saving the second user", async () => {
        await repository.save(user)
        const duplicate = new User({ ...user.props, id: "user-2", email: " ALICE@example.com " })

        await expect(repository.save(duplicate)).rejects.toThrow("Email already exists")
        expect(await repository.findById("user-2")).toBeNull()
    })

    it("rejects duplicate IDs without replacing the existing user", async () => {
        await repository.save(user)
        const duplicate = new User({ ...user.props, email: "other@example.com" })

        await expect(repository.save(duplicate)).rejects.toThrow("User ID already exists")
        expect(await repository.findById("user-1")).toEqual(user)
    })

    it("keeps stored users isolated from changes to caller-owned objects", async () => {
        const saved = await repository.save(user)
        user.props.email = "changed@example.com"
        saved.props.email = "changed-again@example.com"
        const found = await repository.findById("user-1")
        expect(found).not.toBeNull()
        found!.props.email = "another@example.com"

        expect(await repository.findByEmail("alice@example.com")).not.toBeNull()
        expect(await repository.findByEmail("another@example.com")).toBeNull()
    })

    it("does not share users between repository instances", async () => {
        await repository.save(user)

        expect(await new MemoryUserRepository().findById("user-1")).toBeNull()
    })
})

describe("Memory event repository", () => {
    let repository: MemoryEventRepository
    let event: Event

    beforeEach(() => {
        repository = new MemoryEventRepository()
        const now = new Date("2026-12-18T09:00:00.000Z")
        event = new Event({
            id: "event-1",
            title: "Meetup TypeScript",
            description: "TypeScript talks",
            startDate: new Date("2027-01-15T18:30:00.000Z"),
            venueId: "venue-1",
            capacity: 50,
            price: 10,
            organizerId: "user-1",
            categoryId: "tech",
            imageUrl: null,
            createdAt: now,
            updatedAt: now,
        })
    })

    it("saves and retrieves an event, with state isolated between repositories", async () => {
        const saved = await repository.save(event)

        expect(saved).toEqual(event)
        expect(await repository.findById("event-1")).toEqual(event)
        expect(await repository.findById("unknown")).toBeNull()
        expect(await new MemoryEventRepository().findById("event-1")).toBeNull()
    })

    it("rejects a duplicate ID without replacing the stored event", async () => {
        await repository.save(event)
        const duplicate = new Event({ ...event.props, title: "Another event" })

        await expect(repository.save(duplicate)).rejects.toThrow("Event ID already exists")
        expect(await repository.findById("event-1")).toEqual(event)
    })

    it("isolates stored fields and dates from changes to input and returned events", async () => {
        const saved = await repository.save(event)
        event.props.title = "Changed input"
        event.props.startDate.setUTCFullYear(2035)
        saved.props.createdAt.setUTCFullYear(2036)

        const found = await repository.findById("event-1")
        expect(found).not.toBeNull()
        found!.props.title = "Changed result"
        found!.props.updatedAt.setUTCFullYear(2037)

        const stored = await repository.findById("event-1")
        expect(stored?.props.title).toBe("Meetup TypeScript")
        expect(stored?.props.startDate.toISOString()).toBe("2027-01-15T18:30:00.000Z")
        expect(stored?.props.createdAt.toISOString()).toBe("2026-12-18T09:00:00.000Z")
        expect(stored?.props.updatedAt.toISOString()).toBe("2026-12-18T09:00:00.000Z")
    })

    it("lists stored events as independent copies", async () => {
        expect(await repository.findAll()).toEqual([])
        const other = new Event({ ...event.props, id: "event-2", title: "Another event" })
        await repository.save(event)
        await repository.save(other)

        const events = await repository.findAll()
        expect(events).toEqual([event, other])
        events[0].props.title = "Changed result"
        events[0].props.startDate.setUTCFullYear(2035)
        events.pop()

        expect(await repository.findAll()).toEqual([event, other])
    })

    it("updates an existing event without exposing stored references", async () => {
        const other = new Event({ ...event.props, id: "event-2", title: "Another event" })
        await repository.save(event)
        await repository.save(other)
        const replacement = new Event({
            ...event.props,
            title: "Updated event",
            startDate: new Date("2027-02-01T10:00:00.000Z"),
        })

        const updated = await repository.update(replacement)
        expect(updated).toEqual(replacement)
        expect(await repository.findById("event-2")).toEqual(other)

        replacement.props.title = "Changed input"
        replacement.props.startDate.setUTCFullYear(2035)
        expect(updated).not.toBeNull()
        updated!.props.title = "Changed result"
        updated!.props.startDate.setUTCFullYear(2036)
        const stored = await repository.findById("event-1")
        expect(stored?.props.title).toBe("Updated event")
        expect(stored?.props.startDate.toISOString()).toBe("2027-02-01T10:00:00.000Z")
    })

    it("does not create or alter an event when updating an unknown ID", async () => {
        await repository.save(event)
        const unknown = new Event({ ...event.props, id: "unknown", title: "New event" })

        expect(await repository.update(unknown)).toBeNull()
        expect(await repository.findAll()).toEqual([event])
        expect(await repository.findById("unknown")).toBeNull()
    })

    it("deletes only the requested event and reports unknown IDs", async () => {
        const other = new Event({ ...event.props, id: "event-2", title: "Another event" })
        await repository.save(event)
        await repository.save(other)

        expect(await repository.deleteById("unknown")).toBe(false)
        expect(await repository.findAll()).toEqual([event, other])
        expect(await repository.deleteById("event-1")).toBe(true)
        expect(await repository.findById("event-1")).toBeNull()
        expect(await repository.findAll()).toEqual([other])
        expect(await repository.deleteById("event-1")).toBe(false)
    })
})

describe("Memory reference repositories", () => {
    it("checks whether a category exists", async () => {
        const repository = new MemoryCategoryRepository([
            new Category({ id: "tech", name: "Technology" }),
        ])

        expect(await repository.exists("tech")).toBe(true)
        expect(await repository.exists("unknown")).toBe(false)
        expect(await new MemoryCategoryRepository().exists("tech")).toBe(false)
    })

    it("checks whether a venue exists", async () => {
        const repository = new MemoryVenueRepository([
            new Venue({ id: "venue-1", name: "Conference hall", city: "Paris" }),
        ])

        expect(await repository.exists("venue-1")).toBe(true)
        expect(await repository.exists("unknown")).toBe(false)
        expect(await new MemoryVenueRepository().exists("venue-1")).toBe(false)
    })
})
