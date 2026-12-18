import request from "supertest"
import app from "../api/app"
import { createDependencies } from "../api/config/dependency-injection"
import { Event } from "../domain/entities/event"
import { User, UserRole } from "../domain/entities/user"

describe("Event deletion API", () => {
    const previousSecret = process.env.JWT_SECRET
    const previousContainer = app.locals.container
    let dependencies = createDependencies()

    beforeEach(async () => {
        process.env.JWT_SECRET = "test-only-event-api-secret-at-least-32-bytes"
        dependencies = createDependencies()
        app.locals.container = dependencies
        for (const [id, role] of [
            ["organizer", "organizer"],
            ["other", "organizer"],
            ["participant", "participant"],
            ["administrator", "administrator"],
        ] as [string, UserRole][]) {
            await dependencies.resolve("userRepository").save(new User({
                id, name: id, email: `${id}@example.com`, passwordHash: "test-password-hash", role,
            }))
        }
        const now = new Date()
        for (const id of ["event-1", "event-2"]) {
            await dependencies.resolve("eventRepository").save(new Event({
                id, title: "Meetup", description: "Description",
                startDate: new Date(now.getTime() + 86400000), venueId: "venue-1",
                categoryId: "tech", capacity: 50, price: 1250, organizerId: "organizer",
                imageUrl: null, createdAt: now, updatedAt: now,
            }))
        }
    })

    afterAll(() => {
        app.locals.container = previousContainer
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    async function session(id: string) {
        const token = dependencies.resolve("tokenService").generate(id)
        const accessCookie = `accessToken=${token}`
        const csrf = await request(app).get("/auth/csrf").set("Cookie", accessCookie)
        const setCookie: unknown = csrf.headers["set-cookie"]
        const csrfToken: unknown = csrf.body.csrfToken
        if (!Array.isArray(setCookie) || typeof setCookie[0] !== "string" ||
            typeof csrfToken !== "string") {
            throw new Error("Missing CSRF cookie or token")
        }
        return { cookies: [accessCookie, setCookie[0].split(";")[0]], csrfToken }
    }

    it("deletes the owner's event with a bodyless 204 and removes it from public reads", async () => {
        const auth = await session("organizer")
        const response = await request(app).delete("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
        expect(response.status).toBe(204)
        expect(response.text).toBe("")
        expect(response.headers["content-type"]).toBeUndefined()
        expect((await request(app).get("/events/event-1")).status).toBe(404)
        const list = await request(app).get("/events")
        expect(list.status).toBe(200)
        expect(list.body.total).toBe(1)
        expect(list.body.events.map((event: { id: string }) => event.id)).toEqual(["event-2"])
        const repeated = await request(app).delete("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
        expect(repeated.status).toBe(404)
        expect(repeated.body).toEqual({ error: "Event not found" })
        const patch = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send({ title: "New" })
        expect(patch.status).toBe(404)
    })

    it("allows an administrator to delete another organizer's event", async () => {
        const auth = await session("administrator")
        const response = await request(app).delete("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
        expect(response.status).toBe(204)
        expect(await dependencies.resolve("eventRepository").findById("event-1")).toBeNull()
    })

    it("checks session, role, CSRF, existence and ownership in that order", async () => {
        const repository = dependencies.resolve("eventRepository")
        const find = jest.spyOn(repository, "findById")
        const remove = jest.spyOn(repository, "deleteById")

        const unauthenticated = await request(app).delete("/events/event-1")
        expect(unauthenticated.status).toBe(401)
        expect(find).not.toHaveBeenCalled()

        const participant = await session("participant")
        const wrongRole = await request(app).delete("/events/unknown").set("Cookie", participant.cookies)
        expect(wrongRole.status).toBe(403)
        expect(find).not.toHaveBeenCalled()

        const owner = await session("organizer")
        const missingCsrf = await request(app).delete("/events/unknown").set("Cookie", owner.cookies)
        const invalidCsrf = await request(app).delete("/events/event-1")
            .set("Cookie", owner.cookies).set("X-CSRF-Token", "invalid")
        const foreignOrigin = await request(app).delete("/events/event-1")
            .set("Cookie", owner.cookies).set("X-CSRF-Token", owner.csrfToken)
            .set("Origin", "http://example.invalid")
        for (const response of [missingCsrf, invalidCsrf, foreignOrigin]) {
            expect(response.status).toBe(403)
        }
        expect(foreignOrigin.body).toEqual({ error: "Invalid request origin" })
        expect(find).not.toHaveBeenCalled()

        const missingEvent = await request(app).delete("/events/unknown")
            .set("Cookie", owner.cookies).set("X-CSRF-Token", owner.csrfToken)
        expect(missingEvent.status).toBe(404)
        expect(missingEvent.body).toEqual({ error: "Event not found" })

        const other = await session("other")
        const wrongOwner = await request(app).delete("/events/event-1")
            .set("Cookie", other.cookies).set("X-CSRF-Token", other.csrfToken)
        expect(wrongOwner.status).toBe(403)
        expect(wrongOwner.body).toEqual({ error: "Forbidden" })
        expect(remove).not.toHaveBeenCalled()
        expect(await repository.findById("event-1")).not.toBeNull()
    })

    it("allows an authorized user to delete an event that has already started", async () => {
        const repository = dependencies.resolve("eventRepository")
        const event = await repository.findById("event-1")
        if (!event) {
            throw new Error("Missing test event")
        }
        event.props.startDate = new Date("2000-01-01T00:00:00Z")
        await repository.update(event)
        const auth = await session("organizer")
        const response = await request(app).delete("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
        expect(response.status).toBe(204)
        expect(await repository.findById("event-1")).toBeNull()
    })

    it("returns 404 if the event disappears before the repository deletes it", async () => {
        const auth = await session("organizer")
        jest.spyOn(dependencies.resolve("eventRepository"), "deleteById").mockResolvedValue(false)
        const response = await request(app).delete("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
        expect(response.status).toBe(404)
        expect(response.body).toEqual({ error: "Event not found" })
    })

    it("returns a generic server error when deletion fails", async () => {
        const auth = await session("organizer")
        const repository = dependencies.resolve("eventRepository")
        jest.spyOn(repository, "deleteById").mockRejectedValue(new Error("sensitive storage failure"))
        const log = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).delete("/events/event-1")
                .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(log).toHaveBeenCalledWith("Unexpected request error:", "Error")
            expect(await repository.findById("event-1")).not.toBeNull()
        } finally {
            log.mockRestore()
        }
    })
})
