import { categories, isRecord } from '../domain/catalog'
import type { Category } from '../models/types'
import { storageEntry } from './entry'

interface CatalogFilters {
  query: string
  category: Category | 'all'
}

function isFilters(value: unknown): value is CatalogFilters {
  return (
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    typeof value.query === 'string' &&
    (value.category === 'all' || categories.some((key) => key === value.category))
  )
}

export const filterStorage = storageEntry(() => window.sessionStorage, 'walks.filters', isFilters)
