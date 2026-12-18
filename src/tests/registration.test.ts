import request from "supertest"
import app from "../api/app"
import container from "../api/config/dependency-injection"
import { registerRateLimitStore } from "../api/middlewares/rate-limit.middleware"
import { ScryptPasswordHasher } from "../infrastructure/security/scrypt-password-hasher"

describe("POST /auth/register", () => {
    const previousSecret = process.env.JWT_SECRET
    let agent = request.agent(app)
    let csrfToken: string
    const validUser = {
        name: "Alice",
        email: "registration-alice@example.com",
        password: "StrongPassword123!",
        role: "organizer",
    }

    beforeAll(() => {
        process.env.JWT_SECRET = "test-only-registration-secret-at-least-32-bytes"
    })

    beforeEach(async () => {
        registerRateLimitStore.resetAll()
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

    it("creates an organizer with a hashed password and returns only the ID", async () => {
        const response = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send(validUser)

        expect(response.status).toBe(201)
        expect(Object.keys(response.body)).toEqual(["id"])
        expect(response.body.id).toEqual(expect.any(String))

        const saved = await container.resolve("userRepository").findById(response.body.id)
        expect(saved).not.toBeNull()
        expect(saved!.props.role).toBe("organizer")
        expect(saved!.props.passwordHash).not.toBe(validUser.password)
        expect(await new ScryptPasswordHasher().compare(validUser.password, saved!.props.passwordHash)).toBe(true)
    })

    it("accepts a participant", async () => {
        const response = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({
            ...validUser,
            email: "registration-participant@example.com",
            role: "participant",
        })

        expect(response.status).toBe(201)
        const saved = await container.resolve("userRepository").findById(response.body.id)
        expect(saved!.props.role).toBe("participant")
    })

    it.each([
        ["missing name", { name: undefined }],
        ["blank name", { name: "   " }],
        ["invalid email", { email: "invalid" }],
        ["short password", { password: "Aa1!" }],
        ["password without uppercase", { password: "lowercase123!" }],
        ["password without lowercase", { password: "UPPERCASE123!" }],
        ["password without a digit", { password: "PasswordWithoutDigit!" }],
        ["password without a special character", { password: "PasswordWithoutSpecial123" }],
        ["administrator role", { role: "administrator" }],
        ["unknown role", { role: "unknown" }],
    ])("rejects %s", async (_description, changes) => {
        const response = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({ ...validUser, ...changes })
        expect(response.status).toBe(400)
        expect(response.headers["content-type"]).toMatch(/^application\/json\b/)
        expect(response.body).toEqual({ error: expect.any(String) })
    })

    it("rejects malformed JSON", async () => {
        const response = await agent
            .post("/auth/register")
            .set("X-CSRF-Token", csrfToken)
            .set("Content-Type", "application/json")
            .send('{"name":')
        expect(response.status).toBe(400)
        expect(response.body).toEqual({ error: "Invalid JSON" })
    })

    it("rejects an email already registered, ignoring case and surrounding spaces", async () => {
        const first = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({
            ...validUser,
            email: "registration-duplicate@example.com",
        })
        const duplicate = await agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send({
            ...validUser,
            email: " REGISTRATION-DUPLICATE@example.com ",
        })

        expect(first.status).toBe(201)
        expect(duplicate.status).toBe(409)
        expect(duplicate.body).toEqual({ error: "Email already exists" })
    })

    it("allows only one concurrent registration for the same email", async () => {
        const payload = { ...validUser, email: "registration-concurrent@example.com" }
        const responses = await Promise.all([
            agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send(payload),
            agent.post("/auth/register").set("X-CSRF-Token", csrfToken).send(payload),
        ])

        expect(responses.map(response => response.status).sort()).toEqual([201, 409])
    })
})
