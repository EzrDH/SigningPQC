# T-029: Token desktop bisa dilewati dengan alamat yang dinormalkan Spring

| Butir | Isi |
|---|---|
| Tanggal | 2 Des 2026 |
| Jenis | Temuan keamanan |
| Sprint | 4 |
| Kebutuhan terkait | KF-39, KNF-06 |
| Lingkungan | Windows 11, JDK 25, Spring Boot 4.2 (Tomcat), Electron 45 |
| Versi kode | cabang `sprint4-electron` di atas `60cd86e` |
| Status | Diperbaiki |

## Ringkasan

Pada mode desktop, `DesktopTokenFilter` hanya memeriksa token bila alamat mentah diawali `/api/`. Spring menormalkan
alamat sebelum mencocokkan rute, sehingga `/api;x/health` lolos tanpa token dan tetap sampai ke API (HTTP 200).
Filter kini gagal tertutup: saat token aktif, semua permintaan wajib membawa token.

## Langkah

1. Pemeriksaan keamanan otomatis setelah push menandai `shouldNotFilter` yang memakai
   `request.getRequestURI().startsWith("/api/")`.
2. Uji baru `DesktopTokenFilterTest.alamatTerselubungTanpaTokenDitolak` meminta tanpa token ke `/api;x/health`,
   `/%61pi/health`, `/api/%68ealth`, `//api/health`, `/api/./health`, `/API/health`, `/`, `/index.html`, `/error`
   dan mengharapkan 403.
3. `cd backend; .\mvnw.cmd -pl app-server -am test -Dtest=DesktopTokenFilterTest -Dsurefire.failIfNoSpecifiedTests=false`
   sebelum dan sesudah perbaikan.

## Hasil

- Sebelum perbaikan: gagal pada alamat pertama, `/api;x/health -> 200` dengan isi health lengkap. Celah terbukti.
- Sesudah perbaikan (`shouldNotFilter` hanya `token == null`): kelima uji filter lulus.
- Seluruh backend: signer-core 7, pki-test 79, app-server 86 lulus (JDK 25).

## Analisis

- Tomcat memberi `getRequestURI()` mentah (`/api;x/health`), sedangkan Spring MVC membuang parameter jalur `;x` saat
  mencocokkan rute. Pengecualian berdasarkan awalan alamat mentah karena itu tidak bisa dipercaya.
- Dampak: program lain di komputer yang sama bisa memanggil REST desktop tanpa token. Risiko terbatas karena backend
  hanya mendengar di 127.0.0.1 pada port acak dan tanda tangan tetap memerlukan passphrase/TOTP; mode web (token
  kosong) tidak terdampak.
- Gagal tertutup aman untuk desktop: backend hanya melayani API, frontend disajikan Electron lewat `app://`, dan
  semua permintaan Electron (termasuk pemeriksaan `/api/health`) sudah membawa header `X-SigningPQC-Desktop`.

## Tindak lanjut

- Bangun ulang aplikasi desktop (`cd desktop; npm run dist`) dan jalankan `npm test`.
- Merge bersama PR #5.
