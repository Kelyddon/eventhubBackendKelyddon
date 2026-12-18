import jwt from "jsonwebtoken"
import request from "supertest"
import app from "../api/app"
import { loginRateLimitStore, registerRateLimitStore } from "../api/middlewares/rate-limit.middleware"

describe("Current user and logout", () => {
    const secret = "test-only-session-secret-at-least-32-bytes"
    const previousSecret = process.env.JWT_SECRET
    const user = {
        name: "Session User",
        email: "session-user@example.com",
        password: "StrongPassword123!",
        role: "organizer",
    }

    beforeAll(async () => {
        process.env.JWT_SECRET = secret
        registerRateLimitStore.resetAll()
        const agent = request.agent(app)
        const csrf = await agent.get("/auth/csrf")
        const response = await agent.post("/auth/register")
            .set("X-CSRF-Token", csrf.body.csrfToken).send(user)
        expect(response.status).toBe(201)
    })

    beforeEach(() => {
        loginRateLimitStore.resetAll()
        registerRateLimitStore.resetAll()
    })

    afterAll(() => {
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    async function createSession() {
        const agent = request.agent(app)
        const csrf = await agent.get("/auth/csrf")
        const login = await agent.post("/auth/login")
            .set("X-CSRF-Token", csrf.body.csrfToken)
            .send({ email: user.email, password: user.password })
        expect(login.status).toBe(200)
        return { agent, login }
    }

    it("returns only the authenticated user's public details", async () => {
        const { agent, login } = await createSession()
        const response = await agent.get("/auth/me")

        expect(response.status).toBe(200)
        expect(response.body).toEqual(login.body)
        expect(response.body).not.toHaveProperty("passwordHash")
        expect(response.headers["cache-control"]).toBe("no-store")
    })

    it("rejects unauthenticated or invalid sessions", async () => {
        expect((await request(app).get("/auth/me")).status).toBe(401)
        expect((await request(app).get("/auth/me").set("Cookie", "accessToken=invalid")).status).toBe(401)
        const expired = jwt.sign({ sub: "any-user" }, secret, { expiresIn: -1 })
        expect((await request(app).get("/auth/me").set("Cookie", `accessToken=${expired}`)).status).toBe(401)
        expect((await request(app).post("/auth/logout")).status).toBe(401)
    })

    it("completes the registration, login and logout flow with CSRF protection", async () => {
        const agent = request.agent(app)
        const newUser = { ...user, email: "complete-flow@example.com", role: "participant" }
        const csrf = await agent.get("/auth/csrf")
        expect(csrf.status).toBe(200)
        const token = csrf.body.csrfToken

        const registered = await agent.post("/auth/register").set("X-CSRF-Token", token).send(newUser)
        expect(registered.status).toBe(201)
        expect((await agent.post("/auth/register").set("X-CSRF-Token", token).send(newUser)).status).toBe(409)
        expect((await agent.post("/auth/register").set("X-CSRF-Token", token)
            .send({ ...newUser, role: "administrator" })).status).toBe(400)
        expect((await agent.post("/auth/login").set("X-CSRF-Token", token)
            .send({ email: newUser.email, password: "WrongPassword123!" })).status).toBe(401)

        const login = await agent.post("/auth/login").set("X-CSRF-Token", token)
            .send({ email: newUser.email, password: newUser.password })
        expect(login.status).toBe(200)
        const profile = await agent.get("/auth/me")
        expect(profile.status).toBe(200)
        expect(profile.body).toEqual({ id: registered.body.id, name: newUser.name, email: newUser.email, role: newUser.role })

        expect((await agent.post("/auth/logout").set("X-CSRF-Token", token)).status).toBe(403)
        const authenticatedCsrf = await agent.get("/auth/csrf")
        const logout = await agent.post("/auth/logout").set("X-CSRF-Token", authenticatedCsrf.body.csrfToken)
        expect(logout.status).toBe(200)
        expect((await agent.get("/auth/me")).status).toBe(401)

        const freshCsrf = await agent.get("/auth/csrf")
        const relogin = await agent.post("/auth/login").set("X-CSRF-Token", freshCsrf.body.csrfToken)
            .send({ email: newUser.email, password: newUser.password })
        expect(relogin.status).toBe(200)
    })

    it("requires a fresh CSRF token for logout and clears the session cookie", async () => {
        const { agent, login } = await createSession()
        const missingCsrf = await agent.post("/auth/logout")
        expect(missingCsrf.status).toBe(403)
        expect((await agent.get("/auth/me")).status).toBe(200)

        const csrf = await agent.get("/auth/csrf")
        const logout = await agent.post("/auth/logout").set("X-CSRF-Token", csrf.body.csrfToken)
        expect(logout.status).toBe(200)
        expect(logout.body).toEqual({ message: "Logged out" })
        expect(logout.headers["cache-control"]).toBe("no-store")
        const logoutCookies: unknown = logout.headers["set-cookie"]
        expect(Array.isArray(logoutCookies)).toBe(true)
        if (!Array.isArray(logoutCookies) || !logoutCookies.every(cookie => typeof cookie === "string")) {
            throw new Error("Invalid logout cookie headers")
        }
        expect(logoutCookies[0]).toContain("accessToken=;")
        expect(logoutCookies[0]).toContain("Expires=Thu, 01 Jan 1970")
        expect(logoutCookies[0]).toContain("Path=/")
        expect((await agent.get("/auth/me")).status).toBe(401)

        const loginCookies: unknown = login.headers["set-cookie"]
        if (!Array.isArray(loginCookies) || !loginCookies.every(cookie => typeof cookie === "string")) {
            throw new Error("Invalid login cookie headers")
        }
        const oldCookie = loginCookies[0].split(";")[0]
        expect((await request(app).get("/auth/me").set("Cookie", oldCookie)).status).toBe(200)
    })
})
