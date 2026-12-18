import { Event } from "../../domain/entities/event"
import { EventNotFoundError } from "../../domain/errors/event-not-found.error"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"

export class GetEventUseCase {
    constructor(private readonly eventRepository: IEventRepository) {}

    async execute(id: string): Promise<Event> {
        const event = await this.eventRepository.findById(id)
        if (!event) {
            throw new EventNotFoundError()
        }
        return event
    }
}
