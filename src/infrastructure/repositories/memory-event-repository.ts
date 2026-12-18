import { Event } from "../../domain/entities/event"
import { IEventRepository } from "../../domain/interfaces/event-repository.interface"

function copyEvent(event: Event): Event {
    return new Event({
        ...event.props,
        startDate: new Date(event.props.startDate.getTime()),
        createdAt: new Date(event.props.createdAt.getTime()),
        updatedAt: new Date(event.props.updatedAt.getTime()),
    })
}

export class MemoryEventRepository implements IEventRepository {
    private readonly events: Event[] = []

    async save(event: Event): Promise<Event> {
        if (this.events.some(existing => existing.props.id === event.props.id)) {
            throw new Error("Event ID already exists")
        }

        const savedEvent = copyEvent(event)
        this.events.push(savedEvent)
        return copyEvent(savedEvent)
    }

    async findById(id: string): Promise<Event | null> {
        const event = this.events.find(existing => existing.props.id === id)
        return event ? copyEvent(event) : null
    }

    async findAll(): Promise<Event[]> {
        return this.events.map(copyEvent)
    }

    async update(event: Event): Promise<Event | null> {
        const index = this.events.findIndex(existing => existing.props.id === event.props.id)
        if (index === -1) {
            return null
        }

        const updatedEvent = copyEvent(event)
        this.events[index] = updatedEvent
        return copyEvent(updatedEvent)
    }

    async deleteById(id: string): Promise<boolean> {
        const index = this.events.findIndex(existing => existing.props.id === id)
        if (index === -1) {
            return false
        }

        this.events.splice(index, 1)
        return true
    }
}
