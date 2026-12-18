import { ErrorRequestHandler } from "express"
import { AuthenticationRequiredError } from "../../domain/errors/authentication-required.error"
import { EmailAlreadyExistsError } from "../../domain/errors/email-already-exists.error"
import { EventAlreadyStartedError } from "../../domain/errors/event-already-started.error"
import { EventNotFoundError } from "../../domain/errors/event-not-found.error"
import { ForbiddenError } from "../../domain/errors/forbidden.error"
import { InvalidCredentialsError } from "../../domain/errors/invalid-credentials.error"
import { ValidationError } from "../../domain/errors/validation.error"

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof EventNotFoundError) {
        res.status(404).json({ error: error.message })
        return
    }
    if (error instanceof AuthenticationRequiredError) {
        res.status(401).json({ error: "Unauthorized" })
        return
    }
    if (error instanceof ForbiddenError) {
        res.status(403).json({ error: "Forbidden" })
        return
    }
    if (error instanceof ValidationError) {
        res.status(400).json({ error: error.message })
        return
    }
    if (error instanceof EmailAlreadyExistsError || error instanceof EventAlreadyStartedError) {
        res.status(409).json({ error: error.message })
        return
    }
    if (error instanceof InvalidCredentialsError) {
        res.status(401).json({ error: error.message })
        return
    }
    if (error instanceof SyntaxError && "status" in error && error.status === 400) {
        res.status(400).json({ error: "Invalid JSON" })
        return
    }
    if (error instanceof Error && "status" in error && error.status === 413) {
        res.status(413).json({ error: "Request body is too large" })
        return
    }
    if (error instanceof Error && "status" in error && error.status === 415) {
        res.status(415).json({ error: "Unsupported request encoding" })
        return
    }

    console.error("Unexpected request error:", error instanceof Error ? error.name : "Unknown error")
    res.status(500).json({ error: "Internal server error" })
}
