export interface CategoryProps {
    id: string
    name: string
}

export class Category {
    constructor(public props: CategoryProps) {}
}
