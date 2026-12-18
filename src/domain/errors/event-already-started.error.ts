export class EventAlreadyStartedError extends Error {
    constructor() {
        super("Event has already started")
        this.name = "EventAlreadyStartedError"
    }
}
