import { ListEventsUseCase } from "../application/usecases/list-events.usecase"
import { Event } from "../domain/entities/event"
import { ValidationError } from "../domain/errors/validation.error"
import { MemoryEventRepository } from "../infrastructure/repositories/memory-event-repository"

describe("List events", () => {
    let repository: MemoryEventRepository
    let usecase: ListEventsUseCase

    beforeEach(async () => {
        repository = new MemoryEventRepository()
        usecase = new ListEventsUseCase(repository)
        const now = new Date("2026-12-18T09:00:00.000Z")
        const entries = [
            ["after", "2027-01-16T00:00:00.000Z", "tech", "venue-1"],
            ["other", "2027-01-15T23:59:59.999Z", "music", "venue-1"],
            ["b", "2027-01-15T00:00:00.000Z", "tech", "venue-1"],
            ["before", "2027-01-14T23:59:59.999Z", "tech", "venue-1"],
            ["venue", "2027-01-15T14:00:00.000Z", "tech", "venue-2"],
            ["a", "2027-01-15T00:00:00.000Z", "tech", "venue-1"],
        ]
        for (const [id, startDate, categoryId, venueId] of entries) {
            await repository.save(new Event({
                id,
                title: id,
                description: "Description",
                startDate: new Date(startDate),
                venueId,
                categoryId,
                capacity: 10,
                price: 1250,
                organizerId: "organizer",
                imageUrl: null,
                createdAt: now,
                updatedAt: now,
            }))
        }
    })

    it("sorts by date then ID and returns the requested page with totals", async () => {
        const first = await usecase.execute({ page: 1, limit: 2 })
        const second = await usecase.execute({ page: 2, limit: 2 })
        const last = await usecase.execute({ page: 3, limit: 2 })
        expect(first.events.map(event => event.props.id)).toEqual(["before", "a"])
        expect(second.events.map(event => event.props.id)).toEqual(["b", "venue"])
        expect(last.events.map(event => event.props.id)).toEqual(["other", "after"])
        expect(second).toMatchObject({ page: 2, limit: 2, total: 6, totalPages: 3 })

        const beyond = await usecase.execute({ page: Number.MAX_SAFE_INTEGER, limit: 100 })
        expect(beyond).toEqual({ events: [], page: Number.MAX_SAFE_INTEGER, limit: 100, total: 6, totalPages: 1 })
        expect((await repository.findAll()).map(event => event.props.id))
            .toEqual(["after", "other", "b", "before", "venue", "a"])
    })

    it("combines category, venue and UTC day filters, including only that day", async () => {
        const result = await usecase.execute({
            page: 1,
            limit: 10,
            categoryId: "tech",
            venueId: "venue-1",
            date: new Date("2027-01-15T00:00:00.000Z"),
        })

        expect(result.events.map(event => event.props.id)).toEqual(["a", "b"])
        expect(result).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 })
        const wholeDay = await usecase.execute({ page: 1, limit: 10, date: new Date("2027-01-15T00:00:00.000Z") })
        expect(wholeDay.events.map(event => event.props.id)).toEqual(["a", "b", "venue", "other"])
    })

    it("returns empty metadata for filters with no match", async () => {
        const result = await usecase.execute({ page: 1, limit: 10, categoryId: "unknown" })
        expect(result).toEqual({ events: [], page: 1, limit: 10, total: 0, totalPages: 0 })
    })

    it.each([
        { page: 0, limit: 10 },
        { page: 1.5, limit: 10 },
        { page: 1, limit: 0 },
        { page: 1, limit: 101 },
        { page: 1, limit: 10, date: new Date("invalid") },
        { page: 1, limit: 10, date: new Date("2027-01-15T12:00:00.000Z") },
    ])("rejects invalid pagination or UTC days before accessing storage", async (input) => {
        const findAll = jest.spyOn(repository, "findAll")
        await expect(usecase.execute(input)).rejects.toThrow(ValidationError)
        expect(findAll).not.toHaveBeenCalled()
    })
})
