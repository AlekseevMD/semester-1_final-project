import { createApiServer } from './api.ts'
import { createStorage, StorageError } from './storage.ts'

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('PORT должен быть целым числом от 0 до 65535.')
  process.exit(1)
}

const storage = createStorage()
try {
  storage.initialize()
} catch (error) {
  if (!(error instanceof StorageError)) throw error
  // Пока файл повреждён, API вернёт 500. После исправления данные можно прочитать снова.
  console.error(`${error.code}: ${error.message}`)
}

const server = createApiServer(storage)
server.on('error', (error) => {
  console.error('Ошибка HTTP-сервера:', error.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  const address = server.address()
  if (address && typeof address !== 'string') {
    const url = `http://${host}:${address.port}`
    console.log(`Приложение: ${url}/`)
    console.log(`Каталог API: ${url}/api/items`)
  }
})
