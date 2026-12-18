import { LoginUserPayload } from "../../application/usecases/login-user.usecase"
import { RegisterUserPayload } from "../../application/usecases/register-user.usecase"
import { ValidationError } from "../../domain/errors/validation.error"

export function parseRegisterDto(body: unknown): RegisterUserPayload {
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        !("name" in body) || typeof body.name !== "string" ||
        !("email" in body) || typeof body.email !== "string" ||
        !("password" in body) || typeof body.password !== "string" ||
        !("role" in body) || typeof body.role !== "string") {
        throw new ValidationError("Name, email, password and role must be strings")
    }

    return { name: body.name, email: body.email, password: body.password, role: body.role }
}

export function parseLoginDto(body: unknown): LoginUserPayload {
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        !("email" in body) || typeof body.email !== "string" ||
        !("password" in body) || typeof body.password !== "string") {
        throw new ValidationError("Email and password must be strings")
    }

    return { email: body.email, password: body.password }
}
