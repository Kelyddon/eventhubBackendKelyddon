import { IIdGenerator } from "../../domain/interfaces/id-generator.interface"

export class StaticIdGenerator implements IIdGenerator {
    generate(): string {
        return "event-1"
    }
}
