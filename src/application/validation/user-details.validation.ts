import { isEmail } from "class-validator"
import { ValidationError } from "../../domain/errors/validation.error"

export function validateUserIdentity(name: string, email: string): { name: string; email: string } {
    const normalizedName = name.trim()
    const normalizedEmail = email.trim()
    if (!normalizedName) {
        throw new ValidationError("Name is required")
    }
    if (!isEmail(normalizedEmail)) {
        throw new ValidationError("Email is invalid")
    }
    return { name: normalizedName, email: normalizedEmail }
}

export function validateUserPassword(password: string): void {
    if (Array.from(password).length < 12 ||
        !/\p{Lu}/u.test(password) || !/\p{Ll}/u.test(password) ||
        !/\p{Nd}/u.test(password) || !/[\p{P}\p{S}]/u.test(password)) {
        throw new ValidationError("Password must contain at least 12 characters, an uppercase letter, a lowercase letter, a digit and a special character")
    }
}
