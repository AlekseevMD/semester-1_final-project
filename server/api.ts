import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { calculateRemaining } from '../src/domain/availability.ts'
import type { Booking, Item, ItemWithRemaining } from '../src/models/types.ts'
import { StorageError, type createStorage } from './storage.ts'

type Storage = ReturnType<typeof createStorage>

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

function handleRequest(request: IncomingMessage, response: ServerResponse, storage: Storage): void {
  const path = request.url?.split('?', 1)[0] ?? ''
  const itemRoute = /^\/api\/items\/([^/]+)$/.exec(path)

  if (path !== '/api/items' && path !== '/api/bookings' && !itemRoute) {
    return sendError(response, 404, 'NOT_FOUND', 'Маршрут API не найден.')
  }
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return sendError(response, 405, 'METHOD_NOT_ALLOWED', 'Для этого пути доступен только GET.')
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

export function createApiServer(storage: Storage) {
  return createServer((request, response) => {
    try {
      handleRequest(request, response, storage)
    } catch (error) {
      if (error instanceof StorageError) {
        return sendError(response, 500, error.code, error.message)
      }
      if (error instanceof URIError) {
        return sendError(response, 404, 'NOT_FOUND', 'Некорректный идентификатор прогулки.')
      }
      console.error(error)
      sendError(response, 500, 'INTERNAL_ERROR', 'Не удалось обработать запрос.')
    }
  })
}
