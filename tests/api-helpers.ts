import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect } from 'vitest'
import { createApiServer } from '../server/api.ts'
import { createStorage } from '../server/storage.ts'

export function setupApi() {
  const directory = fs.mkdtempSync(join(tmpdir(), 'city-walks-api-'))
  const storage = createStorage(directory)
  const server = createApiServer(storage)
  let baseUrl: string

  beforeAll(async () => {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Не удалось определить порт API')
    baseUrl = `http://127.0.0.1:${address.port}`
  })

  beforeEach(() => storage.reset())

  afterAll(async () => {
    await server[Symbol.asyncDispose]()
    fs.rmSync(directory, { recursive: true, force: true })
  })

  function request(path: string, options?: RequestInit): Promise<Response> {
    return fetch(baseUrl + path, options)
  }

  async function getJson(path: string): Promise<unknown> {
    const response = await request(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^application\/json; charset=utf-8$/i)
    return response.json()
  }

  return { storage, request, getJson }
}
