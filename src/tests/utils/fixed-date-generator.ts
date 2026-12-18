import { IDateGenerator } from "../../domain/interfaces/date-generator.interface"

// En test, "maintenant" est une date FIXE : le test donne le même résultat
// aujourd'hui, demain et dans un an.
export class FixedDateGenerator implements IDateGenerator {
    constructor(private readonly date: Date) {}

    now(): Date {
        return this.date
    }
}
