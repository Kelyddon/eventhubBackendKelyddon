import { ChildProcessWithoutNullStreams, spawn, spawnSync } from "child_process"
import request from "supertest"
import { initializeAdministrator } from "../api/config/bootstrap-admin"
import { createDependencies } from "../api/config/dependency-injection"
import { User } from "../domain/entities/user"
import { AdministratorAlreadyExistsError } from "../domain/errors/administrator-already-exists.error"
import { EmailAlreadyExistsError } from "../domain/errors/email-already-exists.error"
import { ValidationError } from "../domain/errors/validation.error"
import { ScryptPasswordHasher } from "../infrastructure/security/scrypt-password-hasher"

const adminEnv = {
    ADMIN_BOOTSTRAP: "true",
    ADMIN_NAME: "Initial Admin",
    ADMIN_EMAIL: "initial-admin@example.com",
    ADMIN_PASSWORD: "StrongAdminPassword123!",
}

describe("Administrator initialization", () => {
    it.each([undefined, "false"])("does not create an administrator when activation is %p", async (flag) => {
        const container = createDependencies()
        const save = jest.spyOn(container.resolve("userRepository"), "saveFirstAdministrator")
        await initializeAdministrator(container.resolve("bootstrapAdminUseCase"), { ...adminEnv, ADMIN_BOOTSTRAP: flag })
        expect(save).not.toHaveBeenCalled()
    })

    it.each([
        ["invalid activation", { ADMIN_BOOTSTRAP: "yes" }],
        ["missing name", { ADMIN_NAME: undefined }],
        ["missing email", { ADMIN_EMAIL: undefined }],
        ["missing password", { ADMIN_PASSWORD: undefined }],
        ["blank name", { ADMIN_NAME: "   " }],
        ["invalid email", { ADMIN_EMAIL: "invalid" }],
        ["weak password", { ADMIN_PASSWORD: "short" }],
    ])("rejects %s without creating a user", async (_label, changes) => {
        const container = createDependencies()
        const save = jest.spyOn(container.resolve("userRepository"), "saveFirstAdministrator")
        await expect(initializeAdministrator(container.resolve("bootstrapAdminUseCase"), { ...adminEnv, ...changes }))
            .rejects.toThrow(ValidationError)
        expect(save).not.toHaveBeenCalled()
    })

    it("creates an administrator with a hashed password and recreates it in a fresh container", async () => {
        const container = createDependencies()
        await initializeAdministrator(container.resolve("bootstrapAdminUseCase"), adminEnv)

        const admin = await container.resolve("userRepository").findByEmail("INITIAL-ADMIN@example.com")
        expect(admin).not.toBeNull()
        if (!admin) {
            throw new Error("Expected an administrator")
        }
        expect(admin.props.role).toBe("administrator")
        expect(admin.props.name).toBe("Initial Admin")
        expect(admin.props.passwordHash).not.toContain(adminEnv.ADMIN_PASSWORD)
        expect(await new ScryptPasswordHasher().compare(adminEnv.ADMIN_PASSWORD, admin.props.passwordHash)).toBe(true)

        const restarted = createDependencies()
        expect(await restarted.resolve("userRepository").findByEmail(adminEnv.ADMIN_EMAIL)).toBeNull()
        await initializeAdministrator(restarted.resolve("bootstrapAdminUseCase"), adminEnv)
        expect((await restarted.resolve("userRepository").findByEmail(adminEnv.ADMIN_EMAIL))?.props.role).toBe("administrator")
    })

    it("does not replace a user when the configured email is already in use", async () => {
        const container = createDependencies()
        const user = new User({
            id: "participant", name: "Participant", email: adminEnv.ADMIN_EMAIL,
            passwordHash: "existing-hash", role: "participant",
        })
        await container.resolve("userRepository").save(user)
        await expect(initializeAdministrator(container.resolve("bootstrapAdminUseCase"), adminEnv))
            .rejects.toThrow(EmailAlreadyExistsError)
        expect(await container.resolve("userRepository").findByEmail(adminEnv.ADMIN_EMAIL)).toEqual(user)
    })

    it("does not accept a non-administrator as the first administrator", async () => {
        const repository = createDependencies().resolve("userRepository")
        const participant = new User({
            id: "participant", name: "Participant", email: adminEnv.ADMIN_EMAIL,
            passwordHash: "existing-hash", role: "participant",
        })

        await expect(repository.saveFirstAdministrator(participant)).rejects.toThrow("administrator role")
        expect(await repository.findByEmail(adminEnv.ADMIN_EMAIL)).toBeNull()
    })

    it("allows only one first administrator, even for concurrent initializations", async () => {
        const container = createDependencies()
        const usecase = container.resolve("bootstrapAdminUseCase")
        const other = { ...adminEnv, ADMIN_EMAIL: "other-admin@example.com" }
        const results = await Promise.allSettled([
            initializeAdministrator(usecase, adminEnv),
            initializeAdministrator(usecase, other),
        ])

        expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1)
        const failed = results.find(result => result.status === "rejected")
        expect(failed?.status).toBe("rejected")
        if (failed?.status !== "rejected") {
            throw new Error("Expected one initialization failure")
        }
        expect(failed.reason).toBeInstanceOf(AdministratorAlreadyExistsError)
        const users = await Promise.all([
            container.resolve("userRepository").findByEmail(adminEnv.ADMIN_EMAIL),
            container.resolve("userRepository").findByEmail(other.ADMIN_EMAIL),
        ])
        expect(users.filter(Boolean)).toHaveLength(1)
    })
})

