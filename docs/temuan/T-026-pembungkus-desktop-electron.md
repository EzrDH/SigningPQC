# T-026: Pembungkus desktop Electron dengan backend Java dan JRE hasil jlink

| Butir | Isi |
|---|---|
| Tanggal | 28 November 2026 |
| Jenis | Pengujian |
| Sprint | 4 |
| Kebutuhan terkait | KF-39, KNF-11, KNF-14, KNF-15 (KF-36 installer disiapkan, belum diuji) |
| Lingkungan | Container Linux x64: OpenJDK 25.0.5 (jlink), Node 22.23, Electron 45.5.0, electron-builder 26.18.0, Chrome for Testing 158 (headless, pengganti jendela Electron) |
| Versi kode | dasar main 9dd8d2d, cabang `sprint4-electron` |
| Status | Lulus di container; uji jendela Electron dan paket di Windows menyusul |

## Ringkasan
Folder baru `desktop/` membungkus aplikasi menjadi aplikasi desktop Electron. Saat dibuka, Electron menjalankan
backend Spring Boot dengan JRE minimal hasil jlink (62 MB) di port acak 127.0.0.1, dengan token sesi acak, lalu
menampilkan Vue lewat protokol `app://signingpqc`. Saat ditutup, backend ikut berhenti; bila Electron mati paksa,
backend berhenti sendiri karena memantau PID Electron. Uji di container lulus, termasuk alur daftar, pratinjau PDF,
dan tanda tangan hybrid lewat jalur yang sama dengan Electron.

## Rancangan

| Bagian | Isi |
|---|---|
| Proses utama (`desktop/src/main.js`) | Satu instans saja (folder data dipakai bersama). Jendela tunggu `memuat.html` selama backend menyiapkan PKI uji, lalu memuat `app://signingpqc/index.html`. Bila backend gagal, jendela menampilkan pesan dan lokasi log. |
| Backend (`desktop/src/backend.js`) | Port kosong dipilih sistem operasi, token 256 bit (`randomBytes(32)`), menunggu `/api/health` (batas 180 detik). Token dikirim lewat environment `SIGNINGPQC_DESKTOP_TOKEN`, tidak lewat argumen, agar tidak terlihat di daftar proses. Log backend ke `%APPDATA%\SigningPQC\logs\backend.log`. |
| Protokol `app://` (`desktop/src/web.js`) | Menyajikan hasil build Vue dan meneruskan `/api/**` ke backend sambil menambahkan header `X-SigningPQC-Desktop`. Token tidak pernah sampai ke halaman Vue. Frontend tidak perlu diubah karena alamat `/api` tetap relatif. |
| Backend mode desktop | `DesktopTokenFilter`: bila `signingpqc.desktop.token` diisi, `/api/**` tanpa token yang cocok dijawab 403. `ParentProcessWatcher`: bila `signingpqc.desktop.parent-pid` diisi, backend berhenti saat proses itu berakhir. Keduanya tidak aktif dalam mode web lokal. |
| Keamanan jendela (KNF-15) | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, tanpa preload. Navigasi ke luar `app://signingpqc` diblokir, tautan http(s) dibuka di browser sistem, `<webview>` ditolak, semua izin (kamera, notifikasi, dan lain-lain) ditolak. |
| CSP | `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. `unsafe-inline` hanya untuk style (atribut style dinamis kotak spesimen); tidak ada `unsafe-eval` dan tidak ada sumber luar. |
| Alamat CRL | Tetap `http://127.0.0.1:8085/api/pki/crl/` seperti mode web, agar sertifikat dari kedua mode sama walau port desktop acak. |
| Folder data | Sama dengan mode web (`%USERPROFILE%\SigningPQC-uji`), jadi akun dari mode web tetap bisa dipakai. Jangan jalankan mode web dan desktop bersamaan. |
| JRE (`desktop/scripts/siapkan.mjs`) | Modul dari `jdeps --print-module-deps` pada jar Spring Boot: `java.base, java.compiler, java.desktop, java.instrument, java.management, java.naming, java.net.http, java.prefs, java.scripting, java.security.jgss, java.sql, jdk.jfr, jdk.unsupported`, ditambah `jdk.crypto.ec, jdk.charsets, jdk.localedata` (locale en dan id), `jdk.zipfs`. Opsi `--strip-debug --no-man-pages --no-header-files --compress=zip-6`. |

