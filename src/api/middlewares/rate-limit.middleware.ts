import { MemoryStore, rateLimit } from "express-rate-limit"

export const registerRateLimitStore = new MemoryStore()
export const loginRateLimitStore = new MemoryStore()

function createAuthRateLimiter(store: MemoryStore) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        store,
        message: { error: "Too many requests, please try again later" },
    })
}

export const registerRateLimiter = createAuthRateLimiter(registerRateLimitStore)
export const loginRateLimiter = createAuthRateLimiter(loginRateLimitStore)
