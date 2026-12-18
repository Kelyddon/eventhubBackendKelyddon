import { User } from "../entities/user"

export interface IUserRepository {
    save(user: User): Promise<User>
    saveFirstAdministrator(user: User): Promise<User>
    findById(id: string): Promise<User | null>
    findByEmail(email: string): Promise<User | null>
}
