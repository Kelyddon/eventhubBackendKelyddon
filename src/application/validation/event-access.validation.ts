import { Event } from "../../domain/entities/event"
import { UserProps } from "../../domain/entities/user"
import { AuthenticationRequiredError } from "../../domain/errors/authentication-required.error"
import { EventNotFoundError } from "../../domain/errors/event-not-found.error"
import { ForbiddenError } from "../../domain/errors/forbidden.error"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"

export type EventActor = Pick<UserProps, "id" | "role"> | null

export async function getAuthorizedEvent(
    eventRepository: IEventRepository,
    id: string,
    actor: EventActor
): Promise<Event> {
    if (!actor) {
        throw new AuthenticationRequiredError()
    }
    if (actor.role !== "organizer" && actor.role !== "administrator") {
        throw new ForbiddenError()
    }

    const event = await eventRepository.findById(id)
    if (!event) {
        throw new EventNotFoundError()
    }
    if (actor.role === "organizer" && event.props.organizerId !== actor.id) {
        throw new ForbiddenError()
    }
    return event
}
