import fs from 'node:fs'
import { join } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { setupApi } from './api-helpers'

const { distDirectory, request, getJson } = setupApi()
const html = '<!doctype html><title>Прогулки</title>'

beforeAll(() => {
  const assets = join(distDirectory, 'assets')
  fs.mkdirSync(assets, { recursive: true })
  fs.writeFileSync(join(distDirectory, 'index.html'), html)
  fs.writeFileSync(join(assets, 'app-1.js'), 'export {}')
  fs.writeFileSync(join(assets, 'app-2.css'), 'body {}')
  fs.writeFileSync(join(assets, 'photo-3.jpeg'), Buffer.from([255, 216, 255, 217]))
})

test.each(['/', '/index.html?view=walks'])(
  'отдаёт собранную страницу по адресу %s',
  async (path) => {
    const response = await request(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(await response.text()).toBe(html)
  },
)

test.each([
  ['app-1.js?v=1', 'text/javascript; charset=utf-8', 'export {}'],
  ['app-2.css', 'text/css; charset=utf-8', 'body {}'],
])('отдаёт ресурс %s с правильным типом', async (path, type, content) => {
  const response = await request('/assets/' + path)
  expect(response.headers.get('content-type')).toBe(type)
  expect(await response.text()).toBe(content)
})

test('передаёт изображение без преобразования в строку', async () => {
  const response = await request('/assets/photo-3.jpeg')
  expect(response.headers.get('content-type')).toBe('image/jpeg')
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(Uint8Array.of(255, 216, 255, 217))
})

test('HEAD возвращает размер в байтах без тела', async () => {
  const response = await request('/', { method: 'HEAD' })
  expect(response.status).toBe(200)
  expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength(html)))
  expect(await response.text()).toBe('')
})

test('для изменения страницы возвращается список разрешённых методов', async () => {
  const response = await request('/', { method: 'POST' })
  expect(response.status).toBe(405)
  expect(response.headers.get('allow')).toBe('GET, HEAD')
})

test.each(['/assets/missing.js', '/assets/sub/other.css', '/src/main.ts', '/.runtime/store.json'])(
  'не подменяет отсутствующий или непубличный ресурс %s страницей приложения',
  async (path) => {
    expect((await request(path)).status).toBe(404)
  },
)

test('до первой сборки API доступен, а главная страница подсказывает команду сборки', async () => {
  const index = join(distDirectory, 'index.html')
  fs.unlinkSync(index)
  try {
    const response = await request('/')
    expect(response.status).toBe(503)
    expect(await response.text()).toContain('npm run build')
    expect(await getJson('/api/items')).toHaveLength(12)
  } finally {
    fs.writeFileSync(index, html)
  }
})
