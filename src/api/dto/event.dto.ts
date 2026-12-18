import { isISO8601 } from "class-validator"
import { CreateEventPayload } from "../../application/usecases/create-event.usecase"
import { ListEventsInput, MAX_EVENT_PAGE_SIZE } from "../../application/usecases/list-events.usecase"
import { UpdateEventChanges } from "../../application/usecases/update-event.usecase"
import { Event } from "../../domain/entities/event"
import { ValidationError } from "../../domain/errors/validation.error"

export function toEventResponse(event: Event) {
    return { ...event.props, price: event.props.price / 100 }
}

function parseStartDate(value: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
        !isISO8601(value, { strict: true, strictSeparator: true })) {
        throw new ValidationError("Start date must be a valid ISO 8601 date with timezone")
    }
    return new Date(value)
}

export function parseUpdateEventDto(body: unknown): UpdateEventChanges {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
        throw new ValidationError("Invalid event fields")
    }
    const stringFields = ["title", "description", "venueId", "categoryId", "price"] as const
    const allowedFields = new Set<string>([...stringFields, "startDate", "capacity", "imageUrl"])
    const fields = Object.keys(body)
    if (fields.length === 0 || fields.some(field => !allowedFields.has(field))) {
        throw new ValidationError("Provide only modifiable event fields")
    }

    const changes: UpdateEventChanges = {}
    for (const field of stringFields) {
        if (field in body) {
            const value = body[field]
            if (typeof value !== "string") {
                throw new ValidationError("Invalid event fields")
            }
            changes[field] = value
        }
    }
    if ("startDate" in body) {
        if (typeof body.startDate !== "string") {
            throw new ValidationError("Invalid event fields")
        }
        changes.startDate = parseStartDate(body.startDate)
    }
    if ("capacity" in body) {
        if (typeof body.capacity !== "number") {
            throw new ValidationError("Invalid event fields")
        }
        changes.capacity = body.capacity
    }
    if ("imageUrl" in body) {
        if (body.imageUrl !== null && typeof body.imageUrl !== "string") {
            throw new ValidationError("Invalid event fields")
        }
        changes.imageUrl = body.imageUrl
    }
    return changes
}

function positiveInteger(value: unknown, name: string, defaultValue: number, max: number): number {
    if (value === undefined) {
        return defaultValue
    }
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
        throw new ValidationError(`${name} must be a positive integer`)
    }
    const parsed = Number(value)
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
        throw new ValidationError(`${name} must be a positive integer not exceeding ${max}`)
    }
    return parsed
}

function optionalId(value: unknown, name: string): string | undefined {
    if (value === undefined) {
        return undefined
    }
    if (typeof value !== "string" || value.trim() === "") {
        throw new ValidationError(`${name} must be a non-empty string`)
    }
    return value
}

export function parseListEventsDto(query: unknown): ListEventsInput {
    if (typeof query !== "object" || query === null || Array.isArray(query)) {
        throw new ValidationError("Invalid query parameters")
    }

    const page = positiveInteger("page" in query ? query.page : undefined, "page", 1, Number.MAX_SAFE_INTEGER)
    const limit = positiveInteger("limit" in query ? query.limit : undefined, "limit", 10, MAX_EVENT_PAGE_SIZE)
    const categoryId = optionalId("categoryId" in query ? query.categoryId : undefined, "categoryId")
    const venueId = optionalId("venueId" in query ? query.venueId : undefined, "venueId")
    const dateValue = "date" in query ? query.date : undefined
    let date: Date | undefined
    if (dateValue !== undefined) {
        if (typeof dateValue !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
            throw new ValidationError("date must be a valid UTC day in YYYY-MM-DD format")
        }
        date = new Date(`${dateValue}T00:00:00.000Z`)
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateValue) {
            throw new ValidationError("date must be a valid UTC day in YYYY-MM-DD format")
        }
    }

    return { page, limit, categoryId, venueId, date }
}

export function parseCreateEventDto(body: unknown): Omit<CreateEventPayload, "organizer"> {
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        !("title" in body) || typeof body.title !== "string" ||
        !("description" in body) || typeof body.description !== "string" ||
        !("startDate" in body) || typeof body.startDate !== "string" ||
        !("venueId" in body) || typeof body.venueId !== "string" ||
        !("categoryId" in body) || typeof body.categoryId !== "string" ||
        !("capacity" in body) || typeof body.capacity !== "number" ||
        ("price" in body && typeof body.price !== "string") ||
        ("imageUrl" in body && typeof body.imageUrl !== "string")) {
        throw new ValidationError("Invalid event fields")
    }

    return {
        title: body.title,
        description: body.description,
        startDate: parseStartDate(body.startDate),
        venueId: body.venueId,
        categoryId: body.categoryId,
        capacity: body.capacity,
        price: "price" in body && typeof body.price === "string" ? body.price : undefined,
        imageUrl: "imageUrl" in body && typeof body.imageUrl === "string" ? body.imageUrl : undefined,
    }
}
