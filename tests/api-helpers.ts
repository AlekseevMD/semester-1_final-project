import { once } from 'node:events'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect } from 'vitest'
import { createApiServer } from '../server/api.ts'
import { createStorage } from '../server/storage.ts'

export async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status)
  expect(await response.json()).toEqual({ error: { code, message: expect.stringMatching(/\S/) } })
}

export function setupApi() {
  const directory = fs.mkdtempSync(join(tmpdir(), 'city-walks-api-'))
  const storage = createStorage(directory)
  const distDirectory = join(directory, 'dist')
  const server = createApiServer(storage, distDirectory)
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

  function post(input: unknown) {
    return request('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(input),
    })
  }

  return { storage, distDirectory, request, getJson, post }
}
