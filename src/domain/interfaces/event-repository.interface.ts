import { Event } from "../entities/event"

export interface IEventRepository {
    save(event: Event): Promise<Event>
    findById(id: string): Promise<Event | null>
    findAll(): Promise<Event[]>
    update(event: Event): Promise<Event | null>
    deleteById(id: string): Promise<boolean>
}
