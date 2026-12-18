import request from "supertest"
import app from "../api/app"
import { createDependencies } from "../api/config/dependency-injection"
import { Event } from "../domain/entities/event"
import { User, UserRole } from "../domain/entities/user"

describe("Event update API", () => {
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
        const createdAt = new Date(Date.now() - 86400000)
        await dependencies.resolve("eventRepository").save(new Event({
            id: "event-1", title: "Meetup", description: "Description",
            startDate: new Date(Date.now() + 86400000), venueId: "venue-1",
            categoryId: "tech", capacity: 50, price: 1250, organizerId: "organizer",
            imageUrl: "https://example.com/image.jpg", createdAt, updatedAt: createdAt,
        }))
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

    it("updates an event as its owner and exposes the result through public reads", async () => {
        const auth = await session("organizer")
        const before = await dependencies.resolve("eventRepository").findById("event-1")
        const startDate = new Date(Date.now() + 172800000).toISOString()
        const response = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            .send({
                title: "Updated", startDate, venueId: "venue-2", categoryId: "music",
                capacity: 80, price: "0.29", imageUrl: null,
            })

        expect(response.status).toBe(200)
        expect(response.body).toEqual({
            id: "event-1", title: "Updated", description: "Description", startDate,
            venueId: "venue-2", categoryId: "music", capacity: 80, price: 0.29,
            organizerId: "organizer", imageUrl: null,
            createdAt: before?.props.createdAt.toISOString(), updatedAt: expect.any(String),
        })
        expect(new Date(response.body.updatedAt).getTime()).toBeGreaterThan(before!.props.updatedAt.getTime())
        expect((await dependencies.resolve("eventRepository").findById("event-1"))?.props.price).toBe(29)
        expect((await request(app).get("/events/event-1")).body).toEqual(response.body)
        expect((await request(app).get("/events")).body.events).toEqual([response.body])
    })

    it("allows an administrator to update another organizer's event", async () => {
        const auth = await session("administrator")
        const response = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send({ title: "Moderated" })
        expect(response.status).toBe(200)
        expect(response.body).toMatchObject({ title: "Moderated", organizerId: "organizer" })
    })

    it("checks session, role, CSRF, existence and ownership before validating the body", async () => {
        const find = jest.spyOn(dependencies.resolve("eventRepository"), "findById")
        const unauthenticated = await request(app).patch("/events/event-1").send({})
        expect(unauthenticated.status).toBe(401)
        expect(find).not.toHaveBeenCalled()

        const participant = await session("participant")
        const forbiddenRole = await request(app).patch("/events/unknown").set("Cookie", participant.cookies).send({})
        expect(forbiddenRole.status).toBe(403)
        expect(find).not.toHaveBeenCalled()

        const owner = await session("organizer")
        const missingCsrf = await request(app).patch("/events/unknown").set("Cookie", owner.cookies).send({})
        const invalidCsrf = await request(app).patch("/events/event-1").set("Cookie", owner.cookies)
            .set("X-CSRF-Token", "invalid").send({})
        expect(missingCsrf.status).toBe(403)
        expect(invalidCsrf.status).toBe(403)
        expect(find).not.toHaveBeenCalled()

        const missingEvent = await request(app).patch("/events/unknown")
            .set("Cookie", owner.cookies).set("X-CSRF-Token", owner.csrfToken).send({})
        expect(missingEvent.status).toBe(404)
        expect(missingEvent.body).toEqual({ error: "Event not found" })

        const other = await session("other")
        const forbiddenOwner = await request(app).patch("/events/event-1")
            .set("Cookie", other.cookies).set("X-CSRF-Token", other.csrfToken).send({})
        expect(forbiddenOwner.status).toBe(403)
        expect(forbiddenOwner.body).toEqual({ error: "Forbidden" })
    })

    it("rejects a foreign origin before searching for the event", async () => {
        const auth = await session("organizer")
        const find = jest.spyOn(dependencies.resolve("eventRepository"), "findById")
        const response = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            .set("Origin", "http://example.invalid").send({ title: "New" })
        expect(response.status).toBe(403)
        expect(response.body).toEqual({ error: "Invalid request origin" })
        expect(find).not.toHaveBeenCalled()
    })

    it.each([
        ["empty body", {}],
        ["protected id", { title: "New", id: "event-1" }],
        ["protected organizer", { organizerId: "organizer" }],
        ["protected creation date", { createdAt: "2026-01-01T00:00:00Z" }],
        ["protected update date", { updatedAt: "2026-01-01T00:00:00Z" }],
        ["unknown field", { title: "New", unknown: "value" }],
        ["null title", { title: null }],
        ["null date", { startDate: null }],
        ["null price", { price: null }],
        ["empty title", { title: " " }],
        ["invalid calendar date", { startDate: "2030-02-30T12:00:00Z" }],
        ["date without timezone", { startDate: "2030-01-15T12:00:00" }],
        ["past date", { startDate: "2000-01-01T00:00:00Z" }],
        ["unknown venue", { venueId: "unknown" }],
        ["unknown category", { categoryId: "unknown" }],
        ["invalid capacity", { capacity: 1.5 }],
        ["invalid image", { imageUrl: "" }],
        ["numeric price", { price: 12.5 }],
        ["too many decimals", { price: "1.001" }],
    ])("rejects %s without saving any changes", async (_label, body) => {
        const auth = await session("organizer")
        const repository = dependencies.resolve("eventRepository")
        const before = await repository.findById("event-1")
        const update = jest.spyOn(repository, "update")
        const response = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send(body)
        expect(response.status).toBe(400)
        expect(response.body).toEqual({ error: expect.any(String) })
        expect(update).not.toHaveBeenCalled()
        expect((await repository.findById("event-1"))?.props).toEqual(before?.props)
    })

    it("returns 409 when trying to postpone an event that has already started", async () => {
        const repository = dependencies.resolve("eventRepository")
        const event = await repository.findById("event-1")
        if (!event) {
            throw new Error("Missing test event")
        }
        event.props.startDate = new Date("2000-01-01T00:00:00Z")
        await repository.update(event)
        const auth = await session("organizer")
        const response = await request(app).patch("/events/event-1")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            .send({ startDate: new Date(Date.now() + 86400000).toISOString() })
        expect(response.status).toBe(409)
        expect(response.body).toEqual({ error: "Event has already started" })
        expect((await repository.findById("event-1"))?.props).toEqual(event.props)
    })

    it("does not expose reference repository failures or save a partial update", async () => {
        const auth = await session("organizer")
        const repository = dependencies.resolve("eventRepository")
        const before = await repository.findById("event-1")
        const update = jest.spyOn(repository, "update")
        jest.spyOn(dependencies.resolve("venueRepository"), "exists").mockRejectedValue(new Error("sensitive failure"))
        const log = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).patch("/events/event-1")
                .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send({ title: "New" })
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(log).toHaveBeenCalledWith("Unexpected request error:", "Error")
            expect(update).not.toHaveBeenCalled()
            expect((await repository.findById("event-1"))?.props).toEqual(before?.props)
        } finally {
            log.mockRestore()
        }
    })
})
