// Menyiapkan isi paket desktop di desktop/sumber/ (KF-39, KNF-11):
//   frontend/  hasil `npm run build` dari frontend Vue
//   backend/   app-server.jar hasil `mvnw package`
//   jre/       JRE minimal hasil jlink dari JDK 25 di JAVA_HOME
// Opsi: --lewati-frontend, --lewati-backend, --lewati-jre untuk memakai hasil sebelumnya.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findServerJar } from '../src/backend.js'

const desktop = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(desktop, '..')
const sumber = join(desktop, 'sumber')
const win = process.platform === 'win32'
const skip = new Set(process.argv.slice(2))

// Didapat dari `jdeps --print-module-deps` pada jar Spring Boot (lihat T-026), ditambah:
// jdk.crypto.ec (kompatibilitas EC), jdk.charsets dan jdk.localedata (teks dan format tanggal), jdk.zipfs.
const MODULES = [
  'java.base',
  'java.compiler',
  'java.desktop',
  'java.instrument',
  'java.management',
  'java.naming',
  'java.net.http',
  'java.prefs',
  'java.scripting',
  'java.security.jgss',
  'java.sql',
  'jdk.jfr',
  'jdk.unsupported',
  'jdk.crypto.ec',
  'jdk.charsets',
  'jdk.localedata',
  'jdk.zipfs',
]

function run(command, args, cwd, { script = false } = {}) {
  console.log(`\n> ${command} ${args.join(' ')}  (${cwd})`)
  // Di Windows, npm dan mvnw.cmd adalah skrip .cmd sehingga perlu shell. jlink dijalankan langsung.
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: win && script })
  if (result.status !== 0) {
    console.error(`\nGagal: ${command} ${args.join(' ')} (kode ${result.status ?? result.error?.message})`)
    process.exit(1)
  }
}

function javaHome() {
  const home = process.env.JAVA_HOME
  if (!home || !existsSync(join(home, 'bin', win ? 'jlink.exe' : 'jlink'))) {
    console.error('JAVA_HOME harus menunjuk ke JDK 25 yang berisi jlink.')
    process.exit(1)
  }
  return home
}

mkdirSync(sumber, { recursive: true })

if (!skip.has('--lewati-frontend')) {
  const frontend = join(repo, 'frontend')
  if (!existsSync(join(frontend, 'node_modules'))) run('npm', ['ci'], frontend, { script: true })
  run('npm', ['run', 'build'], frontend, { script: true })
  rmSync(join(sumber, 'frontend'), { recursive: true, force: true })
  cpSync(join(frontend, 'dist'), join(sumber, 'frontend'), { recursive: true })
}

if (!skip.has('--lewati-backend')) {
  javaHome()
  const backend = join(repo, 'backend')
  const mvn = win ? ['mvnw.cmd', []] : ['sh', ['mvnw']]
  run(mvn[0], [...mvn[1], '-B', '-q', '-DskipTests', 'package'], backend, { script: true })
  const jar = findServerJar(join(backend, 'app-server', 'target'))
  if (!existsSync(jar)) {
    console.error(`Jar backend tidak ditemukan di ${jar}`)
    process.exit(1)
  }
  rmSync(join(sumber, 'backend'), { recursive: true, force: true })
  mkdirSync(join(sumber, 'backend'))
  cpSync(jar, join(sumber, 'backend', 'app-server.jar'))
}

if (!skip.has('--lewati-jre')) {
  const home = javaHome()
  const jre = join(sumber, 'jre')
  rmSync(jre, { recursive: true, force: true })
  run(
    join(home, 'bin', win ? 'jlink.exe' : 'jlink'),
    [
      '--add-modules',
      MODULES.join(','),
      '--include-locales=en,id',
      '--strip-debug',
      '--no-man-pages',
      '--no-header-files',
      '--compress=zip-6',
      '--output',
      jre,
    ],
    desktop,
  )
}

console.log(`\nSelesai. Isi paket ada di ${sumber}`)
