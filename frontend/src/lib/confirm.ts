import { ApiError } from '../api/client'

/**
 * Apakah galat tanda tangan disebabkan isian konfirmasi (kode TOTP atau passphrase), sehingga pantas ditampilkan
 * di kotak konfirmasi. Galat lain (dokumen ditolak, server) ditampilkan di halaman agar tidak terlihat seperti kode
 * salah (T-025).
 */
export function errorBelongsToConfirmation(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false
  if (e.status === 401 || e.status === 423) return true
  return e.status === 400 && e.message.startsWith('Masukkan')
}
