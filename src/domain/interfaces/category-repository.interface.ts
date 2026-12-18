export interface ICategoryRepository {
    exists(categoryId: string): Promise<boolean>
}
