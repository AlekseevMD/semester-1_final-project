import { isId, isRecord } from '../domain/catalog'
import { storageEntry } from './entry'

// Черновик может быть незавершённым. Количество остаётся строкой до отправки.
export interface BookingDraft {
  itemId: string
  name: string
  email: string
  quantity: string
  comment: string
}

export function isDraft(value: unknown): value is BookingDraft {
  return (
    isRecord(value) &&
    Object.keys(value).length === 5 &&
    isId(value.itemId) &&
    typeof value.name === 'string' &&
    value.name.length <= 60 &&
    typeof value.email === 'string' &&
    value.email.length <= 120 &&
    typeof value.quantity === 'string' &&
    typeof value.comment === 'string' &&
    value.comment.length <= 200
  )
}

export const draftStorage = storageEntry(() => window.localStorage, 'walks.draft:defense', isDraft)
