import { Router } from "express"
import { createEvent, deleteEvent, getEvent, listEvents, updateEvent } from "../controllers/event.controller"
import { authMiddleware } from "../middlewares/auth.middleware"
import { authorizeRoles } from "../middlewares/authorize-roles.middleware"
import { requireCsrfToken } from "../middlewares/csrf.middleware"

const eventRouter = Router()

eventRouter.post("/", authMiddleware, authorizeRoles("organizer"), requireCsrfToken, createEvent)
eventRouter.get("/", listEvents)
eventRouter.get("/:id", getEvent)
eventRouter.patch("/:id", authMiddleware, authorizeRoles("organizer", "administrator"), requireCsrfToken, updateEvent)
eventRouter.delete("/:id", authMiddleware, authorizeRoles("organizer", "administrator"), requireCsrfToken, deleteEvent)

export { eventRouter }
