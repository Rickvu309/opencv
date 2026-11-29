import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }

export function serveDist() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const raw = normalize(new URL(req.url, 'http://x').pathname).replace(/^(\.\.[/\\])+/, '')
      const path = raw === '/' ? '/index.html' : raw
      try {
        const file = await readFile(join(root, path))
        res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' })
        res.end(file)
      } catch {
        res.writeHead(404)
        res.end('not found')
      }
    })
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }))
  })
}
