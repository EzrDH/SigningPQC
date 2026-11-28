// Uji integrasi: backend asli dijalankan dengan JRE hasil jlink (desktop/sumber, buat dengan `npm run siapkan`).
// Dilewati bila sumber belum disiapkan.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { TOKEN_HEADER, backendCommand, resolveLayout, startBackend } from '../src/backend.js'
import { createAppHandler } from '../src/web.js'

const desktopDir = join(fileURLToPath(new URL('.', import.meta.url)), '..')
const layout = resolveLayout({ packaged: true, resourcesPath: join(desktopDir, 'sumber'), desktopDir })
const ready = existsSync(layout.java) && existsSync(layout.jar) && existsSync(layout.frontendDir)
const dataDir = mkdtempSync(join(tmpdir(), 'signingpqc-desktop-data-'))
const outDir = mkdtempSync(join(tmpdir(), 'signingpqc-desktop-out-'))
const extraArgs = [`--signingpqc.data-dir=${dataDir}`, `--signingpqc.default-output-dir=${outDir}`]
let backend
let handle

/** PDF satu halaman A4 yang sah (xref dihitung). */
function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  const stream = 'BT /F1 18 Tf 72 760 Td (Surat uji SigningPQC desktop) Tj ET'
  objects[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
  let pdf = '%PDF-1.7\n'
  const offsets = []
  objects.forEach((body, i) => {
    offsets.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

before(async () => {
  if (!ready) return
  backend = await startBackend({ java: layout.java, jar: layout.jar, extraArgs, timeoutMs: 240_000 })
  handle = createAppHandler({ frontendDir: layout.frontendDir, backend: () => backend })
})

after(async () => {
  await backend?.stop()
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(outDir, { recursive: true, force: true })
})

test('token tidak ikut di argumen proses', () => {
  const cmd = backendCommand({ java: 'java', jar: 'a.jar', port: 1, token: 'rahasia', parentPid: 2 })
  assert.ok(!cmd.args.some((arg) => arg.includes('rahasia')))
  assert.equal(cmd.env.SIGNINGPQC_DESKTOP_TOKEN, 'rahasia')
  assert.ok(cmd.args.includes('--signingpqc.desktop.parent-pid=2'))
})

test('backend dengan JRE jlink menolak permintaan tanpa token', { skip: !ready }, async () => {
  const direct = await fetch(`${backend.baseUrl}/api/health`)
  assert.equal(direct.status, 403)
  const wrong = await fetch(`${backend.baseUrl}/api/pki`, { headers: { [TOKEN_HEADER]: 'salah' } })
  assert.equal(wrong.status, 403)
})

test('lewat app:// : PKI uji otomatis, tanda tangan hybrid, dan verifikasi', { skip: !ready }, async () => {
  const health = await (await handle(new Request('app://signingpqc/api/health'))).json()
  assert.equal(health.status, 'ok')
  assert.match(health.java, /^25/)

  const pki = await (await handle(new Request('app://signingpqc/api/pki'))).json()
  assert.equal(pki.ready, true)

  const signer = await handle(
    new Request('app://signingpqc/api/pki/signers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commonName: 'Penanda Tangan Uji Desktop', title: 'Uji', unit: 'PKL' }),
    }),
  )
  assert.equal(signer.status, 201, await signer.clone().text())
  const { id } = await signer.json()

  const form = new FormData()
  form.append('file', new Blob([samplePdf()], { type: 'application/pdf' }), 'surat.pdf')
  form.append('signerId', id)
  const signed = await handle(new Request('app://signingpqc/api/sign', { method: 'POST', body: form }))
  assert.equal(signed.status, 200, await signed.clone().text())
  assert.equal(signed.headers.get('content-type'), 'application/pdf')
  const pdf = Buffer.from(await signed.arrayBuffer())
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-')

  const verifyForm = new FormData()
  verifyForm.append('file', new Blob([pdf], { type: 'application/pdf' }), 'surat-ttd.pdf')
  const verify = await (
    await handle(new Request('app://signingpqc/api/verify', { method: 'POST', body: verifyForm }))
  ).json()
  assert.equal(verify.signatures.length, 2)
  assert.ok(verify.signatures.every((s) => s.valid), JSON.stringify(verify.signatures.map((s) => s.message)))
  assert.equal(verify.hybridComplete, true)
  assert.match(verify.signatures[0].signatureAlgorithm, /RSA/i)
  assert.match(verify.signatures[1].signatureAlgorithm, /ML-?DSA/i)

  const crt = await handle(new Request('app://signingpqc/api/pki/ca/rsa-root.crt'))
  assert.equal(crt.status, 200)
})

test('backend berhenti sendiri saat proses induk berakhir', { skip: !ready }, async () => {
  const parent = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 600000)'], { stdio: 'ignore' })
  const dir = mkdtempSync(join(tmpdir(), 'signingpqc-desktop-induk-'))
  const child = await startBackend({
    java: layout.java,
    jar: layout.jar,
    parentPid: parent.pid,
    extraArgs: [`--signingpqc.data-dir=${dir}`, '--signingpqc.pki.auto-setup=false'],
    timeoutMs: 240_000,
  })
  const exited = new Promise((resolve) => child.process.once('exit', resolve))
  parent.kill('SIGKILL')
  const result = await Promise.race([exited.then(() => 'berhenti'), new Promise((r) => setTimeout(() => r('masih jalan'), 20_000))])
  if (result !== 'berhenti') await child.stop()
  rmSync(dir, { recursive: true, force: true })
  assert.equal(result, 'berhenti')
})
