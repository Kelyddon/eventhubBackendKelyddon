import request from "supertest"
import app from "../api/app"
import { createDependencies } from "../api/config/dependency-injection"
import { Event } from "../domain/entities/event"
import { User, UserRole } from "../domain/entities/user"
import { AuthenticationRequiredError } from "../domain/errors/authentication-required.error"
import { ForbiddenError } from "../domain/errors/forbidden.error"

describe("Event API", () => {
    const previousSecret = process.env.JWT_SECRET
    const previousContainer = app.locals.container
    let dependencies = createDependencies()

    const validBody = () => ({
        title: "Meetup TypeScript",
        description: "TypeScript talks",
        startDate: new Date(Date.now() + 86400000).toISOString(),
        venueId: "venue-1",
        categoryId: "tech",
        capacity: 50,
        price: "12.50",
        imageUrl: "https://example.com/event.jpg",
    })

    beforeEach(async () => {
        process.env.JWT_SECRET = "test-only-event-api-secret-at-least-32-bytes"
        dependencies = createDependencies()
        app.locals.container = dependencies
        for (const role of ["organizer", "participant", "administrator"] as UserRole[]) {
            await dependencies.resolve("userRepository").save(new User({
                id: role,
                name: role,
                email: `${role}@example.com`,
                passwordHash: "test-password-hash",
                role,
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

    async function session(role: UserRole) {
        const token = dependencies.resolve("tokenService").generate(role)
        const accessCookie = `accessToken=${token}`
        const csrf = await request(app).get("/auth/csrf").set("Cookie", accessCookie)
        const setCookie: unknown = csrf.headers["set-cookie"]
        if (!Array.isArray(setCookie) || typeof setCookie[0] !== "string") {
            throw new Error("Missing CSRF cookie")
        }
        const csrfToken: unknown = csrf.body.csrfToken
        if (typeof csrfToken !== "string") {
            throw new Error("Missing CSRF token")
        }
        return { cookies: [accessCookie, setCookie[0].split(";")[0]], csrfToken }
    }

    it("creates an event for the authenticated organizer and returns its details in euros", async () => {
        const auth = await session("organizer")
        const input = validBody()
        const response = await request(app).post("/events")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            .send({ ...input, organizerId: "participant", role: "administrator" })

        expect(response.status).toBe(201)
        expect(response.body).toEqual({
            id: expect.any(String),
            event: {
                ...input,
                id: response.body.id,
                price: 12.5,
                organizerId: "organizer",
                createdAt: expect.any(String),
                updatedAt: expect.any(String),
            },
        })
        expect(response.body.event.createdAt).toBe(response.body.event.updatedAt)
        const stored = await dependencies.resolve("eventRepository").findById(response.body.id)
        expect(stored?.props.price).toBe(1250)
        expect(stored?.props.organizerId).toBe("organizer")

        const detail = await request(app).get(`/events/${response.body.id}`)
        expect(detail.status).toBe(200)
        expect(detail.body).toEqual(response.body.event)

        const list = await request(app).get("/events")
        expect(list.status).toBe(200)
        expect(list.body).toEqual({ events: [response.body.event], page: 1, limit: 10, total: 1, totalPages: 1 })
    })

    it("lists an empty collection publicly with default and maximum pagination values", async () => {
        delete process.env.JWT_SECRET
        const response = await request(app).get("/events")
        expect(response.status).toBe(200)
        expect(response.body).toEqual({ events: [], page: 1, limit: 10, total: 0, totalPages: 0 })

        const beyond = await request(app).get("/events?page=9007199254740991&limit=100")
        expect(beyond.status).toBe(200)
        expect(beyond.body).toEqual({ events: [], page: Number.MAX_SAFE_INTEGER, limit: 100, total: 0, totalPages: 0 })
    })

    it("applies the default page size and the maximum limit to populated results", async () => {
        const now = new Date("2026-12-18T09:00:00.000Z")
        for (let i = 0; i < 101; i++) {
            await dependencies.resolve("eventRepository").save(new Event({
                id: `event-${String(i).padStart(3, "0")}`,
                title: "Meetup", description: "Description", startDate: new Date("2030-01-15T12:00:00Z"),
                venueId: "venue-1", categoryId: "tech", capacity: 20, price: 0,
                organizerId: "organizer", imageUrl: null, createdAt: now, updatedAt: now,
            }))
        }

        const defaults = await request(app).get("/events")
        expect(defaults.status).toBe(200)
        expect(defaults.body.events).toHaveLength(10)
        expect(defaults.body).toMatchObject({ page: 1, limit: 10, total: 101, totalPages: 11 })

        const max = await request(app).get("/events?limit=100")
        expect(max.status).toBe(200)
        expect(max.body.events).toHaveLength(100)
        expect(max.body).toMatchObject({ page: 1, limit: 100, total: 101, totalPages: 2 })
        const last = await request(app).get("/events?limit=100&page=2")
        expect(last.body.events).toHaveLength(1)
        expect(last.body.events[0].id).toBe("event-100")
    })

    it("returns filtered pages and exposes prices in euros", async () => {
        const now = new Date("2026-12-18T09:00:00.000Z")
        for (const [id, startDate, categoryId, venueId] of [
            ["b", "2030-01-15T23:59:59.999Z", "tech", "venue-1"],
            ["a", "2030-01-15T00:00:00.000Z", "tech", "venue-1"],
            ["after", "2030-01-16T00:00:00.000Z", "tech", "venue-1"],
            ["other", "2030-01-15T10:00:00.000Z", "music", "venue-1"],
        ]) {
            await dependencies.resolve("eventRepository").save(new Event({
                id, startDate: new Date(startDate), categoryId, venueId,
                title: id, description: "Description", capacity: 20, price: 1250,
                organizerId: "organizer", imageUrl: null, createdAt: now, updatedAt: now,
            }))
        }

        const response = await request(app).get("/events?date=2030-01-15&categoryId=tech&venueId=venue-1&page=2&limit=1")
        expect(response.status).toBe(200)
        expect(response.body).toEqual({
            events: [{
                id: "b", title: "b", description: "Description",
                startDate: "2030-01-15T23:59:59.999Z", categoryId: "tech", venueId: "venue-1",
                capacity: 20, price: 12.5, organizerId: "organizer", imageUrl: null,
                createdAt: now.toISOString(), updatedAt: now.toISOString(),
            }],
            page: 2, limit: 1, total: 2, totalPages: 2,
        })
        const unknown = await request(app).get("/events?categoryId=unknown")
        expect(unknown.status).toBe(200)
        expect(unknown.body).toEqual({ events: [], page: 1, limit: 10, total: 0, totalPages: 0 })
    })

    it.each([
        "?page=0", "?page=-1", "?page=1.5", "?page=1e2", "?page=",
        "?page=9007199254740992", "?page=1&page=2",
        "?limit=0", "?limit=101", "?limit=1.5",
        "?date=2030-02-30", "?date=2030-01-15T00:00:00Z", "?date=",
        "?categoryId=", "?categoryId=tech&categoryId=music", "?venueId=%20",
    ])("rejects invalid list parameters %s", async (query) => {
        const response = await request(app).get(`/events${query}`)
        expect(response.status).toBe(400)
        expect(response.body).toEqual({ error: expect.any(String) })
    })

    it("does not expose unexpected event listing errors", async () => {
        jest.spyOn(dependencies.resolve("eventRepository"), "findAll")
            .mockRejectedValue(new Error("sensitive storage failure"))
        const log = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).get("/events")
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(log).toHaveBeenCalledWith("Unexpected request error:", "Error")
        } finally {
            log.mockRestore()
        }
    })

    it("returns 404 for an unknown event without requiring authentication", async () => {
        const response = await request(app).get("/events/unknown")
        expect(response.status).toBe(404)
        expect(response.body).toEqual({ error: "Event not found" })
    })

    it("does not expose unexpected event retrieval errors", async () => {
        jest.spyOn(dependencies.resolve("eventRepository"), "findById")
            .mockRejectedValue(new Error("sensitive storage failure"))
        const log = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).get("/events/event-1")
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(log).toHaveBeenCalledWith("Unexpected request error:", "Error")
        } finally {
            log.mockRestore()
        }
    })

    it("defaults the price to zero and the image to null", async () => {
        const auth = await session("organizer")
        const { price, imageUrl, ...input } = validBody()
        const response = await request(app).post("/events")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send(input)

        expect(response.status).toBe(201)
        expect(response.body.event.price).toBe(0)
        expect(response.body.event.imageUrl).toBeNull()
    })

    it("requires a valid session", async () => {
        const missing = await request(app).post("/events").send(validBody())
        const invalid = await request(app).post("/events").set("Cookie", "accessToken=invalid").send(validBody())
        for (const response of [missing, invalid]) {
            expect(response.status).toBe(401)
            expect(response.body).toEqual({ error: "Unauthorized" })
        }
    })

    it.each(["participant", "administrator"] as const)("forbids creation by %s", async (role) => {
        const auth = await session(role)
        const response = await request(app).post("/events")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send(validBody())
        expect(response.status).toBe(403)
        expect(response.body).toEqual({ error: "Forbidden" })
    })

    it("rejects a missing CSRF token and a foreign origin", async () => {
        const auth = await session("organizer")
        const save = jest.spyOn(dependencies.resolve("eventRepository"), "save")
        const missing = await request(app).post("/events").set("Cookie", auth.cookies).send(validBody())
        const origin = await request(app).post("/events").set("Cookie", auth.cookies)
            .set("X-CSRF-Token", auth.csrfToken).set("Origin", "http://example.invalid").send(validBody())

        expect(missing.status).toBe(403)
        expect(missing.body).toEqual({ error: "Invalid CSRF token" })
        expect(origin.status).toBe(403)
        expect(origin.body).toEqual({ error: "Invalid request origin" })
        expect(save).not.toHaveBeenCalled()
    })

    it.each([
        ["missing title", { title: undefined }],
        ["empty description", { description: " " }],
        ["invalid calendar date", { startDate: "2030-02-30T12:00:00Z" }],
        ["date without timezone", { startDate: "2030-01-15T12:00:00" }],
        ["past date", { startDate: "2000-01-01T00:00:00Z" }],
        ["unknown venue", { venueId: "unknown" }],
        ["unknown category", { categoryId: "unknown" }],
        ["invalid capacity", { capacity: 1.5 }],
        ["unsafe capacity", { capacity: 9007199254740992 }],
        ["invalid image", { imageUrl: "not-an-url" }],
        ["numeric price", { price: 12.5 }],
        ["price with extra decimals", { price: "1.0000000000000001" }],
        ["price not representable in the response", { price: "90071992547409.91" }],
    ])("rejects %s without saving", async (_label, changes) => {
        const auth = await session("organizer")
        const save = jest.spyOn(dependencies.resolve("eventRepository"), "save")
        const response = await request(app).post("/events")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken)
            .send({ ...validBody(), ...changes })

        expect(response.status).toBe(400)
        expect(response.body).toEqual({ error: expect.any(String) })
        expect(save).not.toHaveBeenCalled()
    })

    it.each([
        [new AuthenticationRequiredError(), 401, "Unauthorized"],
        [new ForbiddenError(), 403, "Forbidden"],
    ])("maps use-case access errors to HTTP %i", async (failure, status, message) => {
        const auth = await session("organizer")
        jest.spyOn(dependencies.resolve("createEventUseCase"), "execute").mockRejectedValue(failure)
        const response = await request(app).post("/events")
            .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send(validBody())
        expect(response.status).toBe(status)
        expect(response.body).toEqual({ error: message })
    })

    it("returns a generic server error when the repository fails", async () => {
        const auth = await session("organizer")
        jest.spyOn(dependencies.resolve("venueRepository"), "exists").mockRejectedValue(new Error("sensitive failure"))
        const log = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).post("/events")
                .set("Cookie", auth.cookies).set("X-CSRF-Token", auth.csrfToken).send(validBody())
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(log).toHaveBeenCalledWith("Unexpected request error:", "Error")
        } finally {
            log.mockRestore()
        }
    })

    it("supports the complete authenticated event lifecycle", async () => {
        const agent = request.agent(app)
        const credentials = { email: "event-flow@example.com", password: "StrongPassword123!" }
        const input = validBody()
        const initialCsrf = await agent.get("/auth/csrf")
        expect(initialCsrf.status).toBe(200)
        const register = await agent.post("/auth/register").set("X-CSRF-Token", initialCsrf.body.csrfToken)
            .send({ ...credentials, name: "Organizer", role: "organizer" })
        expect(register.status).toBe(201)
        const login = await agent.post("/auth/login").set("X-CSRF-Token", initialCsrf.body.csrfToken).send(credentials)
        expect(login.status).toBe(200)
        expect((await agent.get("/auth/me")).body.id).toBe(register.body.id)
        const staleCsrf = await agent.post("/events").set("X-CSRF-Token", initialCsrf.body.csrfToken).send(input)
        expect(staleCsrf.status).toBe(403)
        const authenticatedCsrf = await agent.get("/auth/csrf")
        expect(authenticatedCsrf.status).toBe(200)
        const csrfToken = authenticatedCsrf.body.csrfToken
        const created = await agent.post("/events").set("X-CSRF-Token", csrfToken).send(input)

        expect(created.status).toBe(201)
        expect(created.body.event.organizerId).toBe(register.body.id)
        const id: string = created.body.id
        const detail = await request(app).get(`/events/${id}`)
        expect(detail.status).toBe(200)
        expect(detail.body).toEqual(created.body.event)

        const query = { categoryId: "tech", venueId: "venue-1", date: input.startDate.slice(0, 10), limit: "1" }
        const list = await request(app).get("/events").query(query)
        expect(list.status).toBe(200)
        expect(list.body).toEqual({ events: [created.body.event], page: 1, limit: 1, total: 1, totalPages: 1 })

        const updated = await agent.patch(`/events/${id}`).set("X-CSRF-Token", csrfToken)
            .send({ title: "Updated meetup", categoryId: "music", price: "0.29", imageUrl: null })
        expect(updated.status).toBe(200)
        expect(updated.body).toEqual({
            ...created.body.event, title: "Updated meetup", categoryId: "music",
            price: 0.29, imageUrl: null, updatedAt: expect.any(String),
        })
        expect((await request(app).get(`/events/${id}`)).body).toEqual(updated.body)
        expect((await request(app).get("/events").query(query)).body.total).toBe(0)
        const updatedList = await request(app).get("/events").query({ ...query, categoryId: "music" })
        expect(updatedList.body).toEqual({ events: [updated.body], page: 1, limit: 1, total: 1, totalPages: 1 })

        const deleted = await agent.delete(`/events/${id}`).set("X-CSRF-Token", csrfToken)
        expect(deleted.status).toBe(204)
        expect(deleted.text).toBe("")
        expect((await request(app).get(`/events/${id}`)).status).toBe(404)
        const emptyList = await request(app).get("/events").query({ ...query, categoryId: "music" })
        expect(emptyList.body).toEqual({ events: [], page: 1, limit: 1, total: 0, totalPages: 0 })

        const logout = await agent.post("/auth/logout").set("X-CSRF-Token", csrfToken)
        expect(logout.status).toBe(200)
        expect((await agent.get("/auth/me")).status).toBe(401)
    })
})
