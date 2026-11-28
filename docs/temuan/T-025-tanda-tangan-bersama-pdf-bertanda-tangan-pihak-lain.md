# T-025: Menandatangani PDF yang sudah ditandatangani pihak lain

| Butir | Isi |
|---|---|
| Tanggal | 28 November 2026 |
| Jenis | Bug |
| Sprint | 3 (sesudah demo, umpan balik uji di laptop) |
| Kebutuhan terkait | KF-12, KF-13, KF-16 (data validasi), TC-01 |
| Lingkungan | Windows 11, browser, aplikasi dari main d9ea108; perbaikan diuji di container Linux, Temurin 25.0.1, PDFBox 3.0.8 |
| Versi kode | ditemukan pada d9ea108, diperbaiki di cabang `tanda-tangan-bersama` |
| Status | Diperbaiki |

## Ringkasan
Menandatangani PDF yang sudah memuat tanda tangan elektronik dari CA sungguhan gagal dengan pesan
"Penerbit tidak dikenal PKI uji: CN=..." di kotak kode authenticator. Penyebabnya, langkah data validasi (DSS)
mencoba menyusun rantai dan CRL untuk semua tanda tangan di dokumen, termasuk milik pihak lain. Sesuai keputusan
pengguna (28 Nov), aplikasi kini mengizinkan tanda tangan bersama: tanda tangan lama dibiarkan utuh, data validasi
hanya untuk tanda tangan PKI uji, dan dokumen tersertifikasi tanpa izin perubahan (DocMDP /P 1) ditolak sebelum
kunci dibuka.

## Langkah
1. Pengguna membuka PDF dari rekan yang sudah ditandatangani dengan TTE sungguhan, menaruh spesimen, lalu menekan
   Tandatangani dan memasukkan kode TOTP. Berkas aslinya tidak disimpan di repositori (AGENTS.md: tidak memakai
   data asli BSrE).
2. Reproduksi di uji otomatis memakai hierarki "CA Luar Uji" buatan sendiri sebagai pengganti CA sungguhan:
   `TandaTanganBersamaTest` (pki-test) dan dua uji baru di `AccountApiTest` (app-server).

## Hasil
Sebelum perbaikan:
- `LtvService.addValidationData` melempar "Penerbit tidak dikenal PKI uji: C=ID,O=CA Luar Uji,CN=CA Antara Uji RSA".
- Galat muncul sesudah kunci dibuka dan RSA serta ML-DSA sudah ditandatangani, sehingga kode TOTP terpakai.
- Frontend menampilkan semua galat di kotak kode, sehingga terlihat seolah-olah kodenya salah.

Sesudah perbaikan:
- PDF bertanda tangan "Rekan Luar Uji" ditandatangani dari aplikasi (200). Verifikasi menunjukkan tiga tanda
  tangan, semuanya utuh secara kriptografis, dan pasangan hybrid lengkap. Tanda tangan rekan tidak diberi VRI di DSS.
- Dokumen yang hanya punya tanda tangan pihak lain ditolak saat menambah data validasi ("Dokumen tidak memiliki
  tanda tangan dari PKI uji ...").
- Dokumen tersertifikasi /P 1 ditolak 409 "Dokumen ini dikunci oleh penanda tangan sebelumnya ..." sebelum kunci
  dibuka (uji memakai kode salah dan tetap mendapat 409, bukan 401). Dokumen tersertifikasi /P 2 bisa ditandatangani.
- Galat yang bukan soal kode (409, 422, galat server) kini menutup kotak konfirmasi dan tampil di halaman sebagai
  "Tanda tangan gagal: ...". Kotak konfirmasi hanya menampilkan galat 401, 423, dan "Masukkan ...".
- Seluruh uji lulus: backend 167 (signer-core 7, pki-test 79, app-server 81), frontend 69 Vitest.

## Analisis
- Tanda tangan bersama adalah alur TTE yang umum (misalnya paraf lalu pejabat). Tanda tangan sebelumnya tetap sah
  karena aplikasi menambah revisi secara incremental dan tidak mengubah byte yang sudah ditandatangani.
- Aplikasi bekerja offline dengan PKI uji, jadi tidak bisa mengambil CRL atau OCSP untuk CA lain. Data validasi
  untuk tanda tangan pihak lain tetap menjadi tanggung jawab penerbitnya. Di halaman Verifikasi aplikasi, tanda
  tangan itu tampil "tidak dapat dibuktikan" karena penerbitnya bukan jangkar kepercayaan PKI uji (T-017).
- `UnknownIssuerException` membedakan "penerbit tidak dikenal" dari galat lain, misalnya CRL yang gagal dibuat,
  sehingga hanya kasus itu yang dilewati.
- DocMDP /P 1 berarti tidak boleh ada perubahan apa pun. Menambah tanda tangan akan membuat sertifikasi itu batal,
  jadi lebih baik ditolak. /P 2 dan /P 3 mengizinkan tanda tangan tambahan. DSS dan document timestamp juga
  diizinkan menurut ISO 32000-2.

## Tindak lanjut
- Pengguna bisa mencoba ulang PDF dari rekannya di laptop sesudah cabang ini digabung, lalu memeriksa di Adobe
  bahwa tanda tangan rekan tetap sah. Tangkapan layar yang memuat data pribadi atau data BSrE tidak disimpan di repo.
- Sprint 5: masukkan skenario tanda tangan bersama ke laporan pengujian (variasi TC-01).
