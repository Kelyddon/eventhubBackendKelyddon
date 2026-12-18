import { EventNotFoundError } from "../../domain/errors/event-not-found.error"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"
import { EventActor, getAuthorizedEvent } from "../validation/event-access.validation"

export class DeleteEventUseCase {
    constructor(private readonly eventRepository: IEventRepository) {}

    async execute(id: string, actor: EventActor): Promise<void> {
        await getAuthorizedEvent(this.eventRepository, id, actor)
        const deleted = await this.eventRepository.deleteById(id)
        if (!deleted) {
            throw new EventNotFoundError()
        }
    }
}