## Langkah
1. Siapkan JDK 25 (`JAVA_HOME`) dan Node 22.
2. `cd desktop`, `npm install`, `npm run siapkan`: build Vue, `mvnw package`, dan jlink ke `desktop/sumber/`.
3. `npm test`: delapan uji Node. Uji integrasi menjalankan jar backend dengan JRE hasil jlink dan folder data sementara.
4. Uji tampilan: server HTTP kecil memakai penangan `app://` yang sama (`createAppHandler`), lalu Chrome headless
   membuka aplikasi, mendaftar akun (kode TOTP dihitung skrip), membuka PDF, dan menandatangani. Pelanggaran CSP
   dicatat lewat event `securitypolicyviolation`.
5. `cd backend`, `mvnw -pl app-server -am test`.

## Hasil

| Uji | Hasil |
|---|---|
| Backend dengan JRE jlink: start dan PKI uji otomatis | Lulus (seluruh `npm test`, dua kali menjalankan backend, selesai dalam 35 detik) |
| Permintaan langsung ke port backend tanpa token atau token salah | 403 `Akses hanya dari aplikasi desktop SigningPQC` |
| Lewat `app://`: health (Java 25), status PKI, terbitkan penanda tangan, tanda tangan hybrid multipart, verifikasi | Lulus: dua tanda tangan (RSA, ML-DSA) sah, `hybridComplete` benar, unduh `.crt` 200 |
| Proses induk dimatikan paksa (`SIGKILL`) | Backend berhenti sendiri dalam batas 20 detik |
| Path traversal (`/../`, `%2e%2e`, byte nol, encoding rusak) | Ditolak 404 |
| Backend mati | `/api` dijawab 502 sehingga Vue menampilkan "Server belum berjalan" |
| Chrome headless dengan CSP: halaman masuk, pratinjau PDF (pdf.js dan worker), tanda tangan dengan TOTP | Lulus, tanpa pelanggaran CSP dan tanpa galat konsol, berkas `surat-ttd.pdf` tersimpan |
| JUnit app-server (termasuk `DesktopTokenFilterTest`, 4 uji) | 85 uji lulus |
| Ukuran isi paket | JRE 62 MB, jar backend 33 MB, frontend 2,3 MB, ditambah runtime Electron (diukur saat build Windows) |

![Pratinjau PDF dengan CSP](img/T-026-01-pratinjau-pdf-dengan-csp.png)

![Tanda tangan lewat penerus app://](img/T-026-02-tanda-tangan-lewat-proxy.png)

## Analisis
- Penerus `app://` membuat frontend tidak perlu tahu port maupun token, sehingga kode Vue tetap sama untuk mode web
  dan desktop. Program lain di komputer yang sama (termasuk halaman web yang mencoba `fetch` ke 127.0.0.1) tidak
  bisa memakai REST lokal karena tidak punya token.
- Binary Electron tidak bisa diunduh di container (GitHub diblokir proxy), jadi jendela Electron sendiri, protokol
  `app://` di Electron, dan electron-builder belum dijalankan. Bagian yang bergantung pada Electron sengaja dibuat
  tipis; logika port, token, penerus, CSP, dan penghentian ada di modul Node yang sudah diuji.
- JRE dibuat oleh jlink dari JDK di komputer yang membangun, sehingga paket Windows harus dibangun di Windows.

## Tindak lanjut
- Sprint 4: jalankan `npm start` dan `npm run dist` di Windows, uji `dist\win-unpacked\SigningPQC.exe` di laptop
  tanpa Java (KNF-11), dan pastikan tidak ada `java.exe` tertinggal setelah aplikasi ditutup atau dimatikan dari
  Task Manager.
- Sprint 4: pemilih folder bawaan Windows untuk folder keluaran (sekarang masih kotak teks).
- Sprint 5 (KF-36): `npm run dist:installer` untuk installer NSIS dan ikon aplikasi.
