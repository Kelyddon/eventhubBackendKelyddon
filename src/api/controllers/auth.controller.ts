import { AwilixContainer } from "awilix"
import { NextFunction, Request, Response } from "express"
import { ACCESS_TOKEN_COOKIE, getAccessTokenCookieOptions } from "../config/auth-cookie"
import { Dependencies } from "../config/dependency-injection"
import { parseLoginDto, parseRegisterDto } from "../dto/auth.dto"

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const input = parseRegisterDto(req.body)
        const id = await container.resolve("registerUserUseCase").execute(input)
        res.status(201).json({ id })
    } catch (error) {
        next(error)
    }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const input = parseLoginDto(req.body)
        const { token, user } = await container.resolve("loginUserUseCase").execute(input)
        res.set("Cache-Control", "no-store")
        res.cookie(ACCESS_TOKEN_COOKIE, token, getAccessTokenCookieOptions())
        res.status(200).json(user)
    } catch (error) {
        next(error)
    }
}

export function me(req: Request, res: Response): void {
    if (!req.user) {
        res.status(401).json({ error: "Unauthorized" })
        return
    }

    res.set("Cache-Control", "no-store")
    res.status(200).json(req.user)
}

export function logout(_req: Request, res: Response): void {
    const cookieOptions = getAccessTokenCookieOptions()
    delete cookieOptions.maxAge
    res.set("Cache-Control", "no-store")
    res.clearCookie(ACCESS_TOKEN_COOKIE, cookieOptions)
    res.status(200).json({ message: "Logged out" })
}
