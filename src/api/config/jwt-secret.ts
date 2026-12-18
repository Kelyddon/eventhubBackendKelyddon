import "dotenv/config"

export function getJwtSecret(): string {
    const secret = process.env.JWT_SECRET
    if (!secret) {
        throw new Error("Missing environment variable: JWT_SECRET")
    }
    if (Buffer.byteLength(secret, "utf8") < 32 || !secret.trim()) {
        throw new Error("JWT_SECRET must be at least 32 bytes")
    }
    return secret
}
