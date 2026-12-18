export class AuthenticationRequiredError extends Error {
    constructor() {
        super("Organizer must be authenticated")
        this.name = "AuthenticationRequiredError"
    }
}
