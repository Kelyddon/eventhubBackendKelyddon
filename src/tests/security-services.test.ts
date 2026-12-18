import jwt from "jsonwebtoken"
import { getJwtSecret } from "../api/config/jwt-secret"
import { JwtTokenService } from "../infrastructure/security/jwt-token-service"
import { ScryptPasswordHasher } from "../infrastructure/security/scrypt-password-hasher"

describe("Scrypt password hasher", () => {
    const hasher = new ScryptPasswordHasher()

    it("verifies the correct password and rejects an incorrect one", async () => {
        const password = "StrongPassword123!"
        const hash = await hasher.hash(password)

        expect(hash).not.toContain(password)
        expect(await hasher.compare(password, hash)).toBe(true)
        expect(await hasher.compare("WrongPassword123!", hash)).toBe(false)
    })

    it("uses a different salt for each hash", async () => {
        const first = await hasher.hash("StrongPassword123!")
        const second = await hasher.hash("StrongPassword123!")
        expect(first).not.toBe(second)
    })

    it("checks the entire password, including bytes after the first 72", async () => {
        const prefix = "A".repeat(72)
        const hash = await hasher.hash(`${prefix}1!`)

        expect(await hasher.compare(`${prefix}2!`, hash)).toBe(false)
    })

    it("rejects malformed hashes explicitly", async () => {
        await expect(hasher.compare("password", "scrypt$invalid$hash")).rejects.toThrow("Invalid password hash")
    })
})

describe("JWT token service", () => {
    const secret = "test-only-secret-at-least-32-bytes-long"
    const service = new JwtTokenService(secret)

    it("generates a token valid for one hour and verifies its user ID", () => {
        const token = service.generate("user-1")
        const payload = jwt.decode(token)

        expect(service.verify(token)).toBe("user-1")
        expect(payload).not.toBeNull()
        if (typeof payload === "string" || payload === null) {
            throw new Error("Expected JWT payload")
        }
        expect(payload.exp! - payload.iat!).toBe(3600)
    })

    it("rejects invalid signatures, expired tokens and missing expiry", () => {
        const invalidSignature = jwt.sign({ sub: "user-1" }, "different-test-secret", { expiresIn: "1h" })
        const expired = jwt.sign({ sub: "user-1" }, secret, { expiresIn: -1 })
        const noExpiry = jwt.sign({ sub: "user-1" }, secret)

        expect(() => service.verify(invalidSignature)).toThrow()
        expect(() => service.verify(expired)).toThrow()
        expect(() => service.verify(noExpiry)).toThrow("Invalid token payload")
    })

    it("rejects tokens without a user ID and weak secret configuration", () => {
        const token = jwt.sign({}, secret, { expiresIn: "1h" })
        expect(() => service.verify(token)).toThrow("Invalid token payload")
        expect(() => service.generate(" ")).toThrow("User ID is required")
        expect(() => new JwtTokenService("short")).toThrow("JWT secret must be at least 32 bytes")
    })
})

describe("JWT secret configuration", () => {
    const previousSecret = process.env.JWT_SECRET

    afterEach(() => {
        if (previousSecret === undefined) {
            delete process.env.JWT_SECRET
        } else {
            process.env.JWT_SECRET = previousSecret
        }
    })

    it("requires a configured secret of at least 32 bytes", () => {
        delete process.env.JWT_SECRET
        expect(() => getJwtSecret()).toThrow("Missing environment variable: JWT_SECRET")

        process.env.JWT_SECRET = "short"
        expect(() => getJwtSecret()).toThrow("JWT_SECRET must be at least 32 bytes")

        process.env.JWT_SECRET = "test-only-secret-at-least-32-bytes-long"
        expect(getJwtSecret()).toBe(process.env.JWT_SECRET)
    })
})
