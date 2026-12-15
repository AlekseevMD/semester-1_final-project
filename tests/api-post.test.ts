import fs from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { expectError, setupApi } from './api-helpers'

const { storage, request, getJson, post } = setupApi()
const path = '/api/bookings'
const valid = { itemId: 'item-a', name: 'Анна', email: 'anna@example.com', quantity: 2 }

afterEach(() => vi.restoreAllMocks())

test('S10. Отказы после успешного POST не меняют список, файл и остаток', async () => {
  const created = await post(valid)
  expect(created.status).toBe(201)
  const booking: unknown = await created.json()
  const before = fs.readFileSync(storage.file, 'utf8')
  const json = { 'Content-Type': 'application/json' }
  const body = JSON.stringify(valid)
  const cases: [RequestInit, number, string][] = [
    [{ body: JSON.stringify({ ...valid, quantity: '2' }) }, 400, 'VALIDATION_ERROR'],
    [{ body: JSON.stringify({ ...valid, quantity: 0 }) }, 400, 'VALIDATION_ERROR'],
    [{ body: JSON.stringify({ ...valid, quantity: 2.5 }) }, 400, 'VALIDATION_ERROR'],
    [{ body: JSON.stringify({ ...valid, quantity: 4 }) }, 400, 'VALIDATION_ERROR'],
    [{ body: JSON.stringify({ ...valid, quantity: 6 }) }, 400, 'VALIDATION_ERROR'],
    [{ body: JSON.stringify({ ...valid, itemId: 'missing' }) }, 404, 'NOT_FOUND'],
    [{ body: '{' }, 400, 'INVALID_JSON'],
    [{ headers: { 'Content-Type': 'text/plain' } }, 415, 'UNSUPPORTED_MEDIA_TYPE'],
    [{ method: 'PUT' }, 405, 'METHOD_NOT_ALLOWED'],
  ]
  for (const [change, status, code] of cases) {
    const response = await request(path, { method: 'POST', headers: json, body, ...change })
    await expectError(response, status, code)
    expect(await getJson(path)).toEqual([booking])
    expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 3 })
    expect(fs.readFileSync(storage.file, 'utf8')).toBe(before)
  }
})

test('201 возвращает сохранённую заявку с серверными полями и исходным комментарием', async () => {
  const comment = '  <b>пример</b>  '
  const response = await post({ ...valid, name: ' Анна ', email: ' anna@example.com ', comment })
  expect(response.status).toBe(201)
  expect(response.headers.get('content-type')).toMatch(/^application\/json; charset=utf-8$/i)
  const created: unknown = await response.json()
  expect(created).toEqual({
    ...valid,
    comment,
    id: expect.stringMatching(/\S/),
    status: 'active',
    createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
  })
  expect(storage.read().bookings).toEqual([created])
  expect(await getJson(path)).toEqual([created])
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 3 })
})

test('сервер принимает три места и отклоняет четыре даже при достаточном остатке', async () => {
  const request = { ...valid, itemId: 'item-b' }
  expect((await post({ ...request, quantity: 3 })).status).toBe(201)
  const before = fs.readFileSync(storage.file, 'utf8')
  const response = await post({ ...request, quantity: 4 })
  expect(response.status).toBe(400)
  expect(await response.json()).toEqual({
    error: { code: 'VALIDATION_ERROR', message: 'Укажите целое число мест от 1 до 3.' },
  })
  expect(fs.readFileSync(storage.file, 'utf8')).toBe(before)
  expect(await getJson('/api/items/item-b')).toMatchObject({ remaining: 5 })
})

