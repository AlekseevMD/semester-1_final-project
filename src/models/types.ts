export type Category = 'courtyards' | 'embankments' | 'industrial'

export interface Item {
  id: string
  title: string
  category: Category
  description: string
  feature: string
  capacity: number
}

export interface ItemWithRemaining extends Item {
  remaining: number
}

export type BookingStatus = 'active' | 'cancelled'

export interface CreateBookingRequest {
  itemId: string
  name: string
  email: string
  quantity: number
  comment?: string
}

export interface CancelBookingRequest {
  status: 'cancelled'
}

// В сохранённой заявке поле comment всегда есть, даже если его пропустили в форме.
export interface Booking extends Required<CreateBookingRequest> {
  id: string
  status: BookingStatus
  createdAt: string
}
