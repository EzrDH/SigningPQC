# Pembahasan: Tanda Tangan Hybrid Ditandai "Diubah" oleh Netrust

Tanggal: 2 Desember 2026
Bahan diskusi dengan pembimbing lapangan. Rincian teknis ada di `docs/temuan/T-028-netrust-altered-after-signing-dan-arsip-terpisah.md`.

## 1. Permasalahan

Dokumen yang ditandatangani aplikasi SigningPQC (RSA tampak + ML-DSA tersembunyi) diperiksa di validator daring
Netrust. Hasilnya, tanda tangan RSA ditandai merah: **"Altered after signing"** (dokumen diubah setelah
ditandatangani).

Padahal isi dokumen tidak berubah. Aplikasi kita, pyHanko, dan Adobe sama-sama menyatakan isinya utuh.

Netrust juga menolak *document timestamp* (lapisan B-LTA), sehingga dokumen yang memilikinya paling baik berstatus
kuning di Netrust.

## 2. Cara mencari penyebabnya

Lima berkas uji dibuat dari PDF yang sama, lalu diperiksa di Netrust:

| No | Isi berkas | Hasil di Netrust |
|---|---|---|
| 1 | RSA saja | Hijau |
| 2 | RSA + ML-DSA | Merah |
| 3 | RSA + ML-DSA + data validasi (DSS) | Merah |
| 4 | RSA + ML-DSA dengan kunci ML-DSA lain (kontrol) | Merah |
| 5 | RSA + ML-DSA, tetapi "kotak" ML-DSA tidak dipasang di halaman | Hijau |

Dari tabel ini terlihat bahwa masalahnya bukan pada kunci, sertifikat, atau DSS. Masalah muncul begitu tanda tangan
kedua (ML-DSA) ditambahkan dengan cara yang biasa.

## 3. Akar permasalahan

Setiap tanda tangan di PDF punya dua bagian:

1. **Isi tanda tangan**: data kriptografi dan sertifikat.
2. **Kotak tanda tangan (widget)**: tempat tanda tangan "menempel" di halaman. Untuk tanda tangan tersembunyi,
   ukuran kotaknya 0 x 0 sehingga tidak terlihat, tetapi tetap ada.

Saat tanda tangan ML-DSA ditambahkan, kotaknya didaftarkan ke halaman 1. Akibatnya data halaman 1 ikut ditulis ulang
di bagian akhir berkas.

Netrust memakai aturan: **setiap bagian lama yang ditulis ulang setelah tanda tangan dianggap perubahan**, kecuali
data validasi (DSS). Karena data halaman ditulis ulang, Netrust menganggap dokumen diubah setelah RSA ditandatangani.

Validator lain (Adobe, pyHanko, aplikasi kita) memahami bahwa menambah tanda tangan berikutnya adalah perubahan yang
diizinkan, sehingga tidak mempersoalkannya. **Jadi yang terlalu ketat adalah aturan Netrust, bukan dokumen kita.**

Catatan: berkas yang ditandatangani dua kali di Adobe dan hijau di Netrust ternyata hanya berisi satu tanda tangan
(tanda tangan pertama terbuang saat berkas disimpan ulang), jadi belum bisa dijadikan pembanding.

## 4. Pilihan solusi

| Pilihan | Penjelasan | Kelebihan | Kekurangan |
|---|---|---|---|
| A. Struktur standar | Kotak setiap tanda tangan tetap dipasang di halaman (seperti Adobe, iText, pyHanko) | Sesuai spesifikasi PDF dan praktik umum; ML-DSA tampil di Adobe dan bisa tampil sah sendiri saat Adobe kelak mendukung ML-DSA | RSA merah di Netrust |
| B. Varian berkas 5 | Kotak tanda tangan tersembunyi (ML-DSA dan *document timestamp*) tidak dipasang di halaman | RSA hijau di Netrust; tanda tangan tetap sah dan tetap bisa diverifikasi aplikasi kita | ML-DSA dan *document timestamp* tidak terlihat di Adobe secara permanen; struktur tidak umum |
| C. Pisahkan *document timestamp* | Tanda tangan berhenti di B-LT; *document timestamp* ditambahkan lewat langkah terpisah | Dokumen hasil tanda tangan lebih sederhana; *document timestamp* hanya ditambahkan saat diperlukan | Pengguna perlu satu langkah tambahan untuk B-LTA |

