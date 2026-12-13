import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createApiServer } from '../server/api.ts'
import { createStorage } from '../server/storage.ts'
import type { Booking } from '../src/models/types'

const directory = fs.mkdtempSync(join(tmpdir(), 'city-walks-api-'))
const storage = createStorage(directory)
const server = createApiServer(storage)
let baseUrl: string

beforeAll(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Не удалось определить порт API')
  baseUrl = `http://127.0.0.1:${address.port}`
})

beforeEach(() => storage.reset())

afterAll(async () => {
  await server[Symbol.asyncDispose]()
  fs.rmSync(directory, { recursive: true, force: true })
})

async function getJson(path: string): Promise<unknown> {
  const response = await fetch(baseUrl + path)
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toMatch(/^application\/json; charset=utf-8$/i)
  return response.json()
}

const booking: Booking = {
  id: 'a1',
  itemId: 'item-a',
  name: 'Анна',
  email: 'anna@example.com',
  quantity: 3,
  comment: '',
  status: 'active',
  createdAt: '2027-05-01T10:00:00.000Z',
}

test('после сброса каталог содержит все прогулки, а список заявок пуст', async () => {
  const { items } = storage.read()
  expect(await getJson('/api/items')).toEqual(
    items.map((item) => ({ ...item, remaining: item.capacity })),
  )
  expect(await getJson('/api/bookings')).toEqual([])
})

test('каталог и отдельная прогулка показывают актуальный остаток без записи в файл', async () => {
  expect(await getJson('/api/items/item-a')).toMatchObject({ id: 'item-a', remaining: 5 })
  storage.saveBookings([
    booking,
    { ...booking, id: 'a2', status: 'cancelled' },
    { ...booking, id: 'b1', itemId: 'item-b', quantity: 1 },
  ])
  const before = fs.readFileSync(storage.file, 'utf8')
  const item = await getJson('/api/items/item%2Da?view=details')
  expect(item).toMatchObject({ id: 'item-a', capacity: 5, remaining: 2 })
  expect(await getJson('/api/items')).toEqual(
    expect.arrayContaining([item, expect.objectContaining({ id: 'item-b', remaining: 7 })]),
  )
  expect(fs.readFileSync(storage.file, 'utf8')).toBe(before)
})

test('заявки идут от новых к старым с сохранением порядка при равном времени', async () => {
  const newest: Booking = {
    ...booking,
    id: 'a3',
    createdAt: '2027-05-02T10:00:00.000Z',
    quantity: 1,
  }
  const cancelled: Booking = { ...booking, id: 'a2', status: 'cancelled' }
  storage.saveBookings([cancelled, newest, booking])
  expect(await getJson('/api/bookings')).toEqual([newest, cancelled, booking])
  expect(storage.read().bookings).toEqual([cancelled, newest, booking])
})

test.each(['/api/unknown', '/api/items/missing', '/api/items/item-a/extra', '/api/items/%ZZ'])(
  'возвращает 404 для %s',
  async (path) => {
    const response = await fetch(baseUrl + path)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String) },
    })
  },
)

test.each(['/api/items', '/api/items/item-a', '/api/bookings'])(
  'для DELETE %s возвращает 405 и разрешённые методы до чтения данных',
  async (path) => {
    fs.writeFileSync(storage.file, '{')
    const response = await fetch(baseUrl + path, { method: 'DELETE' })
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')?.split(/,\s*/)).toContain('GET')
    expect(await response.json()).toMatchObject({ error: { code: 'METHOD_NOT_ALLOWED' } })
  },
)

test('повреждённый файл даёт 500, после восстановления сервер продолжает работу', async () => {
  storage.saveBookings([booking])
  const original = fs.readFileSync(storage.file, 'utf8')
  fs.writeFileSync(storage.file, '{"items":')
  const response = await fetch(baseUrl + '/api/bookings')
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({
    error: { code: 'STORAGE_ERROR', message: expect.any(String) },
  })
  expect(fs.readFileSync(storage.file, 'utf8')).toBe('{"items":')
  fs.writeFileSync(storage.file, original)
  expect(await getJson('/api/bookings')).toEqual([booking])
})
