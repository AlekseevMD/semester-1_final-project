import type { CancelBookingRequest, CreateBookingRequest } from '../models/types'

const maxQuantity = 5
const bookingFields = ['itemId', 'name', 'email', 'quantity', 'comment']

type BookingValidation =
  | { ok: true; value: Required<CreateBookingRequest> }
  | { ok: false; field: keyof CreateBookingRequest | null; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isValidQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= maxQuantity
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

export function validateBookingRequest(input: unknown): BookingValidation {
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
  if (!isValidQuantity(quantity)) {
    return {
      ok: false,
      field: 'quantity',
      message: `Укажите целое число мест от 1 до ${maxQuantity}.`,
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
