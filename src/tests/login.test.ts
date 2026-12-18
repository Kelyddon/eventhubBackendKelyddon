import request from "supertest"
import app from "../api/app"
import { getAccessTokenCookieOptions } from "../api/config/auth-cookie"
import { createDependencies } from "../api/config/dependency-injection"
import { loginRateLimitStore, registerRateLimitStore } from "../api/middlewares/rate-limit.middleware"
import { JwtTokenService } from "../infrastructure/security/jwt-token-service"

describe("POST /auth/login", () => {
    const secret = "test-only-login-secret-at-least-32-bytes"
    const previousSecret = process.env.JWT_SECRET
    let agent = request.agent(app)
    let csrfToken: string
    const user = {
        name: "Login User",
        email: "login-user@example.com",
        password: "StrongPassword123!",
        role: "participant",
    }

    beforeAll(async () => {
        process.env.JWT_SECRET = secret
        const registrationAgent = request.agent(app)
        const csrf = await registrationAgent.get("/auth/csrf")
        expect(csrf.status).toBe(200)
        const response = await registrationAgent.post("/auth/register")
            .set("X-CSRF-Token", csrf.body.csrfToken).send(user)
        expect(response.status).toBe(201)
    })

    beforeEach(async () => {
        registerRateLimitStore.resetAll()
        loginRateLimitStore.resetAll()
        agent = request.agent(app)
        const response = await agent.get("/auth/csrf")
        expect(response.status).toBe(200)
        csrfToken = response.body.csrfToken
    })

    afterAll(() => {
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    it("returns public user details and an HttpOnly one-hour JWT cookie", async () => {
        const response = await agent.post("/auth/login").set("X-CSRF-Token", csrfToken).send({
            email: " LOGIN-USER@example.com ",
            password: user.password,
        })

        expect(response.status).toBe(200)
        expect(response.body).toEqual({
            id: expect.any(String),
            name: user.name,
            email: user.email,
            role: user.role,
        })
        expect(response.headers["cache-control"]).toBe("no-store")
        const cookies: unknown = response.headers["set-cookie"]
        expect(cookies).toHaveLength(1)
        if (!Array.isArray(cookies) || !cookies.every(cookie => typeof cookie === "string")) {
            throw new Error("Invalid authentication cookie headers")
        }
        expect(cookies[0]).toContain("HttpOnly")
        expect(cookies[0]).toContain("SameSite=Lax")
        expect(cookies[0]).toContain("Max-Age=3600")
        expect(cookies[0]).toContain("Path=/")
        const token = cookies[0].split(";")[0].slice("accessToken=".length)
        expect(new JwtTokenService(secret).verify(token)).toBe(response.body.id)
    })

    it("returns the same error without a cookie for an unknown email or wrong password", async () => {
        const wrongPassword = await agent.post("/auth/login").set("X-CSRF-Token", csrfToken).send({
            email: user.email,
            password: "WrongPassword123!",
        })
        const unknownEmail = await agent.post("/auth/login").set("X-CSRF-Token", csrfToken).send({
            email: "not-registered@example.com",
            password: user.password,
        })

        for (const response of [wrongPassword, unknownEmail]) {
            expect(response.status).toBe(401)
            expect(response.body).toEqual({ error: "Invalid email or password" })
            expect(response.headers["set-cookie"]).toBeUndefined()
        }
    })

    it("rejects missing or incorrectly typed credentials", async () => {
        for (const payload of [{ email: user.email }, { email: 123, password: user.password }]) {
            const response = await agent.post("/auth/login").set("X-CSRF-Token", csrfToken).send(payload)
            expect(response.status).toBe(400)
            expect(response.headers["set-cookie"]).toBeUndefined()
        }
    })

    it("fails explicitly if JWT_SECRET is not configured", () => {
        delete process.env.JWT_SECRET
        try {
            expect(() => createDependencies().resolve("loginUserUseCase")).toThrow("Missing environment variable: JWT_SECRET")
        } finally {
            process.env.JWT_SECRET = secret
        }
    })
})

describe("Authentication cookie configuration", () => {
    it("requires HTTPS in production", () => {
        const previousEnvironment = process.env.NODE_ENV
        try {
            process.env.NODE_ENV = "production"
            expect(getAccessTokenCookieOptions().secure).toBe(true)
            process.env.NODE_ENV = "development"
            expect(getAccessTokenCookieOptions().secure).toBe(false)
        } finally {
            process.env.NODE_ENV = previousEnvironment
        }
    })
})
