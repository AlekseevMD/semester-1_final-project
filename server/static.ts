import { readFile } from 'node:fs/promises'
import type { ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'

const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.jpeg', 'image/jpeg'],
  ['.jpg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.webp', 'image/webp'],
])

export async function serveClient(
  path: string,
  method: string | undefined,
  response: ServerResponse,
  directory = resolve(import.meta.dirname, '../dist'),
): Promise<void> {
  const index = path === '/' || path === '/index.html'
  const file = index ? 'index.html' : path.slice(1)
  const type = contentTypes.get(extname(file))
  response.setHeader('Content-Type', 'text/plain; charset=utf-8')
  // Vite помещает ресурсы в один каталог. Вложенные пути не нужны.
  if (!type || (!index && !/^assets\/[\w.-]+\.\w+$/.test(file))) {
    response.writeHead(404).end('Файл не найден.')
    return
  }
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Метод не поддерживается.')
    return
  }

  let body: Buffer
  try {
    body = await readFile(join(directory, file))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    if (index) response.writeHead(503).end('Сначала соберите приложение командой npm run build.')
    else response.writeHead(404).end('Файл не найден.')
    return
  }
  response.writeHead(200, {
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': 'no-cache',
  })
  response.end(method === 'HEAD' ? undefined : body)
}
