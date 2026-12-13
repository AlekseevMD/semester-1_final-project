import { describe, expect, test } from 'vitest'
import {
  canBook,
  isCancelBookingRequest,
  isValidQuantity,
  validateBookingForm,
  validateBookingRequest,
} from '../src/domain/validation'

describe('U2. Количество мест', () => {
  test.each([1, 5])('принимает граничное значение %i', (quantity) => {
    expect(isValidQuantity(quantity)).toBe(true)
    expect(canBook(quantity, 8)).toBe(true)
  })

  test.each([-1, 0, 2.5, 6])('отклоняет %s даже при наличии свободных мест', (quantity) => {
    expect(isValidQuantity(quantity)).toBe(false)
    expect(canBook(quantity, 8)).toBe(false)
  })

  test('разрешает забрать ровно остаток', () => {
    expect(canBook(3, 3)).toBe(true)
  })

  test('отклоняет превышение остатка', () => {
    expect(canBook(3, 2)).toBe(false)
  })

  test('при нулевом остатке нельзя забронировать даже одно место', () => {
    expect(canBook(1, 0)).toBe(false)
  })
})

const request = {
  itemId: 'item-a',
  name: 'Анна',
  email: 'anna@example.com',
  quantity: 2,
}

function bookingForm(quantity: string): FormData {
  const form = new FormData()
  form.set('itemId', request.itemId)
  form.set('name', request.name)
  form.set('email', request.email)
  form.set('quantity', quantity)
  return form
}

describe('U3. Данные формы', () => {
  test('преобразует количество с пробелами в число', () => {
    expect(validateBookingForm(bookingForm(' 2 '))).toEqual({
      ok: true,
      value: { ...request, comment: '' },
    })
  })

  test.each(['', '   ', '0', '2.5', '6', '2 места', '2e0'])(
    'отклоняет количество %j и указывает поле с ошибкой',
    (quantity) => {
      expect(validateBookingForm(bookingForm(quantity))).toMatchObject({
        ok: false,
        field: 'quantity',
      })
    },
  )
})

describe('U3. Создание заявки через API', () => {
  test('убирает пробелы по краям имени и почты, сохраняя комментарий без изменений', () => {
    const comment = '  <b>пример</b>  '
    const result = validateBookingRequest({
      ...request,
      name: ' Анна ',
      email: ' anna@example.com ',
      comment,
    })
    expect(result).toEqual({ ok: true, value: { ...request, comment } })
  })

  test('принимает максимальную длину каждого текстового поля', () => {
    const input = {
      ...request,
      name: 'А'.repeat(60),
      email: 'a'.repeat(115) + '@b.cc',
      comment: 'я'.repeat(200),
    }
    expect(validateBookingRequest(input)).toEqual({ ok: true, value: input })
  })

  test.each<[string, unknown]>([
    ['itemId', '   '],
    ['itemId', 42],
    ['name', ''],
    ['name', '   '],
    ['name', ' А '],
    ['name', 'А'.repeat(61)],
    ['email', 'anna@example'],
    ['email', 'an na@example.com'],
    ['email', 'a'.repeat(116) + '@b.cc'],
    ['quantity', '2'],
    ['quantity', null],
    ['comment', 42],
    ['comment', 'я'.repeat(201)],
  ])('отклоняет неверное поле %s (случай %#)', (field, value) => {
    expect(validateBookingRequest({ ...request, [field]: value })).toMatchObject({
      ok: false,
      field,
    })
  })

  test('требует идентификатор прогулки', () => {
    const { name, email, quantity } = request
    expect(validateBookingRequest({ name, email, quantity })).toMatchObject({
      ok: false,
      field: 'itemId',
    })
  })

  test.each([
    { reason: 'null', input: null },
    { reason: 'массив', input: [] },
    { reason: 'строку', input: 'заявка' },
    { reason: 'лишнее поле status', input: { ...request, status: 'active' } },
  ])('отклоняет $reason при создании заявки', ({ input }) => {
    expect(validateBookingRequest(input)).toMatchObject({ ok: false, field: null })
  })
})

describe('U3. Отмена заявки', () => {
  test('принимает только статус cancelled', () => {
    expect(isCancelBookingRequest({ status: 'cancelled' })).toBe(true)
  })

  test.each([
    {},
    { status: 'unknown' },
    { status: 'active' },
    { status: 'cancelled', quantity: 2 },
  ])('отклоняет неверный запрос %j', (input) => {
    expect(isCancelBookingRequest(input)).toBe(false)
  })
})
