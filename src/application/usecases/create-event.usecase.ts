import { Event } from "../../domain/entities/event"
import { UserProps } from "../../domain/entities/user"
import { AuthenticationRequiredError } from "../../domain/errors/authentication-required.error"
import { ForbiddenError } from "../../domain/errors/forbidden.error"
import { ICategoryRepository } from "../../domain/interfaces/category-repository.interface"
import { IDateGenerator } from "../../domain/interfaces/date-generator.interface"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"
import { IIdGenerator } from "../../domain/interfaces/id-generator.interface"
import { IVenueRepository } from "../../domain/interfaces/venue-repository.interface"
import { priceInCents } from "../validation/event-price.validation"
import { validateEventReferences } from "../validation/event-references.validation"

export interface CreateEventPayload {
    title: string
    description: string
    startDate: Date
    venueId: string
    capacity: number
    price?: string
    categoryId: string
    imageUrl?: string
    organizer: Pick<UserProps, "id" | "role"> | null
}

export class CreateEventUseCase {
    constructor(
        private readonly eventRepository: IEventRepository,
        private readonly categoryRepository: ICategoryRepository,
        private readonly venueRepository: IVenueRepository,
        private readonly idGenerator: IIdGenerator,
        private readonly dateGenerator: IDateGenerator
    ) {}

    async execute(payload: CreateEventPayload) {
        if (!payload.organizer) {
            throw new AuthenticationRequiredError()
        }
        if (payload.organizer.role !== "organizer") {
            throw new ForbiddenError()
        }

        const now = this.dateGenerator.now()

        const event = new Event({
            id: this.idGenerator.generate(),
            title: payload.title,
            description: payload.description,
            startDate: payload.startDate,
            venueId: payload.venueId,
            capacity: payload.capacity,
            price: priceInCents(payload.price === undefined ? "0" : payload.price),
            organizerId: payload.organizer.id,
            categoryId: payload.categoryId,
            imageUrl: payload.imageUrl ?? null,
            createdAt: now,
            updatedAt: now,
        })

        event.validateOrThrow(now)

        await validateEventReferences(event, this.categoryRepository, this.venueRepository)

        return this.eventRepository.save(event)
    }
}
