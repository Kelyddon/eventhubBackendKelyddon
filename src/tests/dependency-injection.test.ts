import app from "../api/app"
import container, { createDependencies } from "../api/config/dependency-injection"
import { Event } from "../domain/entities/event"
import { User } from "../domain/entities/user"

describe("Application dependencies", () => {
    it("initializes the categories and venues available to the application", async () => {
        expect(app.locals.container).toBe(container)
        const categories = container.resolve("categoryRepository")
        const venues = container.resolve("venueRepository")

        for (const id of ["tech", "music", "sport"]) {
            expect(await categories.exists(id)).toBe(true)
        }
        for (const id of ["venue-1", "venue-2", "venue-3"]) {
            expect(await venues.exists(id)).toBe(true)
        }
        expect(await categories.exists("unknown")).toBe(false)
        expect(await venues.exists("unknown")).toBe(false)
    })

    it("shares repository state within an application but resets it on initialization", async () => {
        const first = createDependencies()
        const user = new User({
            id: "user-1",
            name: "Alice",
            email: "alice@example.com",
            passwordHash: "test-password-hash",
            role: "organizer",
        })

        await first.resolve("userRepository").save(user)
        expect(await first.resolve("userRepository").findById(user.props.id)).toEqual(user)

        const restarted = createDependencies()
        expect(await restarted.resolve("userRepository").findById(user.props.id)).toBeNull()
        expect(await restarted.resolve("categoryRepository").exists("tech")).toBe(true)
        expect(await restarted.resolve("venueRepository").exists("venue-1")).toBe(true)
    })

    it("shares event storage within a container and resets it in a new container", async () => {
        const first = createDependencies()
        const now = new Date("2026-12-18T09:00:00.000Z")
        const event = new Event({
            id: "event-1",
            title: "Meetup TypeScript",
            description: "TypeScript talks",
            startDate: new Date("2027-01-15T18:30:00.000Z"),
            venueId: "venue-1",
            capacity: 50,
            price: 1000,
            organizerId: "user-1",
            categoryId: "tech",
            imageUrl: null,
            createdAt: now,
            updatedAt: now,
        })

        await first.resolve("eventRepository").save(event)
        expect(await first.resolve("eventRepository").findById("event-1")).toEqual(event)
        expect(await createDependencies().resolve("eventRepository").findById("event-1")).toBeNull()
    })
})
