import { AwilixContainer } from "awilix"
import { NextFunction, Request, Response } from "express"
import { Dependencies } from "../config/dependency-injection"
import { parseCreateEventDto, parseListEventsDto, parseUpdateEventDto, toEventResponse } from "../dto/event.dto"

export async function createEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.user) {
            res.status(401).json({ error: "Unauthorized" })
            return
        }

        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const input = parseCreateEventDto(req.body)
        const event = await container.resolve("createEventUseCase").execute({
            ...input,
            organizer: req.user,
        })

        res.status(201).json({
            id: event.props.id,
            event: toEventResponse(event),
        })
    } catch (error) {
        next(error)
    }
}

export async function getEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const event = await container.resolve("getEventUseCase").execute(req.params.id)
        res.status(200).json(toEventResponse(event))
    } catch (error) {
        next(error)
    }
}

export async function listEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const result = await container.resolve("listEventsUseCase").execute(parseListEventsDto(req.query))
        res.status(200).json({ ...result, events: result.events.map(toEventResponse) })
    } catch (error) {
        next(error)
    }
}

export async function updateEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.user) {
            res.status(401).json({ error: "Unauthorized" })
            return
        }

        const container: AwilixContainer<Dependencies> = req.app.locals.container
        const useCase = container.resolve("updateEventUseCase")
        // Check existence and ownership before validating the request body.
        await useCase.getAuthorizedEvent(req.params.id, req.user)
        const event = await useCase.execute(req.params.id, req.user, parseUpdateEventDto(req.body))
        res.status(200).json(toEventResponse(event))
    } catch (error) {
        next(error)
    }
}

export async function deleteEvent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        if (!req.user) {
            res.status(401).json({ error: "Unauthorized" })
            return
        }

        const container: AwilixContainer<Dependencies> = req.app.locals.container
        await container.resolve("deleteEventUseCase").execute(req.params.id, req.user)
        res.status(204).end()
    } catch (error) {
        next(error)
    }
}
