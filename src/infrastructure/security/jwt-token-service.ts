import jwt from "jsonwebtoken"
import { InvalidTokenError } from "../../domain/errors/invalid-token.error"
import { ITokenService } from "../../domain/interfaces/token-service.interface"

export class JwtTokenService implements ITokenService {
    constructor(private readonly secret: string) {
        if (Buffer.byteLength(secret, "utf8") < 32 || !secret.trim()) {
            throw new Error("JWT secret must be at least 32 bytes")
        }
    }

    generate(userId: string): string {
        if (!userId.trim()) {
            throw new Error("User ID is required")
        }
        return jwt.sign({ sub: userId }, this.secret, { algorithm: "HS256", expiresIn: "1h" })
    }

    verify(token: string): string {
        const payload = jwt.verify(token, this.secret, { algorithms: ["HS256"], maxAge: "1h" })
        if (typeof payload === "string" || typeof payload.sub !== "string" ||
            !payload.sub.trim() || typeof payload.exp !== "number") {
            throw new InvalidTokenError()
        }
        return payload.sub
    }
}
