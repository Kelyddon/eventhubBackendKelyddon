export interface IVenueRepository {
    exists(venueId: string): Promise<boolean>
}
