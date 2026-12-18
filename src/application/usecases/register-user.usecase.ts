import { User } from "../../domain/entities/user"
import { EmailAlreadyExistsError } from "../../domain/errors/email-already-exists.error"
import { ValidationError } from "../../domain/errors/validation.error"
import { IIdGenerator } from "../../domain/interfaces/id-generator.interface"
import { IPasswordHasher } from "../../domain/interfaces/password-hasher.interface"
import { IUserRepository } from "../../domain/interfaces/user-repository.interface"
import { validateUserIdentity, validateUserPassword } from "../validation/user-details.validation"

export interface RegisterUserPayload {
    name: string
    email: string
    password: string
    role: string
}

export class RegisterUserUseCase {
    constructor(
        private readonly userRepository: IUserRepository,
        private readonly idGenerator: IIdGenerator,
        private readonly passwordHasher: IPasswordHasher
    ) {}

    async execute(payload: RegisterUserPayload): Promise<string> {
        const { name, email } = validateUserIdentity(payload.name, payload.email)
        if (payload.role !== "participant" && payload.role !== "organizer") {
            throw new ValidationError("Role must be participant or organizer")
        }
        validateUserPassword(payload.password)

        if (await this.userRepository.findByEmail(email)) {
            throw new EmailAlreadyExistsError()
        }

        const passwordHash = await this.passwordHasher.hash(payload.password)
        const user = new User({
            id: this.idGenerator.generate(),
            name,
            email,
            passwordHash,
            role: payload.role,
        })

        await this.userRepository.save(user)
        return user.props.id
    }
}
