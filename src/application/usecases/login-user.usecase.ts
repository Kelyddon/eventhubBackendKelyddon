import { UserRole } from "../../domain/entities/user"
import { InvalidCredentialsError } from "../../domain/errors/invalid-credentials.error"
import { IPasswordHasher } from "../../domain/interfaces/password-hasher.interface"
import { ITokenService } from "../../domain/interfaces/token-service.interface"
import { IUserRepository } from "../../domain/interfaces/user-repository.interface"

export interface LoginUserPayload {
    email: string
    password: string
}

export interface LoginUserResult {
    token: string
    user: {
        id: string
        name: string
        email: string
        role: UserRole
    }
}

export class LoginUserUseCase {
    constructor(
        private readonly userRepository: IUserRepository,
        private readonly passwordHasher: IPasswordHasher,
        private readonly tokenService: ITokenService
    ) {}

    async execute(payload: LoginUserPayload): Promise<LoginUserResult> {
        const user = await this.userRepository.findByEmail(payload.email)
        if (!user) {
            await this.passwordHasher.hash(payload.password)
            throw new InvalidCredentialsError()
        }

        if (!await this.passwordHasher.compare(payload.password, user.props.passwordHash)) {
            throw new InvalidCredentialsError()
        }

        return {
            token: this.tokenService.generate(user.props.id),
            user: {
                id: user.props.id,
                name: user.props.name,
                email: user.props.email,
                role: user.props.role,
            },
        }
    }
}
