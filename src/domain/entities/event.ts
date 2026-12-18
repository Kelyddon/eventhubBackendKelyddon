import { ValidationError } from "../errors/validation.error"

export interface EventProps {
    id: string
    title: string
    description: string
    startDate: Date
    venueId: string
    capacity: number
    price: number // Integer cents
    organizerId: string
    categoryId: string
    imageUrl: string | null
    createdAt: Date
    updatedAt: Date
}

export class Event {
    constructor(public props: EventProps) {}

    hasEmptyTitle() {
        return !this.props.title || this.props.title.trim() === ""
    }

    hasEmptyDescription() {
        return !this.props.description || this.props.description.trim() === ""
    }

    isInThePast(now: Date) {
        const startTime = this.props.startDate.getTime()
        return !Number.isFinite(startTime) || startTime <= now.getTime()
    }

    hasNoVenue() {
        return !this.props.venueId || this.props.venueId.trim() === ""
    }

    hasNoCategory() {
        return !this.props.categoryId || this.props.categoryId.trim() === ""
    }

    hasInvalidCapacity() {
        return !Number.isSafeInteger(this.props.capacity) || this.props.capacity < 1
    }

    hasInvalidPrice() {
        return !Number.isSafeInteger(this.props.price) || this.props.price < 0
    }

    hasInvalidImageUrl() {
        return this.props.imageUrl !== null && !URL.canParse(this.props.imageUrl)
    }

    validateOrThrow(now: Date) {
        if (this.hasEmptyTitle()) {
            throw new ValidationError("Title is required")
        }
        if (this.hasEmptyDescription()) {
            throw new ValidationError("Description is required")
        }
        if (this.isInThePast(now)) {
            throw new ValidationError("Start date must be in the future")
        }
        if (this.hasNoVenue()) {
            throw new ValidationError("Venue is required")
        }
        if (this.hasNoCategory()) {
            throw new ValidationError("Category is required")
        }
        if (this.hasInvalidCapacity()) {
            throw new ValidationError("Capacity must be at least 1")
        }
        if (this.hasInvalidPrice()) {
            throw new ValidationError("Price must be a positive number")
        }
        if (this.hasInvalidImageUrl()) {
            throw new ValidationError("Image URL must be valid")
        }
    }
}
