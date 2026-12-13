import type { Booking, Item } from '../models/types'

export function calculateRemaining(
  item: Pick<Item, 'id' | 'capacity'>,
  bookings: readonly Pick<Booking, 'itemId' | 'status' | 'quantity'>[],
): number {
  let remaining = item.capacity
  for (const booking of bookings) {
    if (booking.itemId === item.id && booking.status === 'active') {
      remaining -= booking.quantity
    }
  }
  return remaining
}

export function cancelBooking(booking: Booking): Booking {
  if (booking.status === 'cancelled') return booking
  return { ...booking, status: 'cancelled' }
}