Pilihan C bisa digabung dengan A maupun B.

Pertanyaan yang sempat muncul: apakah pilihan B membuat tanda tangan menjadi "komposit"? **Tidak.** Dokumen tetap
hybrid: dua tanda tangan terpisah, dua sertifikat. Komposit berarti satu tanda tangan dari satu kunci gabungan dalam
satu sertifikat. Pilihan B hanya menyembunyikan tampilan ML-DSA di Adobe.

## 5. Yang diterapkan

1. **Document timestamp dari TSA ML-DSA** (sesuai kebutuhan KF-17). Sebelumnya dari TSA RSA.
2. **Tanda tangan dari aplikasi menghasilkan B-LT**: RSA + ML-DSA, masing-masing dengan stempel waktu, ditambah data
   validasi.
3. **Tombol "Arsipkan (tambah document timestamp)"** di halaman Tandatangani dan Verifikasi, untuk menjadikan dokumen
   B-LTA. Hasilnya disimpan sebagai `nama-arsip.pdf`.
4. **Saklar struktur kotak tanda tangan** (`signingpqc.widget-invisible-di-halaman`):
   - `true` = pilihan A (struktur standar);
   - `false` = pilihan B (varian berkas 5).

   Untuk sementara saklar bernilai `false` (pilihan B) sebagai bahan diskusi. Kedua nilai sudah dicoba dan hasilnya
   sesuai pembahasan di atas.

## 6. Rekomendasi untuk diputuskan bersama pembimbing

- Yang sesuai standar adalah **pilihan A** (saklar `true`). Merah di Netrust dicatat sebagai keterbatasan Netrust,
  sama seperti Adobe yang belum mendukung ML-DSA.
- Pilihan B cukup disediakan sebagai opsi kompatibilitas bila dokumen harus diperiksa lewat Netrust.
- Pilihan C (Arsipkan terpisah) dipertahankan.

Yang perlu diputuskan: saklar bawaan `true` (standar) atau `false` (kompatibel dengan Netrust).

## 7. Penjelasan rinci solusi yang diterapkan saat ini

### 7.1 Gambaran singkat

Saat ini aplikasi berjalan dengan tiga langkah terpisah:

| Langkah | Tombol / API | Hasil | Isi tambahan |
|---|---|---|---|
| Tanda tangan | Tandatangani (`/api/me/sign`) | `nama-ttd.pdf`, level B-LT | RSA tampak + ML-DSA tersembunyi, masing-masing dengan stempel waktu, lalu data validasi (DSS) |
| Arsip | Arsipkan (`/api/me/archive`) | `nama-arsip.pdf`, level B-LTA | DSS terbaru + *document timestamp* dari TSA ML-DSA |
| Perpanjang | Perpanjang keabsahan (`/api/me/renew`) | `nama-diperpanjang.pdf` | DSS terbaru + *document timestamp* baru dari TSA ML-DSA, bila sudah waktunya |

Saklar `signingpqc.widget-invisible-di-halaman` bernilai `false`, artinya kotak tanda tangan yang tersembunyi (ML-DSA
dan *document timestamp*) tidak dipasang di halaman (varian berkas 5).

### 7.2 Alasan

1. **Netrust tidak lagi menandai RSA merah.** Dengan kotak ML-DSA tidak dipasang di halaman, data halaman tidak ditulis
   ulang, sehingga aturan Netrust yang ketat tidak menganggap dokumen diubah.
2. **Document timestamp dipisah dari tanda tangan.** Netrust menolak *document timestamp*, dan *document timestamp*
   baru benar-benar diperlukan saat dokumen akan disimpan jangka panjang. Dokumen hasil tanda tangan cukup B-LT:
   sudah memuat stempel waktu dan data validasi, sehingga tetap bisa dibuktikan sah.
3. **Document timestamp dari TSA ML-DSA** sesuai kebutuhan KF-17. Stempel waktu ML-DSA tetap aman terhadap komputer
   kuantum, sehingga cocok sebagai lapisan pelindung paling luar untuk arsip jangka panjang.
