import { Event } from "../../domain/entities/event"
import { EventAlreadyStartedError } from "../../domain/errors/event-already-started.error"
import { EventNotFoundError } from "../../domain/errors/event-not-found.error"
import { ValidationError } from "../../domain/errors/validation.error"
import { ICategoryRepository } from "../../domain/interfaces/category-repository.interface"
import { IDateGenerator } from "../../domain/interfaces/date-generator.interface"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"
import { IVenueRepository } from "../../domain/interfaces/venue-repository.interface"
import { EventActor, getAuthorizedEvent } from "../validation/event-access.validation"
import { priceInCents } from "../validation/event-price.validation"
import { validateEventReferences } from "../validation/event-references.validation"

export interface UpdateEventChanges {
    title?: string
    description?: string
    startDate?: Date
    venueId?: string
    categoryId?: string
    capacity?: number
    price?: string
    imageUrl?: string | null
}

export class UpdateEventUseCase {
    constructor(
        private readonly eventRepository: IEventRepository,
        private readonly categoryRepository: ICategoryRepository,
        private readonly venueRepository: IVenueRepository,
        private readonly dateGenerator: IDateGenerator
    ) {}

    async getAuthorizedEvent(id: string, actor: EventActor): Promise<Event> {
        return getAuthorizedEvent(this.eventRepository, id, actor)
    }

    async execute(id: string, actor: EventActor, changes: UpdateEventChanges): Promise<Event> {
        const event = await this.getAuthorizedEvent(id, actor)
        const now = this.dateGenerator.now()
        if (event.props.startDate.getTime() <= now.getTime()) {
            throw new EventAlreadyStartedError()
        }
        if ([changes.title, changes.description, changes.startDate, changes.venueId, changes.categoryId,
            changes.capacity, changes.price, changes.imageUrl].every(value => value === undefined)) {
            throw new ValidationError("At least one event field is required")
        }

        const updated = new Event({
            ...event.props,
            title: changes.title === undefined ? event.props.title : changes.title,
            description: changes.description === undefined ? event.props.description : changes.description,
            startDate: changes.startDate === undefined ? event.props.startDate : changes.startDate,
            venueId: changes.venueId === undefined ? event.props.venueId : changes.venueId,
            categoryId: changes.categoryId === undefined ? event.props.categoryId : changes.categoryId,
            capacity: changes.capacity === undefined ? event.props.capacity : changes.capacity,
            price: changes.price === undefined ? event.props.price : priceInCents(changes.price),
            imageUrl: changes.imageUrl === undefined ? event.props.imageUrl : changes.imageUrl,
            updatedAt: now,
        })
        updated.validateOrThrow(now)
        await validateEventReferences(updated, this.categoryRepository, this.venueRepository)

        const updateTime = this.dateGenerator.now()
        if (event.props.startDate.getTime() <= updateTime.getTime()) {
            throw new EventAlreadyStartedError()
        }
        updated.validateOrThrow(updateTime)
        updated.props.updatedAt = updateTime
        const saved = await this.eventRepository.update(updated)
        if (!saved) {
            throw new EventNotFoundError()
        }
        return saved
    }
}
