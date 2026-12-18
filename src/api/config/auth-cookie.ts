import { CookieOptions } from "express"

export const ACCESS_TOKEN_COOKIE = "accessToken"

export function getAccessTokenCookieOptions(): CookieOptions {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 1000,
    }
}
