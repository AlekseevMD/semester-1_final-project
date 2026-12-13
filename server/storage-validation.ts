import { calculateRemaining } from '../src/domain/availability.ts'
import { validateBookingRequest } from '../src/domain/validation.ts'
import type { Booking, Category, Item } from '../src/models/types.ts'

export interface StoredData {
  items: Item[]
  bookings: Booking[]
}

const categories: Category[] = ['courtyards', 'embankments', 'industrial']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isItem(value: unknown): value is Item {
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

function isBooking(value: unknown): value is Booking {
  if (!isRecord(value)) return false
  const { id, status, createdAt, ...fields } = value
  if (!isId(id) || (status !== 'active' && status !== 'cancelled')) return false
  if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) return false
  if (new Date(createdAt).toISOString() !== createdAt) return false

  const result = validateBookingRequest(fields)
  return (
    result.ok &&
    fields.name === result.value.name &&
    fields.email === result.value.email &&
    fields.comment === result.value.comment
  )
}

export function isStoredData(value: unknown): value is StoredData {
  if (!isRecord(value) || Object.keys(value).length !== 2) return false
  const { items, bookings } = value
  if (!Array.isArray(items) || !items.every(isItem)) return false
  if (!Array.isArray(bookings) || !bookings.every(isBooking)) return false

  const catalog = new Map(items.map((item) => [item.id, item]))
  if (catalog.size !== items.length || catalog.size < 12) return false
  if (catalog.get('item-a')?.capacity !== 5 || catalog.get('item-b')?.capacity !== 8) return false
  if (categories.some((key) => items.filter((item) => item.category === key).length < 3))
    return false

  const bookingIds = new Set(bookings.map((booking) => booking.id))
  if (bookingIds.size !== bookings.length) return false
  if (bookings.some((booking) => !catalog.has(booking.itemId))) return false
  return items.every((item) => calculateRemaining(item, bookings) >= 0)
}
