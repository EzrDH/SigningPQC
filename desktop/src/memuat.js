// Halaman tunggu saat backend Java dijalankan; menampilkan galat bila gagal (query `galat` dan `log`).
const params = new URLSearchParams(location.search)
const galat = params.get('galat')
if (galat) {
  document.getElementById('memuat').hidden = true
  document.getElementById('galat').hidden = false
  document.getElementById('pesan').textContent = galat
  document.getElementById('log').textContent = params.get('log') ?? '-'
}
