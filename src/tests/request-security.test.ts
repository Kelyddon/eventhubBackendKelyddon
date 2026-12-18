import request from "supertest"
import app from "../api/app"
import { loginRateLimitStore, registerRateLimitStore } from "../api/middlewares/rate-limit.middleware"

describe("CSRF protection and rate limits", () => {
    const previousSecret = process.env.JWT_SECRET
    let agent = request.agent(app)
    let csrfToken: string

    beforeAll(() => {
        process.env.JWT_SECRET = "test-only-request-security-secret-at-least-32-bytes"
    })

    beforeEach(async () => {
        registerRateLimitStore.resetAll()
        loginRateLimitStore.resetAll()
        agent = request.agent(app)
        const response = await agent.get("/auth/csrf")
        expect(response.status).toBe(200)
        expect(response.headers["cache-control"]).toBe("no-store")
        csrfToken = response.body.csrfToken
    })

    afterAll(() => {
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    it("rejects requests with missing, altered or mismatched CSRF tokens", async () => {
        const noHeader = await agent.post("/auth/register").send({})
        const noCookie = await request(app).post("/auth/register").set("X-CSRF-Token", csrfToken).send({})
        const altered = await agent.post("/auth/register").set("X-CSRF-Token", `${csrfToken.slice(0, -1)}!`).send({})
        const otherAgent = request.agent(app)
        await otherAgent.get("/auth/csrf")
        const mismatched = await otherAgent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({})

        for (const response of [noHeader, noCookie, altered, mismatched]) {
            expect(response.status).toBe(403)
            expect(response.body).toEqual({ error: "Invalid CSRF token" })
        }
    })

    it("rejects a foreign origin even when the CSRF token is valid", async () => {
        const response = await agent.post("/auth/register")
            .set("Origin", "https://other.example")
            .set("X-CSRF-Token", csrfToken)
            .send({})

        expect(response.status).toBe(403)
        expect(response.body).toEqual({ error: "Invalid request origin" })
    })

    it("requires a fresh CSRF token after login changes the session", async () => {
        const user = {
            name: "CSRF User",
            email: "csrf-user@example.com",
            password: "StrongPassword123!",
            role: "participant",
        }
        const registration = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send(user)
        expect(registration.status).toBe(201)
        const login = await agent.post("/auth/login").set("X-CSRF-Token", csrfToken).send({
            email: user.email,
            password: user.password,
        })
        expect(login.status).toBe(200)

        const stale = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({
            ...user,
            email: "csrf-second@example.com",
        })
        expect(stale.status).toBe(403)

        const refreshed = await agent.get("/auth/csrf")
        const accepted = await agent.post("/auth/register")
            .set("X-CSRF-Token", refreshed.body.csrfToken)
            .send({ ...user, email: "csrf-second@example.com" })
        expect(accepted.status).toBe(201)
    })

    it.each([
        ["/auth/register", "/auth/login"],
        ["/auth/login", "/auth/register"],
    ])("limits %s to 10 requests while keeping %s separate", async (limitedRoute, otherRoute) => {
        for (let count = 0; count < 10; count++) {
            const response = await agent.post(limitedRoute).set("X-CSRF-Token", csrfToken).send({})
            expect(response.status).toBe(400)
        }
        const limited = await agent.post(limitedRoute).set("X-CSRF-Token", csrfToken).send({})
        expect(limited.status).toBe(429)
        expect(limited.body).toEqual({ error: "Too many requests, please try again later" })
        expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0)

        const other = await agent.post(otherRoute).set("X-CSRF-Token", csrfToken).send({})
        expect(other.status).toBe(400)
    })

    it("counts malformed JSON requests towards the rate limit", async () => {
        for (let count = 0; count < 10; count++) {
            const response = await agent.post("/auth/login")
                .set("Content-Type", "application/json")
                .send('{"email":')
            expect(response.status).toBe(400)
        }
        const limited = await agent.post("/auth/login")
            .set("Content-Type", "application/json")
            .send('{"email":')
        expect(limited.status).toBe(429)
    })
})
