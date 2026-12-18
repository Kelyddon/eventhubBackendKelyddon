import cookieParser from "cookie-parser"
import express from "express"
import jwt from "jsonwebtoken"
import request from "supertest"
import { createDependencies } from "../api/config/dependency-injection"
import { authMiddleware } from "../api/middlewares/auth.middleware"
import { authorizeRoles } from "../api/middlewares/authorize-roles.middleware"
import { errorHandler } from "../api/middlewares/error-handler.middleware"
import { User, UserRole } from "../domain/entities/user"

describe("Authentication and role authorization", () => {
    const secret = "test-only-authorization-secret-at-least-32-bytes"
    const previousSecret = process.env.JWT_SECRET
    let app = express()
    let dependencies = createDependencies()

    beforeEach(async () => {
        process.env.JWT_SECRET = secret
        dependencies = createDependencies()
        app = express()
        app.locals.container = dependencies
        app.use(cookieParser())
        app.get("/protected", authMiddleware, (req, res) => res.json(req.user))
        app.get("/organizer", authMiddleware, authorizeRoles("organizer", "administrator"), (_req, res) => res.sendStatus(204))
        app.get("/role-only", authorizeRoles("organizer"), (_req, res) => res.sendStatus(204))
        app.use(errorHandler)

        const roles: UserRole[] = ["participant", "organizer", "administrator"]
        for (const role of roles) {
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
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    it("authenticates a valid cookie without exposing the password hash", async () => {
        const token = dependencies.resolve("tokenService").generate("participant")
        const response = await request(app).get("/protected").set("Cookie", `accessToken=${token}`)

        expect(response.status).toBe(200)
        expect(response.body).toEqual({
            id: "participant",
            name: "participant",
            email: "participant@example.com",
            role: "participant",
        })
    })

    it("rejects missing, invalid, expired or unknown-user tokens", async () => {
        const expired = jwt.sign({ sub: "participant" }, secret, { expiresIn: -1 })
        const invalidSignature = jwt.sign({ sub: "participant" }, "different-test-secret", { expiresIn: "1h" })
        const invalidPayload = jwt.sign({}, secret, { expiresIn: "1h" })
        const unknownUser = dependencies.resolve("tokenService").generate("unknown")

        const noCookie = await request(app).get("/protected")
        expect(noCookie.status).toBe(401)
        expect(noCookie.body).toEqual({ error: "Unauthorized" })
        for (const token of ["invalid", expired, invalidSignature, invalidPayload, unknownUser]) {
            const response = await request(app).get("/protected").set("Cookie", `accessToken=${token}`)
            expect(response.status).toBe(401)
            expect(response.body).toEqual({ error: "Unauthorized" })
        }
    })

    it("permits only allowed roles and ignores any role claimed in the JWT", async () => {
        const forgedRole = jwt.sign({ sub: "participant", role: "administrator" }, secret, { expiresIn: "1h" })
        const denied = await request(app).get("/organizer").set("Cookie", `accessToken=${forgedRole}`)
        expect(denied.status).toBe(403)
        expect(denied.body).toEqual({ error: "Forbidden" })

        for (const role of ["organizer", "administrator"]) {
            const token = dependencies.resolve("tokenService").generate(role)
            const allowed = await request(app).get("/organizer").set("Cookie", `accessToken=${token}`)
            expect(allowed.status).toBe(204)
        }
        expect((await request(app).get("/role-only")).status).toBe(401)
    })

    it.each([
        ["generic", new Error("sensitive storage failure"), "Error"],
        ["JWT-shaped", new jwt.JsonWebTokenError("sensitive storage failure"), "JsonWebTokenError"],
        ["non-Error", "sensitive storage failure", "Unknown error"],
    ])("reports a %s repository failure as a server error without exposing details", async (_label, failure, errorName) => {
        const token = dependencies.resolve("tokenService").generate("participant")
        const repository = dependencies.resolve("userRepository")
        const repositorySpy = jest.spyOn(repository, "findById").mockRejectedValue(failure)
        const logSpy = jest.spyOn(console, "error").mockImplementation(() => {})
        try {
            const response = await request(app).get("/protected").set("Cookie", `accessToken=${token}`)
            expect(response.status).toBe(500)
            expect(response.body).toEqual({ error: "Internal server error" })
            expect(logSpy).toHaveBeenCalledWith("Unexpected request error:", errorName)
        } finally {
            repositorySpy.mockRestore()
            logSpy.mockRestore()
        }
    })
})
