import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import items from '../data/items.json'
import { getItems } from '../src/api/client'

const walk = { ...items[0], remaining: 2 }
const transport = vi.fn<typeof fetch>()

describe('U4. Загрузка каталога', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', transport)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    transport.mockReset()
  })

  it('запрашивает каталог и сохраняет полученный остаток мест', async () => {
    transport.mockResolvedValueOnce(Response.json([walk]))
    await expect(getItems()).resolves.toEqual([walk])
    expect(transport).toHaveBeenCalledWith('/api/items', {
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
