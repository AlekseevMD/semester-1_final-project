import { describe, expect, test } from 'vitest'
import { calculateRemaining, cancelBooking } from '../src/domain/availability'
import type { Booking } from '../src/models/types'

const walk = { id: 'item-a', capacity: 5 }

describe('U1. Остаток мест на прогулке', () => {
  test('без заявок свободны все места', () => {
    expect(calculateRemaining(walk, [])).toBe(5)
  })

  test('учитывает количество мест в каждой активной заявке', () => {
    const remaining = calculateRemaining(walk, [
      { itemId: 'item-a', status: 'active', quantity: 3 },
      { itemId: 'item-a', status: 'active', quantity: 2 },
    ])
    expect(remaining).toBe(0)
  })

  test('не учитывает другую прогулку и отмену, сохраняет исходные данные', () => {
    const bookings: Pick<Booking, 'itemId' | 'status' | 'quantity'>[] = [
      { itemId: 'item-b', status: 'active', quantity: 3 },
      { itemId: 'item-a', status: 'active', quantity: 2 },
      { itemId: 'item-a', status: 'cancelled', quantity: 1 },
    ]
    const before = structuredClone(bookings)

    expect(calculateRemaining(walk, bookings)).toBe(3)
    expect(bookings).toEqual(before)
  })

  test('повторная отмена сохраняет заявку в истории и освобождает места только один раз', () => {
    const booking: Booking = {
      id: 'a1',
      itemId: 'item-a',
      name: 'Анна',
      email: 'anna@example.com',
      quantity: 4,
      comment: '',
      status: 'active',
      createdAt: '2027-05-01T12:00:00.000Z',
    }
    const other: Booking = { ...booking, id: 'a2', quantity: 1 }
    expect(calculateRemaining(walk, [booking, other])).toBe(0)

    const cancelled = cancelBooking(booking)
    expect(booking.status).toBe('active')
    expect(cancelled).toEqual({ ...booking, status: 'cancelled' })
    expect(calculateRemaining(walk, [cancelled, other])).toBe(4)

    const repeated = cancelBooking(cancelled)
    expect(repeated).toEqual(cancelled)
    expect(calculateRemaining(walk, [repeated, other])).toBe(4)
  })
})
