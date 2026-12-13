import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { resolve } from 'node:path'
import type { Booking } from '../src/models/types.ts'
import { isStoredData, type StoredData } from './storage-validation.ts'

export class StorageError extends Error {
  readonly code = 'STORAGE_ERROR'
}

function readJson(file: string): unknown {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(fs.readFileSync(file))
    return JSON.parse(text)
  } catch (cause) {
    throw new StorageError('Не удалось прочитать файл данных. Проверьте доступ и формат JSON.', {
      cause,
    })
  }
}

function checkData(value: unknown): StoredData {
  if (!isStoredData(value)) {
    throw new StorageError('Нарушена структура каталога или заявок.')
  }
  return value
}

// Поддерживается один процесс с последовательной обработкой запросов.
export function createStorage(
  directory = process.env.DATA_DIR || resolve(import.meta.dirname, '../.runtime'),
  seedFile = resolve(import.meta.dirname, '../data/items.json'),
) {
  const file = resolve(directory, 'store.json')

  function read(): StoredData {
    return checkData(readJson(file))
  }

  function write(input: unknown): void {
    const data = checkData(input)
    // Временный файл на том же диске позволяет заменить рабочий файл одной операцией.
    const temporary = `${file}.${randomUUID()}.tmp`
    try {
      fs.mkdirSync(directory, { recursive: true })
      fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', flush: true })
      fs.renameSync(temporary, file)
    } catch (cause) {
      try {
        fs.rmSync(temporary, { force: true })
      } catch {
        // Сохраняем исходную причину ошибки записи.
      }
      throw new StorageError('Не удалось сохранить данные.', { cause })
    }
  }

  function reset(): void {
    const items = readJson(seedFile)
    write({ items, bookings: [] })
  }

  function initialize(): void {
    let entry
    try {
      entry = fs.lstatSync(file, { throwIfNoEntry: false })
    } catch (cause) {
      throw new StorageError('Не удалось проверить наличие файла данных.', { cause })
    }
    if (entry === undefined) reset()
    else read()
  }

  function saveBookings(bookings: Booking[]): void {
    const { items } = read()
    write({ items, bookings })
  }

  return { file, initialize, read, saveBookings, reset }
}
