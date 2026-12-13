import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import items from '../data/items.json'
import {
  cancelBooking,
  createBooking,
  getBookings,
  getItems,
  matchesRequest,
} from '../src/api/client'

const walk = { ...items[0], remaining: 2 }
const transport = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.stubGlobal('fetch', transport)
})

afterEach(() => {
  vi.unstubAllGlobals()
  transport.mockReset()
})

describe('U4. Загрузка каталога', () => {
  it('запрашивает каталог и сохраняет полученный остаток мест', async () => {
    transport.mockResolvedValueOnce(Response.json([walk]))
    await expect(getItems()).resolves.toEqual([walk])
    expect(transport).toHaveBeenCalledWith('/api/items', {
      signal: expect.any(AbortSignal),
      headers: { Accept: 'application/json' },
    })
  })

  it('принимает пустой каталог', async () => {
    transport.mockResolvedValueOnce(Response.json([]))
    await expect(getItems()).resolves.toEqual([])
  })

  it('передаёт статус, код и сообщение HTTP-ошибки', async () => {
    const error = { code: 'STORAGE_ERROR', message: 'Ошибка чтения данных.' }
    transport.mockResolvedValueOnce(Response.json({ error }, { status: 500 }))
    await expect(getItems()).rejects.toMatchObject({ ...error, status: 500 })
  })

  it('распознаёт HTTP-ошибку даже без JSON', async () => {
    transport.mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
    await expect(getItems()).rejects.toMatchObject({ code: 'HTTP_ERROR', status: 502 })
  })

  it('отличает сетевой отказ и позволяет повторить запрос вручную', async () => {
    transport
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json([walk]))
    await expect(getItems()).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: undefined })
    expect(transport).toHaveBeenCalledTimes(1)
    await expect(getItems()).resolves.toEqual([walk])
    expect(transport).toHaveBeenCalledTimes(2)
  })

  it('отклоняет повреждённый JSON', async () => {
    transport.mockResolvedValueOnce(new Response('['))
    await expect(getItems()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it.each([
    { data: null },
    { data: [items[0]] },
    { data: [walk, walk] },
    { data: [{ ...walk, remaining: '2' }] },
    { data: [{ ...walk, remaining: -1 }] },
    { data: [{ ...walk, remaining: walk.capacity + 1 }] },
    { data: [{ ...walk, category: 'other' }] },
  ])('отклоняет нарушение контракта, случай %#', async ({ data }) => {
    transport.mockResolvedValueOnce(Response.json(data))
    await expect(getItems()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})

describe('Создание заявки', () => {
  const request = {
    itemId: 'item-a',
    name: 'Иван',
    email: 'ivan@example.org',
    quantity: 2,
    comment: '<b>пример</b>',
  }
  const booking = {
    ...request,
    status: 'active',
    id: 'booking-1',
    createdAt: '2026-12-13T12:00:00.000Z',
  }

  it('отправляет JSON и возвращает подтверждённую заявку', async () => {
    transport.mockResolvedValueOnce(Response.json(booking, { status: 201 }))
    await expect(createBooking(request)).resolves.toEqual(booking)
    expect(transport).toHaveBeenCalledWith(
      '/api/bookings',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(request),
      }),
    )
  })

  it.each([
    { status: 200, body: booking },
    { status: 201, body: {} },
    { status: 201, body: { ...booking, status: 'cancelled' } },
    { status: 201, body: { ...booking, itemId: 'item-b' } },
    { status: 201, body: { ...booking, quantity: 3 } },
  ])('не подтверждает некорректный ответ, случай %#', async ({ status, body }) => {
    transport.mockResolvedValueOnce(Response.json(body, { status }))
    await expect(createBooking(request)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('передаёт отказ при нехватке мест', async () => {
    const error = { code: 'CAPACITY_EXCEEDED', message: 'Недостаточно мест.' }
    transport.mockResolvedValueOnce(Response.json({ error }, { status: 409 }))
    await expect(createBooking(request)).rejects.toMatchObject({ ...error, status: 409 })
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('не повторяет POST после потери связи', async () => {
    transport.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(createBooking(request)).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('проверяет активные заявки после потери ответа только через GET', async () => {
    transport.mockResolvedValueOnce(
      Response.json([{ ...booking, id: 'old', status: 'cancelled' }, booking]),
    )
    const results = await getBookings()
    expect(results.filter((entry) => matchesRequest(entry, request))).toEqual([booking])
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0][0]).toBe('/api/bookings')
    expect(transport.mock.calls[0][1]?.method ?? 'GET').toBe('GET')
  })

  it('отклоняет список с некорректной заявкой', async () => {
    transport.mockResolvedValueOnce(Response.json([booking, { ...booking, quantity: '2' }]))
    await expect(getBookings()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})

describe('Список и отмена заявок', () => {
  const cancelled = {
    id: 'a/b',
    itemId: 'item-a',
    name: 'Иван',
    email: 'ivan@example.org',
    quantity: 4,
    status: 'cancelled',
    comment: '<b>пример</b>',
    createdAt: '2026-12-13T12:00:00.000Z',
  }

  it('отправляет только новый статус и кодирует id заявки', async () => {
    transport.mockResolvedValueOnce(Response.json(cancelled))
    await expect(cancelBooking(cancelled.id)).resolves.toEqual(cancelled)
    expect(transport).toHaveBeenCalledWith(
      '/api/bookings/a%2Fb',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status: 'cancelled' }),
      }),
    )
  })

  it.each([{ status: 'active' }, { id: 'another' }, { quantity: 0 }])(
    'проверяет ответ на отмену, случай %#',
    async (changes) => {
      transport.mockResolvedValueOnce(Response.json({ ...cancelled, ...changes }))
      await expect(cancelBooking(cancelled.id)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    },
  )

  it('передаёт HTTP-ошибку при отсутствии записи', async () => {
    const error = { code: 'NOT_FOUND', message: 'Заявка не найдена.' }
    transport.mockResolvedValueOnce(Response.json({ error }, { status: 404 }))
    await expect(cancelBooking(cancelled.id)).rejects.toMatchObject({ ...error, status: 404 })
  })

  it('не повторяет PATCH автоматически при потере соединения', async () => {
    transport.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(cancelBooking(cancelled.id)).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(transport).toHaveBeenCalledTimes(1)
  })

  it('отклоняет повторяющиеся идентификаторы', async () => {
    transport.mockResolvedValueOnce(Response.json([cancelled, cancelled]))
    await expect(getBookings()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
