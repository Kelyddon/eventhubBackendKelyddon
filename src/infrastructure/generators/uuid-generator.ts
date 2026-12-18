import { randomUUID } from "crypto"
import { IIdGenerator } from "../../domain/interfaces/id-generator.interface"

export class UuidGenerator implements IIdGenerator {
    generate(): string {
        return randomUUID()
    }
}
