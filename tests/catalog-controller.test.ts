import { beforeEach, describe, expect, it } from 'vitest'
import items from '../data/items.json'
import { categories, isCatalog } from '../src/domain/catalog'
import { CatalogController } from '../src/ui/controller'

describe('S02. Поиск и выбор прогулки', () => {
  let catalog: CatalogController

  beforeEach(() => {
    const walks = items.map((item) => ({ ...item, remaining: item.capacity }))
    if (!isCatalog(walks)) throw new Error('Некорректный начальный каталог')
    catalog = new CatalogController()
    catalog.replace(walks)
  })

  it('ищет по части названия без учёта регистра и внешних пробелов', () => {
    catalog.query = '  тЕаТРального моСТа  '
    expect(catalog.results.map((walk) => walk.id)).toEqual(['item-c', 'item-e'])
    catalog.category = 'embankments'
    expect(catalog.results.map((walk) => walk.id)).toEqual(['item-e'])
    catalog.category = 'industrial'
    expect(catalog.results).toHaveLength(0)
  })

  it('учитывает описание и категорию при поиске', () => {
    catalog.query = '  ГОНЧАРНОЙ ШКОЛЫ  '
    expect(catalog.results.map((walk) => walk.id)).toEqual(['item-a'])
    catalog.category = 'embankments'
    expect(catalog.results).toHaveLength(0)
    catalog.query = ''
    expect(catalog.results).toHaveLength(4)
    catalog.query = 'несуществующее123'
    expect(catalog.results).toHaveLength(0)
  })

  it.each(categories)('фильтрует категорию %s', (category) => {
    catalog.query = '   '
    catalog.category = category
    expect(catalog.results).toHaveLength(4)
    expect(catalog.results.every((walk) => walk.category === category)).toBe(true)
  })

  it('сохраняет выбор при скрытии карточки и сбросе фильтров', () => {
    catalog.select('item-a')
    catalog.category = 'industrial'
    catalog.query = 'арок'
    expect(catalog.results).toHaveLength(0)
    expect(catalog.selected?.id).toBe('item-a')
    catalog.resetFilters()
    expect(catalog.results).toHaveLength(12)
    expect(catalog.selected?.id).toBe('item-a')
  })

  it('заменяет выбор только существующей прогулкой и позволяет его очистить', () => {
    catalog.select('item-a')
    catalog.select('item-b')
    expect(catalog.select('missing')).toBe(false)
    expect(catalog.selected?.id).toBe('item-b')
    catalog.clearSelection()
    expect(catalog.selected).toBeUndefined()
  })

  it('обновляет остаток скрытой прогулки и снимает выбор при её удалении', () => {
    const walks = catalog.results
    catalog.select('item-a')
    catalog.category = 'industrial'
    catalog.replace(walks.map((walk) => ({ ...walk, remaining: 0 })))
    expect(catalog.selected?.remaining).toBe(0)
    catalog.replace(walks.filter((walk) => walk.id !== 'item-a'))
    expect(catalog.selected).toBeUndefined()
    catalog.replace(walks)
    expect(catalog.selected).toBeUndefined()
  })
})