4. **Dibuat dengan saklar** karena varian berkas 5 bukan struktur yang umum. Bila pembimbing memilih struktur standar,
   cukup ubah saklar ke `true` dan jalankan ulang backend, tanpa mengubah kode.

### 7.3 Cara kerja

**a. Saat menandatangani** (setiap tanda tangan ditambahkan sebagai revisi baru di akhir berkas, isi lama tidak diubah):

1. **Revisi 1, tanda tangan RSA (tampak).** Spesimen dipasang di halaman, dokumen ditandatangani dengan kunci RSA, lalu
   diberi stempel waktu dari TSA RSA.
2. **Revisi 2, tanda tangan ML-DSA (tersembunyi).** Dokumen yang sudah berisi RSA ditandatangani lagi dengan kunci
   ML-DSA dan diberi stempel waktu dari TSA ML-DSA. Tanda tangan ini menutup seluruh dokumen, termasuk tanda tangan RSA.
   - Pustaka PDF (PDFBox) secara bawaan memasang kotak tanda tangan ke daftar anotasi halaman 1 (`/Annots`), sehingga
     data halaman 1 ikut ditulis ulang.
   - Karena saklar `false`, aplikasi langsung melepas kotak itu dari halaman sebelum berkas disimpan: kotak dikeluarkan
     dari `/Annots`, tautan kotak ke halaman (`/P`) dihapus, dan halaman ditandai "tidak berubah". Hasilnya, revisi 2
     hanya berisi data tanda tangan ML-DSA dan daftar tanda tangan dokumen (AcroForm), tanpa data halaman.
   - Tanda tangan ML-DSA tetap tercatat di daftar tanda tangan dokumen (AcroForm `/Fields`).
3. **Revisi 3, data validasi (DSS).** Sertifikat dan daftar pencabutan (CRL) kedua rantai, RSA dan ML-DSA, disimpan di
   dalam PDF supaya dokumen tetap bisa diperiksa walaupun CA uji sudah tidak bisa dihubungi. Hasilnya B-LT.

**b. Saat mengarsipkan:**

1. Dokumen diverifikasi dulu. Ditolak bila belum ada tanda tangan, sudah punya *document timestamp* (diarahkan ke
   Perpanjang), atau statusnya tidak SAH.
2. Data validasi diperbarui.
3. *Document timestamp* (`ETSI.RFC3161`) dari TSA ML-DSA ditambahkan. Kotak *document timestamp* juga dilepas dari
   halaman seperti ML-DSA. Hasilnya B-LTA dan disimpan sebagai `nama-arsip.pdf`.

**c. Saat memverifikasi:** aplikasi membaca daftar tanda tangan di AcroForm, bukan anotasi halaman. Karena itu kedua
tanda tangan dan *document timestamp* tetap ditemukan dan diperiksa. Pustaka lain seperti iText dan pyHanko juga
membaca dari AcroForm.

### 7.4 Mengapa ML-DSA tidak tampil di Adobe

1. **Panel Signatures Adobe menampilkan tanda tangan lewat kotaknya di halaman.** Pada varian berkas 5, tanda tangan
   ML-DSA (dan *document timestamp*) tidak punya kotak di halaman mana pun, jadi Adobe tidak menampilkannya. Hal ini
   terlihat pada uji kedua nilai saklar: dengan `true`, ML-DSA muncul di panel; dengan `false`, tidak muncul.
2. **Penyebabnya struktur berkas, bukan algoritma.** Karena itu, kalaupun suatu saat Adobe mendukung ML-DSA, tanda
   tangan ini kemungkinan besar tetap tidak tampil selama kotaknya tidak dipasang di halaman.
3. **Pada struktur standar (`true`), ML-DSA tampil tetapi ditandai tidak sah**, karena Adobe belum mengenal algoritma
   ML-DSA (keterbatasan yang sudah diterima, T-011).
4. **Tidak tampil bukan berarti hilang.** Data tanda tangan ML-DSA tetap ada di PDF, tetap menutup seluruh dokumen, dan
   tetap bisa diverifikasi oleh aplikasi kita (dan pyHanko). Yang hilang hanya tampilannya di Adobe.

Ringkasnya: varian berkas 5 menukar tampilan ML-DSA di Adobe dengan status hijau RSA di Netrust. Pertukaran inilah
yang perlu diputuskan bersama pembimbing (bagian 6).
