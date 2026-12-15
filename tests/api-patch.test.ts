import fs from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { expectError, setupApi } from './api-helpers'

const { storage, request, getJson, post } = setupApi()
const visitor = { name: 'Анна', email: 'anna@example.com', comment: 'У ворот школы' }
const cancellation = { status: 'cancelled' }

afterEach(() => vi.restoreAllMocks())

async function book(itemId: string, quantity: number) {
  const response = await post({ ...visitor, itemId, quantity })
  expect(response.status).toBe(201)
  const [created] = storage.read().bookings
  expect(await response.json()).toEqual(created)
  return created
}

function patch(id: string, input: unknown = cancellation) {
  return request(`/api/bookings/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(input),
  })
}

async function expectRemaining(a: number, b: number) {
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: a })
  expect(await getJson('/api/items/item-b')).toMatchObject({ remaining: b })
  expect(await getJson('/api/items')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'item-a', remaining: a }),
      expect.objectContaining({ id: 'item-b', remaining: b }),
    ]),
  )
}

test('S06. Повторная отмена сохраняет историю и освобождает места один раз', async () => {
  await expectRemaining(5, 8)
  const a1 = {
    ...visitor,
    id: 'existing-booking',
    itemId: 'item-a',
    quantity: 4,
    status: 'active' as const,
    createdAt: '2026-01-01T10:00:00.000Z',
  }
  storage.saveBookings([a1])
  await expectRemaining(1, 8)
  const a2 = await book('item-a', 1)
  await expectRemaining(0, 8)
  await expectError(
    await post({ ...visitor, itemId: 'item-a', quantity: 1 }),
    409,
    'CAPACITY_EXCEEDED',
  )
  await expectRemaining(0, 8)
  const b1 = await book('item-b', 3)
  await expectRemaining(0, 5)

  const cancelled = { ...a1, status: 'cancelled' }
  const first = await patch(a1.id)
  expect(first.status).toBe(200)
  expect(await first.json()).toEqual(cancelled)
  await expectRemaining(4, 5)

  const save = vi.spyOn(storage, 'saveBookings')
  const repeated = await patch(a1.id)
  expect(repeated.status).toBe(200)
  expect(await repeated.json()).toEqual(cancelled)
  expect(save).not.toHaveBeenCalled()
  await expectRemaining(4, 5)

  const a3 = await book('item-a', 2)
  await expectRemaining(2, 5)
  expect(await getJson('/api/bookings')).toEqual([a3, b1, a2, cancelled])
  expect(storage.read().bookings).toEqual([a3, b1, a2, cancelled])
})

test.each([
  { reason: 'нет статуса', input: {} },
  { reason: 'не объект', input: null },
  { reason: 'неверный тип', input: { status: 1 } },
  { reason: 'возврат в active', input: { status: 'active' } },
  { reason: 'лишнее поле', input: { ...cancellation, quantity: 1 } },
])('отклоняет неверную отмену ($reason) без изменения файла', async ({ input }) => {
  const booking = await book('item-a', 2)
  const before = fs.readFileSync(storage.file, 'utf8')
  await expectError(await patch(booking.id, input), 400, 'VALIDATION_ERROR')
  expect(fs.readFileSync(storage.file, 'utf8')).toBe(before)
})

test('проверяет тип содержимого, JSON и поля до поиска заявки', async () => {
  const path = '/api/bookings/missing'
  const invalid = { method: 'PATCH', body: '{' }
  await expectError(await request(path, invalid), 415, 'UNSUPPORTED_MEDIA_TYPE')
  const response = await request(path, {
    ...invalid,
    headers: { 'Content-Type': 'application/json' },
  })
  await expectError(response, 400, 'INVALID_JSON')
  await expectError(await patch('missing', {}), 400, 'VALIDATION_ERROR')
  await expectError(await patch('missing'), 404, 'NOT_FOUND')
  await expectError(await patch('%ZZ'), 404, 'NOT_FOUND')
  expect(storage.read().bookings).toEqual([])
})

test('для отдельной заявки разрешён только PATCH, а для списка доступны GET и POST', async () => {
  const wrongMethod = await request('/api/bookings/a1', { method: 'DELETE' })
  await expectError(wrongMethod, 405, 'METHOD_NOT_ALLOWED')
  expect(wrongMethod.headers.get('allow')).toBe('PATCH')
  const collection = await request('/api/bookings', { method: 'PATCH' })
  await expectError(collection, 405, 'METHOD_NOT_ALLOWED')
  expect(collection.headers.get('allow')).toBe('GET, POST')
  await expectError(await patch('a1/extra'), 404, 'NOT_FOUND')
})

test('S12. При отказе записи заявка остаётся активной и места не освобождаются', async () => {
  const booking = await book('item-a', 3)
  vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
    throw new Error('Отказ записи')
  })
  await expectError(await patch(booking.id), 500, 'STORAGE_ERROR')
  expect(await getJson('/api/bookings')).toEqual([booking])
  await expectRemaining(2, 8)
  expect((await patch(booking.id)).status).toBe(200)
  await expectRemaining(5, 8)
})
