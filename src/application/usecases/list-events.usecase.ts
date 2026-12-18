import { Event } from "../../domain/entities/event"
import { ValidationError } from "../../domain/errors/validation.error"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"

export const MAX_EVENT_PAGE_SIZE = 100

export interface ListEventsInput {
    page: number
    limit: number
    categoryId?: string
    venueId?: string
    date?: Date
}

export interface ListEventsResult {
    events: Event[]
    page: number
    limit: number
    total: number
    totalPages: number
}

export class ListEventsUseCase {
    constructor(private readonly eventRepository: IEventRepository) {}

    async execute(input: ListEventsInput): Promise<ListEventsResult> {
        if (!Number.isSafeInteger(input.page) || input.page < 1) {
            throw new ValidationError("page must be a positive safe integer")
        }
        if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAX_EVENT_PAGE_SIZE) {
            throw new ValidationError(`limit must be between 1 and ${MAX_EVENT_PAGE_SIZE}`)
        }
        const dayStart = input.date?.getTime()
        if (dayStart !== undefined && (!Number.isFinite(dayStart) || dayStart % 86400000 !== 0)) {
            throw new ValidationError("date must be a valid UTC day")
        }

        const allEvents = await this.eventRepository.findAll()
        const filtered = allEvents.filter(event => {
            const startTime = event.props.startDate.getTime()
            return (input.categoryId === undefined || event.props.categoryId === input.categoryId) &&
                (input.venueId === undefined || event.props.venueId === input.venueId) &&
                (dayStart === undefined || (startTime >= dayStart && startTime < dayStart + 86400000))
        })

        filtered.sort((a, b) => {
            const dateOrder = a.props.startDate.getTime() - b.props.startDate.getTime()
            if (dateOrder !== 0) {
                return dateOrder
            }
            return a.props.id < b.props.id ? -1 : a.props.id > b.props.id ? 1 : 0
        })

        const total = filtered.length
        const totalPages = Math.ceil(total / input.limit)
        const start = input.page > totalPages ? total : (input.page - 1) * input.limit

        return {
            events: filtered.slice(start, start + input.limit),
            page: input.page,
            limit: input.limit,
            total,
            totalPages,
        }
    }
}
