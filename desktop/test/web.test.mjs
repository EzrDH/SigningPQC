import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { CSP, createAppHandler, resolveStaticFile } from '../src/web.js'

const root = mkdtempSync(join(tmpdir(), 'signingpqc-web-'))
mkdirSync(join(root, 'assets'))
writeFileSync(join(root, 'index.html'), '<!doctype html><title>uji</title>')
writeFileSync(join(root, 'assets', 'app.js'), 'console.log(1)')

test('berkas di dalam folder frontend saja', () => {
  assert.equal(resolveStaticFile(root, '/'), join(root, 'index.html'))
  assert.equal(resolveStaticFile(root, '/assets/app.js'), join(root, 'assets', 'app.js'))
  assert.equal(resolveStaticFile(root, '/../rahasia.txt'), null)
  assert.equal(resolveStaticFile(root, '/%2e%2e/rahasia.txt'), null)
  assert.equal(resolveStaticFile(root, '/assets/%2e%2e/%2e%2e/rahasia.txt'), null)
  assert.equal(resolveStaticFile(root, '/%E0%A4%A'), null)
  assert.equal(resolveStaticFile(root, '/a%00b'), null)
})

test('CSP ketat tanpa unsafe-eval dan tanpa sumber luar', () => {
  assert.match(CSP, /default-src 'self'/)
  assert.match(CSP, /object-src 'none'/)
  assert.doesNotMatch(CSP, /'unsafe-eval'/)
  assert.doesNotMatch(CSP, /https?:/)
  assert.doesNotMatch(CSP, /script-src[^;]*unsafe-inline/)
})

test('protokol app:// menyajikan frontend dengan CSP dan menolak asal lain', async () => {
  const handle = createAppHandler({ frontendDir: root, backend: () => null })
  const index = await handle(new Request('app://signingpqc/'))
  assert.equal(index.status, 200)
  assert.equal(index.headers.get('content-type'), 'text/html; charset=utf-8')
  assert.equal(index.headers.get('content-security-policy'), CSP)
  const js = await handle(new Request('app://signingpqc/assets/app.js'))
  assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8')
  assert.equal((await handle(new Request('app://signingpqc/tidak-ada.js'))).status, 404)
  assert.equal((await handle(new Request('app://lain/index.html'))).status, 404)
})

test('backend mati: /api menjawab 502 agar frontend menampilkan "Server belum berjalan"', async () => {
  const handle = createAppHandler({
    frontendDir: root,
    backend: () => ({ baseUrl: 'http://127.0.0.1:9', token: 'x' }),
  })
  assert.equal((await handle(new Request('app://signingpqc/api/health'))).status, 502)
})
