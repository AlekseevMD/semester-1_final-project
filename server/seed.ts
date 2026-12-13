import { createStorage, StorageError } from './storage.ts'

// Сброс выполняется только при остановленном сервере.
const storage = createStorage()
try {
  storage.reset()
  console.log(`Каталог восстановлен, список заявок очищен. Файл: ${storage.file}`)
} catch (error) {
  if (!(error instanceof StorageError)) throw error
  console.error(`${error.code}: ${error.message}`)
  process.exitCode = 1
}