test('принимает ровно остаток и отклоняет следующую заявку без изменения файла', async () => {
  const first = await post({ ...valid, quantity: 3 })
  expect(first.status).toBe(201)
  expect(await first.json()).toMatchObject({ comment: '' })
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 2 })
  await expectError(await post({ ...valid, quantity: 3 }), 409, 'CAPACITY_EXCEEDED')
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 2 })
  expect((await post(valid)).status).toBe(201)
  const before = fs.readFileSync(storage.file, 'utf8')
  await expectError(await post(valid), 409, 'CAPACITY_EXCEEDED')
  expect(fs.readFileSync(storage.file, 'utf8')).toBe(before)
  const { bookings } = storage.read()
  expect(bookings).toHaveLength(2)
  expect(bookings[0].id).not.toBe(bookings[1].id)
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 0 })
  expect(await getJson('/api/items/item-b')).toMatchObject({ remaining: 8 })
})

test('из двух одновременных заявок на последние три места проходит только одна', async () => {
  expect((await post(valid)).status).toBe(201)
  const lastSeats = { ...valid, quantity: 3 }
  const responses = await Promise.all([post(lastSeats), post(lastSeats)])
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409])
  expect(await getJson(path)).toHaveLength(2)
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 0 })
})

test.each([
  { reason: 'массив', input: [] },
  { reason: 'нет обязательных полей', input: {} },
  { reason: 'пустое имя', input: { ...valid, name: '   ' } },
  { reason: 'неверная почта', input: { ...valid, email: 'anna@example' } },
  { reason: 'строка вместо числа', input: { ...valid, quantity: '2' } },
  { reason: 'ноль мест', input: { ...valid, quantity: 0 } },
  { reason: 'дробное число мест', input: { ...valid, quantity: 1.5 } },
  { reason: 'больше пяти мест', input: { ...valid, quantity: 6 } },
  { reason: 'длинный комментарий', input: { ...valid, comment: 'я'.repeat(201) } },
  { reason: 'чужой id заявки', input: { ...valid, id: 'a1' } },
  { reason: 'заданный клиентом статус', input: { ...valid, status: 'active' } },
  { reason: 'подмена остатка', input: { ...valid, remaining: 10 } },
])('400 при ошибке полей ($reason)', async ({ input }) => {
  await expectError(await post(input), 400, 'VALIDATION_ERROR')
  expect(storage.read().bookings).toEqual([])
})

test('404 для неизвестной прогулки после проверки полей', async () => {
  const missing = { ...valid, itemId: 'missing' }
  await expectError(await post({ ...missing, quantity: 0 }), 400, 'VALIDATION_ERROR')
  await expectError(await post(missing), 404, 'NOT_FOUND')
  expect(storage.read().bookings).toEqual([])
})

test('маршрут и метод проверяются до типа содержимого и разбора JSON', async () => {
  const options = { method: 'POST', body: '{' }
  await expectError(await request('/api/unknown', options), 404, 'NOT_FOUND')
  const wrongMethod = await request('/api/items', options)
  await expectError(wrongMethod, 405, 'METHOD_NOT_ALLOWED')
  expect(wrongMethod.headers.get('allow')).toBe('GET')
  const unsupported = await request(path, { method: 'PUT' })
  await expectError(unsupported, 405, 'METHOD_NOT_ALLOWED')
  expect(unsupported.headers.get('allow')).toBe('GET, POST')
  await expectError(await request(path, options), 415, 'UNSUPPORTED_MEDIA_TYPE')
  await expectError(await request(path, { method: 'POST' }), 415, 'UNSUPPORTED_MEDIA_TYPE')
  expect(storage.read().bookings).toEqual([])
})

test.each(['', '{"name":'])('400 при повреждённом JSON %j', async (body) => {
  const response = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })
  await expectError(response, 400, 'INVALID_JSON')
  expect(storage.read().bookings).toEqual([])
})

test('ошибка записи возвращает 500, сохраняя старые заявки и остаток', async () => {
  expect((await post(valid)).status).toBe(201)
  const before = storage.read()
  vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
    throw new Error('Отказ записи')
  })
  await expectError(await post(valid), 500, 'STORAGE_ERROR')
  expect(storage.read()).toEqual(before)
  expect(await getJson(path)).toEqual(before.bookings)
  expect(await getJson('/api/items/item-a')).toMatchObject({ remaining: 3 })
})
