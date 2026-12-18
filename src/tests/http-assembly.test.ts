import cookieParser from "cookie-parser"
import express from "express"
import request from "supertest"
import app from "../api/app"
import { createDependencies } from "../api/config/dependency-injection"
import { errorHandler } from "../api/middlewares/error-handler.middleware"
import { registerRateLimitStore } from "../api/middlewares/rate-limit.middleware"
import { authRouter } from "../api/routes/auth.routes"

describe("HTTP assembly", () => {
    const previousSecret = process.env.JWT_SECRET

    beforeAll(() => {
        process.env.JWT_SECRET = "test-only-http-assembly-secret-at-least-32-bytes"
    })

    afterAll(() => {
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    it("uses each application's own repositories for registration and login", async () => {
        function createTestApp() {
            const testApp = express()
            testApp.locals.container = createDependencies()
            testApp.use(cookieParser())
            testApp.use(express.json())
            testApp.use("/auth", authRouter)
            testApp.use(errorHandler)
            return testApp
        }

        const first = request.agent(createTestApp())
        const second = request.agent(createTestApp())
        const firstCsrf = await first.get("/auth/csrf")
        const secondCsrf = await second.get("/auth/csrf")
        const user = {
            name: "Separate User",
            email: "separate@example.com",
            password: "StrongPassword123!",
            role: "participant",
        }

        const registered = await first.post("/auth/register").set("X-CSRF-Token", firstCsrf.body.csrfToken).send(user)
        expect(registered.status).toBe(201)
        const unknown = await second.post("/auth/login").set("X-CSRF-Token", secondCsrf.body.csrfToken).send(user)
        expect(unknown.status).toBe(401)
        const login = await first.post("/auth/login").set("X-CSRF-Token", firstCsrf.body.csrfToken).send(user)
        expect(login.status).toBe(200)
        expect((await first.get("/auth/me")).body.id).toBe(registered.body.id)
        const independent = await second.post("/auth/register").set("X-CSRF-Token", secondCsrf.body.csrfToken).send(user)
        expect(independent.status).toBe(201)
    })

    it("returns JSON for unknown routes and unsupported request encodings", async () => {
        registerRateLimitStore.resetAll()
        const missing = await request(app).get("/unknown")
        expect(missing.status).toBe(404)
        expect(missing.body).toEqual({ error: "Not found" })

        const unsupported = await request(app).post("/auth/register")
            .set("Content-Type", "application/json")
            .set("Content-Encoding", "unsupported")
            .send('{"name":"Alice"}')
        expect(unsupported.status).toBe(415)
        expect(unsupported.body).toEqual({ error: "Unsupported request encoding" })
    })

    it("returns 413 when the JSON request body exceeds the allowed size", async () => {
        registerRateLimitStore.resetAll()
        const response = await request(app).post("/auth/register")
            .send({ name: "x".repeat(103000) })

        expect(response.status).toBe(413)
        expect(response.body).toEqual({ error: "Request body is too large" })
    })

    it("reports missing JWT configuration without exposing internal details", async () => {
        const configuredSecret = process.env.JWT_SECRET
        const logSpy = jest.spyOn(console, "error").mockImplementation(() => {})
        delete process.env.JWT_SECRET
        try {
            const response = await request(app).get("/auth/csrf")
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(logSpy).toHaveBeenCalledWith("Unexpected request error:", "Error")
        } finally {
            if (configuredSecret === undefined) {
                delete process.env.JWT_SECRET
            } else {
                process.env.JWT_SECRET = configuredSecret
            }
            logSpy.mockRestore()
        }
    })
})
