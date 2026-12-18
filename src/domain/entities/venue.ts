export interface VenueProps {
    id: string
    name: string
    city: string
}

export class Venue {
    constructor(public props: VenueProps) {}
}
