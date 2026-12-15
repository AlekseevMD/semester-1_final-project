import type { Booking, CancelBookingRequest, CreateBookingRequest } from '../models/types'
import { isId, isRecord } from './catalog.ts'

const maxQuantity = 5
const bookingFields = ['itemId', 'name', 'email', 'quantity', 'comment']

type BookingValidation =
  | { ok: true; value: Required<CreateBookingRequest> }
  | { ok: false; field: keyof CreateBookingRequest | null; message: string }

export function isValidQuantity(value: unknown, limit = maxQuantity): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= limit
}

export function canBook(quantity: unknown, remaining: number): boolean {
  return isValidQuantity(quantity) && quantity <= remaining
}

// Только форма передаёт количество строкой. В JSON ожидается число.
export function validateBookingForm(form: FormData): BookingValidation {
  const fields = Object.fromEntries(form)
  const quantity = fields.quantity
  return validateBookingRequest({
    ...fields,
    quantity:
      typeof quantity === 'string' && /^\d+$/.test(quantity.trim()) ? Number(quantity) : null,
  })
}

export function validateBookingRequest(
  input: unknown,
  quantityLimit = maxQuantity,
): BookingValidation {
  if (!isRecord(input) || Object.keys(input).some((key) => !bookingFields.includes(key))) {
    return { ok: false, field: null, message: 'Проверьте состав полей заявки.' }
  }

  const { itemId, quantity, comment = '' } = input
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim() : ''

  if (typeof itemId !== 'string' || !itemId.trim()) {
    return { ok: false, field: 'itemId', message: 'Выберите прогулку.' }
  }
  if (name.length < 2 || name.length > 60) {
    return { ok: false, field: 'name', message: 'Введите имя длиной от 2 до 60 символов.' }
  }
  if (email.length > 120 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) {
    return {
      ok: false,
      field: 'email',
      message: 'Введите адрес почты длиной до 120 символов в формате name@example.com.',
    }
  }
  if (!isValidQuantity(quantity, quantityLimit)) {
    return {
      ok: false,
      field: 'quantity',
      message: `Укажите целое число мест от 1 до ${quantityLimit}.`,
    }
  }
  if (typeof comment !== 'string' || comment.length > 200) {
    return { ok: false, field: 'comment', message: 'Введите комментарий длиной до 200 символов.' }
  }

  return { ok: true, value: { itemId, name, email, quantity, comment } }
}

export function isCancelBookingRequest(input: unknown): input is CancelBookingRequest {
  return isRecord(input) && Object.keys(input).length === 1 && input.status === 'cancelled'
}

export function isBooking(value: unknown): value is Booking {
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
