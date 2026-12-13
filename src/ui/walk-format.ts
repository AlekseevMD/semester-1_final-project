import type { Category } from '../models/types'

export const categoryNames: Record<Category, string> = {
  courtyards: 'Дворы',
  embankments: 'Набережные',
  industrial: 'Индустриальные маршруты',
}

export function places(count: number): string {
  if (count === 1) return '1 место'
  if (count >= 2 && count <= 4) return `${count} места`
  return `${count} мест`
}
