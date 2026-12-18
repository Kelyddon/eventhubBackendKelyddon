export class InvalidTokenError extends Error {
    constructor() {
        super("Invalid token payload")
        this.name = "InvalidTokenError"
    }
}
