import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createStorage, StorageError } from '../server/storage.ts'
import type { Booking } from '../src/models/types'

const booking: Booking = {
  id: 'a1',
  itemId: 'item-a',
  name: 'Анна',
  email: 'anna@example.com',
  quantity: 4,
  comment: 'У ворот школы',
  status: 'active',
  createdAt: '2027-05-01T12:00:00.000Z',
}

let directory: string
let storage: ReturnType<typeof createStorage>

beforeEach(() => {
  directory = fs.mkdtempSync(join(tmpdir(), 'city-walks-'))
  storage = createStorage(directory)
})

afterEach(() => {
  vi.restoreAllMocks()
  fs.rmSync(directory, { recursive: true, force: true })
})

test('при первом запуске создаёт каталог и пустой список заявок', () => {
  storage.initialize()
  const { items, bookings } = storage.read()
  expect(items.length).toBeGreaterThanOrEqual(12)
  expect(items).toContainEqual(expect.objectContaining({ id: 'item-a', capacity: 5 }))
  expect(items).toContainEqual(expect.objectContaining({ id: 'item-b', capacity: 8 }))
  expect(bookings).toEqual([])
})

test('повторная инициализация сохраняет заявки, явный сброс очищает их', () => {
  storage.initialize()
  const initial = storage.read()
  storage.saveBookings([booking])

  const reopened = createStorage(directory)
  reopened.initialize()
  expect(reopened.read().bookings).toEqual([booking])
  reopened.reset()
  expect(reopened.read()).toEqual(initial)
})

test.each(['', '{"items":', 'null', '{"items":[],"bookings":[]}'])(
  'не перезаписывает повреждённые данные при запуске и сохранении (случай %#)',
  (text) => {
    fs.writeFileSync(storage.file, text)
    expect(storage.initialize).toThrow(StorageError)
    expect(() => storage.saveBookings([booking])).toThrow(StorageError)
    expect(fs.readFileSync(storage.file, 'utf8')).toBe(text)
  },
)

test('сбой чтения возвращает STORAGE_ERROR и не запускает сброс', () => {
  storage.initialize()
  storage.saveBookings([booking])
  vi.spyOn(fs, 'readFileSync').mockImplementationOnce(() => {
    throw new Error('Нет доступа к файлу')
  })
  expect(storage.initialize).toThrow(expect.objectContaining({ code: 'STORAGE_ERROR' }))
  expect(storage.read().bookings).toEqual([booking])
})

test('сбой замены файла сохраняет прежнюю запись и удаляет временный файл', () => {
  storage.initialize()
  storage.saveBookings([booking])
  const filesBefore = fs.readdirSync(directory)
  vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
    throw new Error('Не удалось заменить файл')
  })
  expect(() => storage.saveBookings([])).toThrow(expect.objectContaining({ code: 'STORAGE_ERROR' }))
  expect(storage.read().bookings).toEqual([booking])
  expect(fs.readdirSync(directory)).toEqual(filesBefore)
})

test('повреждённый исходный каталог не затирает рабочие данные при сбросе', () => {
  storage.initialize()
  storage.saveBookings([booking])
  const badSeed = join(directory, 'bad-seed.json')
  fs.writeFileSync(badSeed, '[{}]')
  expect(createStorage(directory, badSeed).reset).toThrow(StorageError)
  expect(storage.read().bookings).toEqual([booking])
})

test('неизвестный статус в файле требует явного сброса или исправления', () => {
  storage.initialize()
  const { items } = storage.read()
  const text = JSON.stringify({ items, bookings: [{ ...booking, status: 'unknown' }] })
  fs.writeFileSync(storage.file, text)
  expect(storage.initialize).toThrow(StorageError)
  expect(fs.readFileSync(storage.file, 'utf8')).toBe(text)

  storage.reset()
  expect(storage.read()).toEqual({ items, bookings: [] })
})

test('не сохраняет дубликаты, заявки на неизвестную прогулку и превышение вместимости', () => {
  storage.initialize()
  storage.saveBookings([booking])
  const second = { ...booking, id: 'a2' }
  const duplicate = { ...booking, quantity: 1 }
  expect(() => storage.saveBookings([booking, duplicate])).toThrow(StorageError)
  expect(() => storage.saveBookings([{ ...booking, itemId: 'unknown' }])).toThrow(StorageError)
  expect(() => storage.saveBookings([booking, second])).toThrow(StorageError)
  expect(storage.read().bookings).toEqual([booking])

  storage.saveBookings([booking, { ...second, status: 'cancelled' }])
  expect(storage.read().bookings).toHaveLength(2)
})
