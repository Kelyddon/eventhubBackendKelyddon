import { User } from "../../domain/entities/user"
import { IIdGenerator } from "../../domain/interfaces/id-generator.interface"
import { IPasswordHasher } from "../../domain/interfaces/password-hasher.interface"
import { IUserRepository } from "../../domain/interfaces/user-repository.interface"
import { validateUserIdentity, validateUserPassword } from "../validation/user-details.validation"

export interface BootstrapAdminPayload {
    name: string
    email: string
    password: string
}

export class BootstrapAdminUseCase {
    constructor(
        private readonly userRepository: IUserRepository,
        private readonly idGenerator: IIdGenerator,
        private readonly passwordHasher: IPasswordHasher
    ) {}

    async execute(payload: BootstrapAdminPayload): Promise<void> {
        const { name, email } = validateUserIdentity(payload.name, payload.email)
        validateUserPassword(payload.password)
        const passwordHash = await this.passwordHasher.hash(payload.password)

        await this.userRepository.saveFirstAdministrator(new User({
            id: this.idGenerator.generate(),
            name,
            email,
            passwordHash,
            role: "administrator",
        }))
    }
}
