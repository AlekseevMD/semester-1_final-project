import type { Category, ItemWithRemaining } from '../models/types'

export class CatalogController {
  private walks: readonly ItemWithRemaining[] = []
  private selectedId?: string
  category: Category | 'all' = 'all'
  query = ''

  replace(walks: readonly ItemWithRemaining[]): void {
    this.walks = walks
    if (!this.selected) this.clearSelection()
  }

  get results(): ItemWithRemaining[] {
    const query = this.query.trim().toLowerCase()
    return this.walks.filter(
      (walk) =>
        (this.category === 'all' || walk.category === this.category) &&
        (walk.title.toLowerCase().includes(query) ||
          walk.description.toLowerCase().includes(query)),
    )
  }

  resetFilters(): void {
    this.query = ''
    this.category = 'all'
  }

  get selected(): ItemWithRemaining | undefined {
    return this.walks.find((walk) => walk.id === this.selectedId)
  }

  select(id: string): boolean {
    if (!this.walks.some((walk) => walk.id === id)) return false
    this.selectedId = id
    return true
  }

  clearSelection(): void {
    this.selectedId = undefined
  }
}
