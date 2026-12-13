type ReadResult<T> =
  { ok: true; value: T | null } | { ok: false; reason: 'unavailable' | 'invalid' }

// Браузер может запретить даже получение самого объекта Storage.
export function storageEntry<T>(
  getStorage: () => Storage,
  key: string,
  validate: (value: unknown) => value is T,
) {
  function remove(): boolean {
    try {
      getStorage().removeItem(key)
      return true
    } catch {
      return false
    }
  }

  function read(): ReadResult<T> {
    let raw: string | null
    try {
      raw = getStorage().getItem(key)
    } catch {
      return { ok: false, reason: 'unavailable' }
    }
    if (raw === null) return { ok: true, value: null }
    try {
      const value: unknown = JSON.parse(raw)
      if (validate(value)) return { ok: true, value }
    } catch {
      // Для повреждённого JSON и неверной структуры восстановление одинаково.
    }
    remove()
    return { ok: false, reason: 'invalid' }
  }

  function save(value: T): boolean {
    try {
      getStorage().setItem(key, JSON.stringify(value))
      return true
    } catch {
      return false
    }
  }

  return { read, save, remove }
}
