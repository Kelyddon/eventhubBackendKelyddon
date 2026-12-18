import { Category } from "../../domain/entities/category"
import { ICategoryRepository } from "../../domain/interfaces/category-repository.interface"

export class MemoryCategoryRepository implements ICategoryRepository {
    constructor(private readonly categories: Category[] = []) {}

    async exists(categoryId: string) {
        return this.categories.some(category => category.props.id === categoryId)
    }
}
