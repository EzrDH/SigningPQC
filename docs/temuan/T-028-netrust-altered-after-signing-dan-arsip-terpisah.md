# T-028: Netrust "Altered after signing" pada tanda tangan hybrid; B-LT jadi bawaan dan document timestamp TSA ML-DSA jadi langkah Arsipkan

| Butir | Isi |
|---|---|
| Tanggal | 2 Des 2026 |
| Jenis | Temuan kompatibilitas dan perubahan perilaku |
| Sprint | 4 |
| Kebutuhan terkait | KF-17, KF-22, KF-28, KNF-05, TC-05 |
| Lingkungan | Windows 11, JDK 25, Bouncy Castle 1.87, PDFBox 3.0.8; validator daring Netrust (pemeriksaan di browser); Adobe Acrobat Reader sebagai pembanding |
| Versi kode | cabang `pratinjau-hasil-ttd` di atas `2cfbbf6` (perubahan belum di-commit) |
| Status | Keterbatasan Netrust diterima; perilaku aplikasi diubah |

## Ringkasan

Validator Netrust menandai tanda tangan RSA pada dokumen hybrid "Altered after signing" (merah), walaupun validator
aplikasi, pyHanko, dan Adobe menyatakan isi tidak berubah. Penyebabnya aturan Netrust yang menganggap setiap objek lama
yang ditulis ulang setelah tanda tangan sebagai perubahan, kecuali objek DSS dan katalog; penambahan widget ML-DSA (dan
widget document timestamp) ke /Annots halaman 1 menulis ulang objek halaman itu. Struktur standar dipertahankan. Tanda
tangan dari aplikasi kini berhenti di PAdES B-LT, dan document timestamp (dari TSA ML-DSA sesuai KF-17; sebelumnya TSA
RSA G1) menjadi langkah terpisah "Arsipkan".

## Langkah

1. Buat lima berkas uji di `%USERPROFILE%\output-signing\uji-netrust` dari PDF yang sama:
   1. `1-rsa-saja.pdf`: RSA visible saja.
   2. `2-rsa-mldsa-tanpa-timestamp.pdf`: RSA visible + ML-DSA invisible, tanpa timestamp.
   3. `3-rsa-mldsa-dss-tanpa-doctimestamp.pdf`: seperti 2 ditambah DSS (B-LT tanpa document timestamp).
   4. `4-kontrol-rsa-mldsa-tanpa-perbaikan.pdf`: kontrol dengan kunci ML-DSA sementara, struktur standar.
   5. `5-perbaikan-rsa-mldsa.pdf`: seperti 4, tetapi widget ML-DSA tidak dimasukkan ke /Annots halaman.
2. Unggah tiap berkas ke validator Netrust; bandingkan dengan panel Signatures Adobe dan `/api/verify`.
3. Bandingkan objek PDF tiap revisi inkremental untuk melihat objek lama yang ditulis ulang.

## Hasil

| Berkas | Netrust (tanda tangan RSA) | Catatan |
|---|---|---|
| 1 RSA saja | Hijau | Tidak ada revisi sesudah tanda tangan |
| 2 RSA + ML-DSA tanpa timestamp | Merah "Altered after signing" | Revisi ML-DSA menulis ulang objek 3 (halaman 1) |
| 3 dengan DSS | Merah | Sama dengan 2; DSS sendiri tidak dipersoalkan |
| 4 kontrol kunci ML-DSA sementara | Merah | Bukan masalah kunci atau sertifikat |
| 5 widget dihapus dari /Annots | Hijau | Tetapi ML-DSA tidak tampil di panel Signatures Adobe |

- Objek 3 adalah halaman 1. PDFBox `addSignature` menambahkan widget tanda tangan baru ke /Annots halaman tersebut,
  sehingga objek halaman ikut ditulis di revisi baru. Hal yang sama terjadi saat widget document timestamp ditambahkan.
- Netrust juga menolak document timestamp `ETSI.RFC3161` ("embedded content instead of detached"), sehingga dokumen
  B-LTA paling baik kuning di Netrust.
