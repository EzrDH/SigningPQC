// Menjalankan dan menghentikan backend Java (KF-39). Modul ini hanya memakai Node, tanpa Electron, agar bisa diuji
// dengan `node --test`.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'

/** Header yang wajib dibawa setiap permintaan /api dalam mode desktop (lihat DesktopTokenFilter di backend). */
export const TOKEN_HEADER = 'X-SigningPQC-Desktop'

/** Alamat CRL tetap seperti mode web, agar sertifikat dari mode web dan desktop memakai alamat yang sama. */
export const CRL_BASE_URL = 'http://127.0.0.1:8085/api/pki/crl/'

/** Token acak per sesi aplikasi (256 bit). */
export function newToken() {
  return randomBytes(32).toString('base64url')
}

/** Port TCP kosong di 127.0.0.1, dipilih oleh sistem operasi. */
export function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen({ host: '127.0.0.1', port: 0 }, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

/**
 * Lokasi berkas yang dibutuhkan. Dalam paket: `resources/{frontend,backend,jre}`. Saat pengembangan: `desktop/sumber`
 * hasil `npm run siapkan` bila ada, selain itu langsung dari `frontend/dist`, `backend/app-server/target`, dan JDK
 * di `JAVA_HOME`.
 */
export function resolveLayout({ packaged, resourcesPath, desktopDir, platform = process.platform, env = process.env }) {
  const exe = platform === 'win32' ? 'java.exe' : 'java'
  if (packaged) {
    return {
      frontendDir: join(resourcesPath, 'frontend'),
      jar: join(resourcesPath, 'backend', 'app-server.jar'),
      java: join(resourcesPath, 'jre', 'bin', exe),
    }
  }
  const sumber = join(desktopDir, 'sumber')
  const repo = join(desktopDir, '..')
  const target = join(repo, 'backend', 'app-server', 'target')
  const bundledJava = join(sumber, 'jre', 'bin', exe)
  return {
    frontendDir: existsSync(join(sumber, 'frontend')) ? join(sumber, 'frontend') : join(repo, 'frontend', 'dist'),
    jar: existsSync(join(sumber, 'backend', 'app-server.jar'))
      ? join(sumber, 'backend', 'app-server.jar')
      : findServerJar(target),
    java: existsSync(bundledJava) ? bundledJava : env.JAVA_HOME ? join(env.JAVA_HOME, 'bin', exe) : exe,
  }
}

/** Jar Spring Boot hasil `mvnw package` (bukan `.jar.original`). */
export function findServerJar(targetDir) {
  if (!existsSync(targetDir)) return join(targetDir, 'app-server.jar')
  const jar = readdirSync(targetDir).find((name) => /^app-server-.*\.jar$/.test(name))
  return join(targetDir, jar ?? 'app-server.jar')
}

/**
 * Argumen dan environment untuk menjalankan backend. Token lewat environment (bukan argumen) agar tidak terlihat di
 * daftar proses; Spring membaca `SIGNINGPQC_DESKTOP_TOKEN` sebagai `signingpqc.desktop.token`.
 */
export function backendCommand({ java, jar, port, token, parentPid, extraArgs = [], env = process.env }) {
  return {
    command: java,
    args: [
      '-Dfile.encoding=UTF-8',
      '-jar',
      jar,
      `--server.port=${port}`,
      `--signingpqc.desktop.parent-pid=${parentPid}`,
      `--signingpqc.crl-base-url=${CRL_BASE_URL}`,
      ...extraArgs,
    ],
    env: { ...env, SIGNINGPQC_DESKTOP_TOKEN: token },
  }
}

/** Menunggu `/api/health` menjawab "ok". Gagal bila waktu habis atau `stopped()` bernilai benar. */
export async function waitForHealth({ baseUrl, token, timeoutMs = 180_000, intervalMs = 500, stopped = () => false }) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (stopped()) throw new Error('Backend berhenti sebelum siap')
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        headers: { [TOKEN_HEADER]: token },
        signal: AbortSignal.timeout(2_000),
      })
      if (response.ok && (await response.json()).status === 'ok') return
    } catch {
      // belum mendengarkan
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`Backend belum siap setelah ${Math.round(timeoutMs / 1000)} detik`)
}

/**
 * Menjalankan backend dan menunggu sampai siap. `log` menerima keluaran backend (stdout dan stderr). `extraArgs`
 * ditambahkan ke argumen Spring Boot (dipakai uji, misalnya folder data sementara).
 * Mengembalikan `{ baseUrl, token, port, process, stop }`.
 */
export async function startBackend({ java, jar, log, parentPid = process.pid, extraArgs = [], timeoutMs }) {
  if (!existsSync(jar)) throw new Error(`Jar backend tidak ditemukan: ${jar}`)
  const port = await findFreePort()
  const token = newToken()
  const { command, args, env } = backendCommand({ java, jar, port, token, parentPid, extraArgs })
  const child = spawn(command, args, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let exited = false
  let spawnError = null
  child.on('error', (error) => {
    spawnError = error
    exited = true
  })
  child.on('exit', (code, signal) => {
    exited = true
    log?.(`\n[desktop] backend berhenti (kode ${code ?? '-'}, sinyal ${signal ?? '-'})\n`)
  })
  child.stdout.on('data', (chunk) => log?.(chunk))
  child.stderr.on('data', (chunk) => log?.(chunk))

  const baseUrl = `http://127.0.0.1:${port}`
  const stop = () => stopProcess(child)
  try {
    await waitForHealth({ baseUrl, token, timeoutMs, stopped: () => exited })
  } catch (error) {
    await stop()
    if (spawnError) throw new Error(`Java tidak bisa dijalankan (${java}): ${spawnError.message}`)
    throw error
  }
  return { baseUrl, token, port, process: child, stop }
}

/** Menghentikan proses: sinyal biasa dulu, lalu paksa setelah `graceMs`. */
export function stopProcess(child, graceMs = 5_000) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return resolve()
    const timer = setTimeout(() => child.kill('SIGKILL'), graceMs)
    child.once('exit', () => {
      clearTimeout(timer)
      resolve()
    })
    child.kill()
  })
}