function waitForServer(child: ChildProcessWithoutNullStreams): Promise<number> {
    return new Promise((resolve, reject) => {
        let output = ""
        const timer = setTimeout(() => reject(new Error("Server did not start in time")), 15000)
        child.once("error", error => {
            clearTimeout(timer)
            reject(error)
        })
        child.once("exit", () => {
            clearTimeout(timer)
            reject(new Error("Server exited before becoming ready"))
        })
        child.stdout.on("data", (chunk: Buffer) => {
            output += chunk.toString()
            const match = /Server is running on port (\d+)/.exec(output)
            if (match) {
                clearTimeout(timer)
                resolve(Number(match[1]))
            }
        })
    })
}

describe("Administrator bootstrap at server startup", () => {
    const childEnv = {
        ...process.env,
        ...adminEnv,
        JWT_SECRET: "test-only-admin-bootstrap-secret-at-least-32-bytes",
        PORT: "0",
    }

    it("fails before listening when administrator configuration is invalid, without logging the password", () => {
        const badPassword = "short"
        const result = spawnSync(process.execPath, ["--import", "tsx", "src/api/server.ts"], {
            cwd: process.cwd(),
            env: { ...childEnv, ADMIN_PASSWORD: badPassword },
            encoding: "utf8",
            timeout: 15000,
        })

        expect(result.status).toBe(1)
        expect(result.stderr).toContain("Server startup failed:")
        expect(result.stderr).toContain("Password must contain")
        expect(result.stderr).not.toContain(badPassword)
        expect(result.stdout).not.toContain("Server is running")
    }, 20000)

    it("starts with the administrator available through the normal login flow", async () => {
        const child = spawn(process.execPath, ["--import", "tsx", "src/api/server.ts"], {
            cwd: process.cwd(), env: childEnv, stdio: "pipe",
        })
        let output = ""
        child.stdout.on("data", (chunk: Buffer) => { output += chunk.toString() })
        child.stderr.on("data", (chunk: Buffer) => { output += chunk.toString() })
        const exited = new Promise<void>(resolve => child.once("exit", () => resolve()))
        try {
            const port = await waitForServer(child)
            const agent = request.agent(`http://127.0.0.1:${port}`)
            const csrf = await agent.get("/auth/csrf")
            expect(csrf.status).toBe(200)
            const login = await agent.post("/auth/login")
                .set("X-CSRF-Token", csrf.body.csrfToken)
                .send({ email: adminEnv.ADMIN_EMAIL, password: adminEnv.ADMIN_PASSWORD })
            expect(login.status).toBe(200)
            expect(login.body).toMatchObject({ email: adminEnv.ADMIN_EMAIL, role: "administrator" })
            expect(login.body).not.toHaveProperty("password")
            expect(login.body).not.toHaveProperty("passwordHash")
            expect((await agent.get("/auth/me")).body).toEqual(login.body)

            const authenticatedCsrf = await agent.get("/auth/csrf")
            const denied = await agent.post("/events").set("X-CSRF-Token", authenticatedCsrf.body.csrfToken).send({})
            expect(denied.status).toBe(403)
            expect(denied.body).toEqual({ error: "Forbidden" })
            expect(output).not.toContain(adminEnv.ADMIN_PASSWORD)
        } finally {
            if (child.exitCode === null && child.signalCode === null) {
                child.kill()
            }
            await exited
        }
    }, 25000)
})