- Validator aplikasi, pyHanko (T-021), dan Adobe (T-024) tetap menyatakan isi tidak berubah untuk dokumen hybrid.
- Pembanding dari pengguna (2 Des): `testing_sign.pdf`, "ditandatangani dua kali dengan Adobe", hijau di Netrust.
  Pemeriksaan struktur: berkas linearized dengan satu revisi saja, AcroForm `/Fields` berisi satu field (`Signature2`),
  satu `/Type /Sig` (`adbe.pkcs7.detached`) dengan ByteRange `0 287440 296922 61114` yang menutup seluruh berkas
  (358.036 byte). Tanda tangan pertama tidak ada lagi (kemungkinan berkas disimpan ulang penuh/"Save As" sebelum tanda
  tangan kedua), jadi berkas ini belum menguji dua tanda tangan inkremental. Uji ulang: tanda tangan kedua di Adobe
  pada berkas yang sudah bertanda tangan (penyimpanan inkremental), pastikan panel Signatures menampilkan dua tanda
  tangan, lalu unggah ke Netrust.

## Analisis

- Menambah widget ke /Annots halaman adalah cara umum menambah tanda tangan berikutnya di revisi inkremental (PAdES,
  ETSI EN 319 142-1, mengizinkan tanda tangan tambahan beserta anotasinya). Aturan Netrust yang hanya mengecualikan DSS
  dan katalog terlalu ketat untuk dokumen bertanda tangan ganda, jadi merah di Netrust adalah keterbatasan validator
  itu, bukan perubahan isi.
- Pilihan berkas 5 (widget di luar /Annots) membuat Netrust hijau tetapi menyembunyikan ML-DSA dari Adobe dan
  menyimpang dari struktur umum field tanda tangan; tidak dipakai.
- Netrust juga menolak document timestamp, dan document timestamp baru diperlukan saat dokumen diarsipkan jangka
  panjang. Karena itu document timestamp dipisah dari tanda tangan. Dokumen hasil tanda tangan tetap memuat DSS (B-LT)
  dan tetap sah di validator aplikasi.
- KF-17 meminta document timestamp dari TSA ML-DSA; sebelumnya aplikasi memakai TSA RSA G1. Kini semua document
  timestamp baru (arsip, `/api/sign?level=B-LTA`, perpanjangan) memakai TSA ML-DSA dengan profil SHA-512.

## Perubahan

- `SigningService.signHybrid(pdf, pair, record, visible)`: RSA + ML-DSA dengan signature timestamp, lalu DSS; tanpa
  document timestamp (B-LT). Baru `addDocumentTimestamp` (TSA `mldsa`, `TsaService.profile`) dan `archive` (DSS
  diperbarui, lalu document timestamp).
- `DocumentController`: `level=B-LTA` memakai `signing.addDocumentTimestamp` (TSA ML-DSA).
- `MeDocumentController`: `POST /api/me/archive` (multipart `file`), menyimpan `<nama>-arsip.pdf`, riwayat "Diarsipkan",
  log aktivitas "Mengarsipkan". Ditolak 409 bila belum ditandatangani, sudah punya document timestamp (diarahkan ke
  Perpanjang), atau status bukan SAH.
- Frontend: `describeResult` punya `canArchive` (SAH dan tanpa lapisan DOCUMENT_TIMESTAMP); Perpanjang disembunyikan
  selama dokumen belum diarsipkan (`canRenew = renewalRecommended && !canArchive`). Tombol "Arsipkan (tambah document
  timestamp)" di halaman Tandatangani (setelah tanda tangan) dan Verifikasi; hasil arsip menjadi dokumen yang tampil.
- Uji baru/diubah: JUnit `tandaTanganVisibleTersimpan` (lapisan terakhir DATA_VALIDASI/LT, tanpa document timestamp),
  `arsipkanMenambahDocumentTimestampTsaMlDsa`, `arsipDitolakBilaSudahAdaDocumentTimestamp`,
  `arsipDitolakBilaBelumDitandatangani`, `RestApiTest.alurLengkapSampaiPqc` (B-LTA bertanda tangan ML-DSA); Vitest
  `status.test.ts` (kasus arsip dan perpanjang).

