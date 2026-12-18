export class AdministratorAlreadyExistsError extends Error {
    constructor() {
        super("An administrator already exists")
        this.name = "AdministratorAlreadyExistsError"
    }
}
