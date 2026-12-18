import { ValidationError } from "../../domain/errors/validation.error"

export function priceInCents(price: string): number {
    const invalidPrice = () => new ValidationError("Price must be a non-negative amount with at most two decimal places")
    if (typeof price !== "string") {
        throw invalidPrice()
    }

    const match = /^(\d{1,14})(?:\.(\d{1,2}))?$/.exec(price)
    if (!match) {
        throw invalidPrice()
    }

    const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"))
    if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new ValidationError("Price exceeds the supported amount")
    }

    const numericCents = Number(cents)
    // The JSON response expresses euros as a number; reject amounts it cannot represent exactly.
    const responsePrice = (numericCents / 100).toString()
    const responseMatch = /^(\d+)(?:\.(\d{1,2}))?$/.exec(responsePrice)
    if (!responseMatch ||
        BigInt(responseMatch[1]) * 100n + BigInt((responseMatch[2] ?? "").padEnd(2, "0")) !== cents) {
        throw new ValidationError("Price cannot be represented exactly in the response")
    }
    return numericCents
}
