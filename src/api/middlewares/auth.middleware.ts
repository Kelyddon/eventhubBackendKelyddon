import { AwilixContainer } from "awilix"
import { NextFunction, Request, Response } from "express"
import { JsonWebTokenError } from "jsonwebtoken"
import { UserRole } from "../../domain/entities/user"
import { InvalidTokenError } from "../../domain/errors/invalid-token.error"
import { ACCESS_TOKEN_COOKIE } from "../config/auth-cookie"
import { Dependencies } from "../config/dependency-injection"

export interface AuthenticatedUser {
    id: string
    name: string
    email: string
    role: UserRole
}

declare global {
    namespace Express {
        interface Request {
            user?: AuthenticatedUser
        }
    }
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const cookies: unknown = req.cookies
        if (typeof cookies !== "object" || cookies === null ||
            !(ACCESS_TOKEN_COOKIE in cookies) ||
            typeof cookies[ACCESS_TOKEN_COOKIE] !== "string" ||
            !cookies[ACCESS_TOKEN_COOKIE]) {
            res.status(401).json({ error: "Unauthorized" })
            return
        }

        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const tokenService = container.resolve("tokenService")
        let userId: string
        try {
            userId = tokenService.verify(cookies[ACCESS_TOKEN_COOKIE])
        } catch (error) {
            if (error instanceof JsonWebTokenError || error instanceof InvalidTokenError) {
                res.status(401).json({ error: "Unauthorized" })
                return
            }
            throw error
        }
        const user = await container.resolve("userRepository").findById(userId)
        if (!user) {
            res.status(401).json({ error: "Unauthorized" })
            return
        }

        req.user = {
            id: user.props.id,
            name: user.props.name,
            email: user.props.email,
            role: user.props.role,
        }
        next()
    } catch (error) {
        next(error)
    }
}
