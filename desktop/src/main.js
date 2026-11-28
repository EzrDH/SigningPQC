// Proses utama Electron SigningPQC (KF-39): menjalankan backend Java beserta JRE di port acak 127.0.0.1 dengan token
// sesi acak, menampilkan Vue lewat protokol app://, dan menghentikan backend saat aplikasi ditutup.
import { app, BrowserWindow, Menu, dialog, protocol, session, shell } from 'electron'
import { createWriteStream, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveLayout, startBackend } from './backend.js'
import { APP_ORIGIN, createAppHandler } from './web.js'

const here = dirname(fileURLToPath(import.meta.url))

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

let backend = null
let mainWindow = null
let quitting = false

if (!app.requestSingleInstanceLock()) {
  // Satu backend per folder data: jendela kedua cukup memfokuskan jendela pertama.
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
  app.whenReady().then(main)
}

function openLog() {
  const dir = app.getPath('logs')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'backend.log')
  const stream = createWriteStream(file, { flags: 'w' })
  return { file, write: (chunk) => stream.write(chunk) }
}

function hardenSession(ses) {
  // Halaman Vue tidak butuh kamera, mikrofon, notifikasi, lokasi, dan sejenisnya.
  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'))
  ses.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write')
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: 'SigningPQC',
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      // KNF-15: halaman tidak punya akses Node, berjalan terisolasi dan dalam sandbox.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  })
  win.once('ready-to-show', () => win.show())
  const contents = win.webContents
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${APP_ORIGIN}/`)) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  return win
}

async function main() {
  app.setAppUserModelId('id.pkl.signingpqc')
  if (app.isPackaged) Menu.setApplicationMenu(null)
  hardenSession(session.defaultSession)

  const layout = resolveLayout({
    packaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    desktopDir: join(here, '..'),
  })
  protocol.handle('app', createAppHandler({ frontendDir: layout.frontendDir, backend: () => backend }))

  mainWindow = createWindow()
  mainWindow.on('closed', () => (mainWindow = null))
  await mainWindow.loadFile(join(here, 'memuat.html'))

  const log = openLog()
  try {
    backend = await startBackend({ java: layout.java, jar: layout.jar, log: log.write })
  } catch (error) {
    await mainWindow?.loadFile(join(here, 'memuat.html'), {
      query: { galat: String(error.message ?? error), log: log.file },
    })
    return
  }
  backend.process.on('exit', () => {
    if (quitting) return
    dialog.showErrorBox('SigningPQC', `Backend berhenti tiba-tiba. Lihat log di:\n${log.file}`)
    app.quit()
  })
  await mainWindow?.loadURL(`${APP_ORIGIN}/index.html`)
}

app.on('window-all-closed', () => app.quit())

app.on('before-quit', (event) => {
  if (quitting || !backend) return
  // Tunggu backend berhenti dulu agar tidak ada proses Java yang tertinggal.
  quitting = true
  event.preventDefault()
  backend.stop().finally(() => app.quit())
})
