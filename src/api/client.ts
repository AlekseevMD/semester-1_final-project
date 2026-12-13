import { isCatalog, isRecord } from '../domain/catalog'
import { isBooking } from '../domain/validation'
import type { Booking, CreateBookingRequest, ItemWithRemaining } from '../models/types'

export class ApiError extends Error {
  readonly status?: number
  readonly code: string

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

async function requestJson(
  path: string,
  init: RequestInit = {},
  expectedStatus = 200,
): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      signal: AbortSignal.timeout(15000),
      ...init,
      headers: { Accept: 'application/json', ...init.headers },
    })
  } catch {
    throw new ApiError('NETWORK_ERROR', 'Нет связи с сервером. Проверьте подключение.')
  }

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const error = isRecord(body) ? body.error : null
    if (isRecord(error) && typeof error.code === 'string' && typeof error.message === 'string') {
      throw new ApiError(error.code, error.message, response.status)
    }
    throw new ApiError('HTTP_ERROR', 'Сервер не смог выполнить запрос.', response.status)
  }

  if (response.status !== expectedStatus) {
    throw new ApiError('INVALID_RESPONSE', 'Неожиданный статус ответа сервера.')
  }
  try {
    return await response.json()
  } catch {
    throw new ApiError('INVALID_RESPONSE', 'Не удалось прочитать ответ сервера.')
  }
}

export async function getItems(): Promise<ItemWithRemaining[]> {
  const data = await requestJson('/api/items')
  if (!isCatalog(data)) {
    throw new ApiError('INVALID_RESPONSE', 'Сервер вернул некорректный каталог.')
  }
  return data
}

export async function getBookings(): Promise<Booking[]> {
  const data = await requestJson('/api/bookings')
  if (!Array.isArray(data) || !data.every(isBooking)) {
    throw new ApiError('INVALID_RESPONSE', 'Сервер вернул некорректный список заявок.')
  }
  return data
}

export function matchesRequest(data: Booking, request: CreateBookingRequest): boolean {
  return (
    data.status === 'active' &&
    data.itemId === request.itemId &&
    data.quantity === request.quantity &&
    data.name === request.name.trim() &&
    data.email === request.email.trim() &&
    data.comment === (request.comment ?? '')
  )
}

export async function createBooking(request: CreateBookingRequest): Promise<Booking> {
  const data = await requestJson(
    '/api/bookings',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
    201,
  )
  if (!isBooking(data) || !matchesRequest(data, request)) {
    throw new ApiError('INVALID_RESPONSE', 'Сервер не подтвердил данные заявки.')
  }
  return data
}
