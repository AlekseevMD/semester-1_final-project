import type { Category, Item, ItemWithRemaining } from '../models/types'

export const categories: readonly Category[] = ['courtyards', 'embankments', 'industrial']

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function isItem(value: unknown): value is Item {
  if (!isRecord(value) || Object.keys(value).length !== 6) return false
  const { id, title, category, description, feature, capacity } = value
  return (
    isId(id) &&
    typeof title === 'string' &&
    title.trim().length >= 3 &&
    title.trim().length <= 80 &&
    categories.some((key) => key === category) &&
    typeof description === 'string' &&
    description.length >= 40 &&
    description.length <= 400 &&
    typeof feature === 'string' &&
    feature.trim().length > 0 &&
    feature.length <= 80 &&
    typeof capacity === 'number' &&
    Number.isInteger(capacity) &&
    capacity >= 3 &&
    capacity <= 20
  )
}

function isCatalogItem(value: unknown): value is ItemWithRemaining {
  if (!isRecord(value)) return false
  const { remaining, ...item } = value
  return (
    isItem(item) &&
    typeof remaining === 'number' &&
    Number.isInteger(remaining) &&
    remaining >= 0 &&
    remaining <= item.capacity
  )
}

export function isCatalog(value: unknown): value is ItemWithRemaining[] {
  if (!Array.isArray(value) || !value.every(isCatalogItem)) return false
  return new Set(value.map((item) => item.id)).size === value.length
}
