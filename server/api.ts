import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { buffer } from 'node:stream/consumers'
import { calculateRemaining, cancelBooking } from '../src/domain/availability.ts'
import {
  canBook,
  isCancelBookingRequest,
  validateBookingRequest,
} from '../src/domain/validation.ts'
import type { Booking, Item, ItemWithRemaining } from '../src/models/types.ts'
import { StorageError, type createStorage } from './storage.ts'
import { serveClient } from './static.ts'

type Storage = ReturnType<typeof createStorage>

const maxNewBookingQuantity = 3

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const json = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  response.end(json)
}

function sendError(response: ServerResponse, status: number, code: string, message: string): void {
  sendJson(response, status, { error: { code, message } })
}

function withRemaining(item: Item, bookings: readonly Booking[]): ItemWithRemaining {
  return { ...item, remaining: calculateRemaining(item, bookings) }
}

function createBooking(input: unknown, response: ServerResponse, storage: Storage): void {
  const result = validateBookingRequest(input, maxNewBookingQuantity)
  if (!result.ok) return sendError(response, 400, 'VALIDATION_ERROR', result.message)

  // Между проверкой остатка и записью нет ожидания других запросов.
  const { items, bookings } = storage.read()
  const item = items.find((entry) => entry.id === result.value.itemId)
  if (!item) return sendError(response, 404, 'NOT_FOUND', 'Прогулка не найдена.')

  const remaining = calculateRemaining(item, bookings)
  if (!canBook(result.value.quantity, remaining)) {
    return sendError(
      response,
      409,
      'CAPACITY_EXCEEDED',
      `Недостаточно мест. Свободно: ${remaining}.`,
    )
  }

  const booking: Booking = {
    ...result.value,
    id: randomUUID(),
    status: 'active',
    createdAt: new Date().toISOString(),
  }
  storage.saveBookings([booking, ...bookings])
  sendJson(response, 201, booking)
}

function handleCancellation(
  encodedId: string,
  input: unknown,
  response: ServerResponse,
  storage: Storage,
): void {
  if (!isCancelBookingRequest(input)) {
    return sendError(
      response,
      400,
      'VALIDATION_ERROR',
      'Для отмены передайте только статус cancelled.',
    )
  }

  const id = decodeURIComponent(encodedId)
  const { bookings } = storage.read()
  const booking = bookings.find((entry) => entry.id === id)
  if (!booking) return sendError(response, 404, 'NOT_FOUND', 'Заявка не найдена.')

  const cancelled = cancelBooking(booking)
  if (cancelled.status !== booking.status) {
    storage.saveBookings(bookings.map((entry) => (entry.id === id ? cancelled : entry)))
  }
  sendJson(response, 200, cancelled)
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  storage: Storage,
  distDirectory?: string,
): Promise<void> {
  const path = request.url?.split('?', 1)[0] ?? ''
  if (path === '/' || path === '/index.html' || path.startsWith('/assets/')) {
    return serveClient(path, request.method, response, distDirectory)
  }
  const itemRoute = /^\/api\/items\/([^/]+)$/.exec(path)
  const bookingRoute = /^\/api\/bookings\/([^/]+)$/.exec(path)

  let allowed: string[]
  if (bookingRoute) allowed = ['PATCH']
  else if (path === '/api/bookings') allowed = ['GET', 'POST']
  else if (path === '/api/items' || itemRoute) allowed = ['GET']
  else {
    return sendError(response, 404, 'NOT_FOUND', 'Маршрут API не найден.')
  }
  if (!allowed.includes(request.method ?? '')) {
    response.setHeader('Allow', allowed.join(', '))
    return sendError(response, 405, 'METHOD_NOT_ALLOWED', 'Метод не поддерживается для этого пути.')
  }

  if (request.method === 'POST' || request.method === 'PATCH') {
    const mediaType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase()
    if (mediaType !== 'application/json') {
      return sendError(
        response,
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Укажите Content-Type: application/json.',
      )
    }

    let input: unknown
    try {
      const body = await buffer(request)
      input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
    } catch {
      return sendError(response, 400, 'INVALID_JSON', 'Не удалось прочитать JSON в теле запроса.')
    }
    if (bookingRoute) return handleCancellation(bookingRoute[1], input, response, storage)
    return createBooking(input, response, storage)
  }

  const { items, bookings } = storage.read()
  if (path === '/api/bookings') {
    // При одинаковом времени создания сохраняется порядок записей в файле.
    const newestFirst = [...bookings].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    )
    return sendJson(response, 200, newestFirst)
  }

  if (itemRoute) {
    const id = decodeURIComponent(itemRoute[1])
    const item = items.find((entry) => entry.id === id)
    if (!item) return sendError(response, 404, 'NOT_FOUND', 'Прогулка не найдена.')
    return sendJson(response, 200, withRemaining(item, bookings))
  }

  sendJson(
    response,
    200,
    items.map((item) => withRemaining(item, bookings)),
  )
}

export function createApiServer(storage: Storage, distDirectory?: string) {
  return createServer(async (request, response) => {
    try {
      await handleRequest(request, response, storage, distDirectory)
    } catch (error) {
      if (error instanceof StorageError) {
        return sendError(response, 500, error.code, error.message)
      }
      if (error instanceof URIError) {
        return sendError(response, 404, 'NOT_FOUND', 'Некорректный идентификатор в адресе.')
      }
      console.error(error)
      sendError(response, 500, 'INTERNAL_ERROR', 'Не удалось обработать запрос.')
    }
  })
}
