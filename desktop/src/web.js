// Penyaji frontend dan penerus /api untuk protokol app:// (KNF-15). Hanya memakai Node agar bisa diuji tanpa Electron.
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, relative, sep, isAbsolute } from 'node:path'
import { TOKEN_HEADER } from './backend.js'

export const APP_ORIGIN = 'app://signingpqc'

/**
 * Content Security Policy ketat. `unsafe-inline` hanya untuk style karena Vue memakai atribut style dinamis
 * (posisi kotak spesimen). `wasm-unsafe-eval` untuk dekoder gambar WebAssembly pdf.js. blob: untuk pratinjau
 * spesimen dan berkas PDF di memori.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
}

/** Berkas di dalam `root` untuk `pathname`, atau null bila keluar dari `root` (mis. `..`). */
export function resolveStaticFile(root, pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const rel = decoded === '/' || decoded === '' ? 'index.html' : decoded.replace(/^\/+/, '')
  const file = normalize(join(root, rel))
  const inside = relative(root, file)
  if (inside === '' || inside.startsWith('..') || isAbsolute(inside) || inside.split(sep).includes('..')) return null
  return file
}

export async function serveStatic(root, pathname) {
  const file = resolveStaticFile(root, pathname)
  if (!file) return new Response('Tidak ditemukan', { status: 404, headers: SECURITY_HEADERS })
  try {
    const body = await readFile(file)
    const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
    return new Response(body, { status: 200, headers: { ...SECURITY_HEADERS, 'Content-Type': type } })
  } catch {
    return new Response('Tidak ditemukan', { status: 404, headers: SECURITY_HEADERS })
  }
}

// Header hop-by-hop dan header yang ditentukan ulang oleh fetch.
const DROP_REQUEST = ['host', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'origin', 'referer', 'cookie']
const DROP_RESPONSE = ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive']

/** Meneruskan permintaan /api ke backend dan menambahkan token desktop. Token tidak pernah sampai ke halaman Vue. */
export async function proxyApi(request, { baseUrl, token }) {
  const url = new URL(request.url)
  const headers = new Headers(request.headers)
  for (const name of DROP_REQUEST) headers.delete(name)
  headers.set(TOKEN_HEADER, token)
  const hasBody = !['GET', 'HEAD'].includes(request.method)
  let response
  try {
    response = await fetch(`${baseUrl}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      duplex: hasBody ? 'half' : undefined,
      redirect: 'manual',
    })
  } catch {
    // Sama seperti proxy Vite saat backend mati: frontend menampilkan "Server belum berjalan".
    return new Response(null, { status: 502 })
  }
  const out = new Headers(response.headers)
  for (const name of DROP_RESPONSE) out.delete(name)
  return new Response(request.method === 'HEAD' ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: out,
  })
}

/** Penangan protokol app://signingpqc/: /api/** ke backend, selain itu berkas frontend. */
export function createAppHandler({ frontendDir, backend }) {
  return async (request) => {
    const url = new URL(request.url)
    if (`${url.protocol}//${url.host}` !== APP_ORIGIN) return new Response(null, { status: 404 })
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return proxyApi(request, backend())
    return serveStatic(frontendDir, url.pathname)
  }
}
