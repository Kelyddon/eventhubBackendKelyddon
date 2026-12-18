import { Venue } from "../../domain/entities/venue"
import { IVenueRepository } from "../../domain/interfaces/venue-repository.interface"

export class MemoryVenueRepository implements IVenueRepository {
    constructor(private readonly venues: Venue[] = []) {}

    async exists(venueId: string): Promise<boolean> {
        return this.venues.some(venue => venue.props.id === venueId)
    }
}
