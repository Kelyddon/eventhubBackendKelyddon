import { Router } from "express"
import { login, logout, me, register } from "../controllers/auth.controller"
import { authMiddleware } from "../middlewares/auth.middleware"
import { issueCsrfToken, requireCsrfToken } from "../middlewares/csrf.middleware"

const authRouter = Router()

authRouter.get("/csrf", issueCsrfToken)
authRouter.post("/register", requireCsrfToken, register)
authRouter.post("/login", requireCsrfToken, login)
authRouter.get("/me", authMiddleware, me)
authRouter.post("/logout", authMiddleware, requireCsrfToken, logout)

export { authRouter }
