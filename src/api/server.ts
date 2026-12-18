import { AwilixContainer } from "awilix"
import { AdministratorAlreadyExistsError } from "../domain/errors/administrator-already-exists.error"
import { ValidationError } from "../domain/errors/validation.error"
import app from "./app"
import { initializeAdministrator } from "./config/bootstrap-admin"
import { Dependencies } from "./config/dependency-injection"

const PORT = process.env.PORT || 8000

const startServer = async () => {
    const container: AwilixContainer<Dependencies> = app.locals.container
    await initializeAdministrator(container.resolve("bootstrapAdminUseCase"), process.env)

    await new Promise<void>((resolve, reject) => {
        const server = app.listen(PORT)
        const onError = (error: Error) => reject(error)
        server.once("error", onError)
        server.once("listening", () => {
            server.removeListener("error", onError)
            const address = server.address()
            const listeningPort = address && typeof address !== "string" ? address.port : PORT
            console.log(`✅ Server is running on port ${listeningPort}`)
            resolve()
        })
    })
}

startServer().catch((error: unknown) => {
    const detail = error instanceof ValidationError || error instanceof AdministratorAlreadyExistsError
        ? error.message
        : error instanceof Error ? error.name : "Unknown error"
    console.error(`Server startup failed: ${detail}`)
    process.exitCode = 1
})