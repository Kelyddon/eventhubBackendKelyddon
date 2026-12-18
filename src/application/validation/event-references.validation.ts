import { Event } from "../../domain/entities/event"
import { ValidationError } from "../../domain/errors/validation.error"
import { ICategoryRepository } from "../../domain/interfaces/category-repository.interface"
import { IVenueRepository } from "../../domain/interfaces/venue-repository.interface"

export async function validateEventReferences(
    event: Event,
    categoryRepository: ICategoryRepository,
    venueRepository: IVenueRepository
): Promise<void> {
    if (!await categoryRepository.exists(event.props.categoryId)) {
        throw new ValidationError("Category does not exist")
    }
    if (!await venueRepository.exists(event.props.venueId)) {
        throw new ValidationError("Venue does not exist")
    }
}
