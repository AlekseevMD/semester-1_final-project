import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftStorage } from '../src/storage/draft'
import { filterStorage } from '../src/storage/filters'

function memoryStorage() {
  const entries = new Map<string, string>([['other', 'keep']])
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
    removeItem: (key: string) => entries.delete(key),
  }
}

const draft = {
  itemId: 'item-a',
  name: ' Анна ',
  email: '',
  quantity: ' 2 ',
  comment: '<b>Текст</b>',
}

beforeEach(() => {
  vi.stubGlobal('window', { localStorage: memoryStorage(), sessionStorage: memoryStorage() })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('S04. Черновик', () => {
  it('сохраняет незавершённый ввод в localStorage и удаляет только черновик', () => {
    window.localStorage.setItem('walks.draft', 'original')
    expect(draftStorage.read()).toEqual({ ok: true, value: null })
    expect(draftStorage.save(draft)).toBe(true)
    expect(window.sessionStorage.getItem('walks.draft:defense')).toBeNull()
    expect(window.localStorage.getItem('walks.draft:defense')).toBe(JSON.stringify(draft))
    expect(window.localStorage.getItem('walks.draft')).toBe('original')
    expect(draftStorage.read()).toEqual({ ok: true, value: draft })
    expect(draftStorage.remove()).toBe(true)
    expect(window.localStorage.getItem('walks.draft:defense')).toBeNull()
    expect(window.localStorage.getItem('walks.draft')).toBe('original')
    expect(window.localStorage.getItem('other')).toBe('keep')
  })

  it.each([
    '{',
    'null',
    '[]',
    JSON.stringify({ ...draft, itemId: '' }),
    JSON.stringify({ ...draft, quantity: 2 }),
    JSON.stringify({ ...draft, comment: 'а'.repeat(201) }),
  ])('отклоняет повреждённый черновик, случай %#', (raw) => {
    window.localStorage.setItem('walks.draft:defense', raw)
    expect(draftStorage.read()).toEqual({ ok: false, reason: 'invalid' })
    expect(window.localStorage.getItem('other')).toBe('keep')
    expect(draftStorage.read()).toEqual({ ok: true, value: null })
  })
})

describe('S05. Фильтры и ошибки доступа', () => {
  it('сохраняет запрос и категорию только в sessionStorage', () => {
    expect(filterStorage.save({ query: ' Арки ', category: 'courtyards' })).toBe(true)
    expect(window.localStorage.getItem('walks.filters')).toBeNull()
    expect(filterStorage.read()).toEqual({
      ok: true,
      value: { query: ' Арки ', category: 'courtyards' },
    })
    expect(filterStorage.remove()).toBe(true)
    expect(filterStorage.read()).toEqual({ ok: true, value: null })
    expect(window.sessionStorage.getItem('other')).toBe('keep')
  })

  it.each(['[', 'null', '{"query":1,"category":"all"}', '{"query":"","category":"unknown"}'])(
    'отклоняет повреждённые фильтры, случай %#',
    (raw) => {
      window.sessionStorage.setItem('walks.filters', raw)
      expect(filterStorage.read()).toEqual({ ok: false, reason: 'invalid' })
      expect(window.sessionStorage.getItem('other')).toBe('keep')
    },
  )

  it('обрабатывает запрет доступа к хранилищу', () => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('SecurityError')
      },
    })
    expect(draftStorage.read()).toEqual({ ok: false, reason: 'unavailable' })
    expect(draftStorage.save(draft)).toBe(false)
    expect(draftStorage.remove()).toBe(false)
    expect(filterStorage.save({ query: '', category: 'industrial' })).toBe(true)
  })

  it('сохраняет предыдущий черновик при исчерпании места', () => {
    draftStorage.save(draft)
    window.localStorage.setItem = () => {
      throw new Error('QuotaExceededError')
    }
    expect(draftStorage.save({ ...draft, name: 'Иван' })).toBe(false)
    expect(draftStorage.read()).toEqual({ ok: true, value: draft })
  })
})
