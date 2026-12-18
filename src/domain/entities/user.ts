export type UserRole = "participant" | "organizer" | "administrator"

export interface UserProps {
    id: string
    name: string
    email: string
    passwordHash: string
    role: UserRole
}

export class User {
    constructor(public props: UserProps) {}
}
