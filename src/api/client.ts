import { isCatalog, isRecord } from '../domain/catalog'
import type { ItemWithRemaining } from '../models/types'

export class ApiError extends Error {
  readonly status?: number
  readonly code: string

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.code = code
    this.status = status
  }
}

async function requestJson(path: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, { headers: { Accept: 'application/json' } })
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