## Varian berkas 5 diterapkan sementara (2 Des 2026, 10.19 WIB)

Keputusan pengguna setelah diskusi: varian berkas 5 menjadi bawaan untuk sementara, sebagai bahan diskusi dengan
pembimbing lapangan. Dibuat dengan saklar agar mudah dikembalikan.

- Saklar: `signingpqc.widget-invisible-di-halaman` di `application.properties`. `false` (bawaan sekarang) = varian
  berkas 5; `true` = struktur standar. Untuk kembali cukup ubah ke `true` dan jalankan ulang backend.
- Implementasi: `signer-core` `WidgetHalaman.lepasWidgetDariHalaman` dipanggil sesudah `addSignature` untuk tanda
  tangan invisible (`PadesSigner(boolean)`: ML-DSA, dan RSA bila Pengaturan "tidak tampak") dan document timestamp
  (`DocumentTimestamper.add(..., widgetOnPage)`, juga lewat `LtvService.addDocumentTimestamp/renew`). Widget field
  baru dilepas dari /Annots setiap halaman (kunci /Annots dihapus bila kosong dan sebelumnya tidak ada), /P widget
  dihapus, status pembaruan halaman dikembalikan sehingga objek halaman tidak ditulis di revisi baru. Field tetap di
  AcroForm /Fields. Tanda tangan visible (RSA dengan spesimen) tidak berubah. Pustaka bawaannya tetap struktur standar;
  app-server meneruskan saklar ke `SigningService` (tanda tangan, arsip, perpanjangan) dan `LtvController`.
- Uji: `WidgetHalamanTest` (signer-core, 3): setelah RSA visible + ML-DSA invisible hanya 1 widget di /Annots, objek
  halaman tidak muncul di revisi ML-DSA, kedua tanda tangan sah dan ML-DSA menutup seluruh dokumen; pembanding struktur
  standar (2 widget, objek halaman ditulis ulang); halaman tanpa /Annots tetap tanpa /Annots. `AccountApiTest`:
  tanda tangan visible menyisakan 1 widget, mode invisible 0 widget, arsip tetap 1 widget dan tidak menulis ulang objek
  halaman.
- Untung rugi: Netrust tidak lagi menandai RSA "Altered after signing"; ML-DSA dan document timestamp tidak tampil di
  panel Signatures Adobe (dan karena penyebabnya struktural, kemungkinan tetap tidak tampil walaupun Adobe kelak
  mendukung ML-DSA); banner Adobe tetap menyatakan ada tanda tangan tidak sah bila Adobe masih membaca field ML-DSA
  dari AcroForm (perlu dicek); document timestamp tetap paling baik kuning di Netrust. Aplikasi kita (dan secara
  rancangan iText serta pyHanko) tetap menemukan dan memverifikasi kedua tanda tangan karena membaca AcroForm.

## Hasil uji otomatis

- `cd backend; .\mvnw.cmd -pl app-server -am test`: 89 lulus (signer-core 7, pki-test 79, total 175; JDK 25)
- Setelah varian berkas 5: `cd backend; .\mvnw.cmd test`: signer-core 10, pki-test 79, app-server 89, total 178 lulus.
- `cd frontend; npm test`: 90 lulus (14 berkas); `npm run build` lulus.

## Tindak lanjut

- Pengguna mencoba tombol Arsipkan di `npm run dev`, lalu memeriksa hasil `-arsip.pdf` di Adobe (harap "LTV enabled";
  ML-DSA tetap tidak dikenal, T-011) dan Netrust (harap kuning karena document timestamp). Tangkapan layar ke
  `docs/temuan/img/T-028-*.png`.
- Laporan akhir: cantumkan Netrust sebagai validator yang terlalu ketat untuk tanda tangan ganda, dengan tabel di atas.
