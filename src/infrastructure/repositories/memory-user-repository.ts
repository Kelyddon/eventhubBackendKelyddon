import { User } from "../../domain/entities/user"
import { AdministratorAlreadyExistsError } from "../../domain/errors/administrator-already-exists.error"
import { EmailAlreadyExistsError } from "../../domain/errors/email-already-exists.error"
import { IUserRepository } from "../../domain/interfaces/user-repository.interface"

export class MemoryUserRepository implements IUserRepository {
    private readonly users: User[] = []

    async saveFirstAdministrator(user: User): Promise<User> {
        if (user.props.role !== "administrator") {
            throw new Error("First administrator must have the administrator role")
        }
        if (this.users.some(existing => existing.props.role === "administrator")) {
            throw new AdministratorAlreadyExistsError()
        }
        return this.save(user)
    }

    async save(user: User): Promise<User> {
        const email = user.props.email.trim().toLowerCase()

        if (this.users.some(existing => existing.props.id === user.props.id)) {
            throw new Error("User ID already exists")
        }
        if (this.users.some(existing => existing.props.email.trim().toLowerCase() === email)) {
            throw new EmailAlreadyExistsError()
        }

        const savedUser = new User({ ...user.props })
        this.users.push(savedUser)
        return new User({ ...savedUser.props })
    }

    async findById(id: string): Promise<User | null> {
        const user = this.users.find(existing => existing.props.id === id)
        return user ? new User({ ...user.props }) : null
    }

    async findByEmail(email: string): Promise<User | null> {
        const normalizedEmail = email.trim().toLowerCase()
        const user = this.users.find(existing => existing.props.email.trim().toLowerCase() === normalizedEmail)
        return user ? new User({ ...user.props }) : null
    }
}
