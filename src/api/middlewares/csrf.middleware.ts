import { createHmac, randomBytes, timingSafeEqual } from "crypto"
import { NextFunction, Request, Response } from "express"
import { ACCESS_TOKEN_COOKIE, getAccessTokenCookieOptions } from "../config/auth-cookie"
import { getJwtSecret } from "../config/jwt-secret"

const CSRF_COOKIE = "csrfNonce"

function readCookie(req: Request, name: string): string | undefined {
    const value: unknown = req.cookies[name]
    return typeof value === "string" ? value : undefined
}

function createToken(nonce: string, accessToken: string): string {
    return createHmac("sha256", getJwtSecret())
        .update(`eventhub-csrf-v1|${nonce}|${accessToken}`)
        .digest("base64url")
}

export function issueCsrfToken(req: Request, res: Response, next: NextFunction): void {
    try {
        const nonce = randomBytes(32).toString("hex")
        const token = createToken(nonce, readCookie(req, ACCESS_TOKEN_COOKIE) ?? "")
        res.set("Cache-Control", "no-store")
        res.cookie(CSRF_COOKIE, nonce, getAccessTokenCookieOptions())
        res.status(200).json({ csrfToken: token })
    } catch (error) {
        next(error)
    }
}

export function requireCsrfToken(req: Request, res: Response, next: NextFunction): void {
    try {
        const origin = req.get("Origin")
        if (origin && origin !== `${req.protocol}://${req.get("host")}`) {
            res.status(403).json({ error: "Invalid request origin" })
            return
        }

        const nonce = readCookie(req, CSRF_COOKIE)
        const token = req.get("X-CSRF-Token")
        if (!nonce || !/^[0-9a-f]{64}$/.test(nonce) ||
            !token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
            res.status(403).json({ error: "Invalid CSRF token" })
            return
        }

        const expected = createToken(nonce, readCookie(req, ACCESS_TOKEN_COOKIE) ?? "")
        if (!timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
            res.status(403).json({ error: "Invalid CSRF token" })
            return
        }
        next()
    } catch (error) {
        next(error)
    }
}
