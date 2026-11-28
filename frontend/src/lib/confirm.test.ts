import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { errorBelongsToConfirmation } from './confirm'

describe('errorBelongsToConfirmation', () => {
  it('galat kode atau passphrase tetap di kotak konfirmasi', () => {
    expect(errorBelongsToConfirmation(new ApiError(401, 'Konfirmasi tidak cocok'))).toBe(true)
    expect(errorBelongsToConfirmation(new ApiError(423, 'Terlalu banyak percobaan. Coba lagi dalam 5 menit.'))).toBe(true)
    expect(errorBelongsToConfirmation(new ApiError(400, 'Masukkan kode dari authenticator'))).toBe(true)
  })
  it('galat dokumen atau server ditampilkan di halaman, bukan sebagai kode salah (T-025)', () => {
    expect(errorBelongsToConfirmation(new ApiError(409, 'Dokumen ini dikunci oleh penanda tangan sebelumnya'))).toBe(false)
    expect(errorBelongsToConfirmation(new ApiError(422, 'Penerbit tidak dikenal PKI uji: CN=CA Luar'))).toBe(false)
    expect(errorBelongsToConfirmation(new ApiError(400, 'Kotak tanda tangan keluar dari halaman'))).toBe(false)
    expect(errorBelongsToConfirmation(new ApiError(0, 'Server belum berjalan'))).toBe(false)
    expect(errorBelongsToConfirmation(new Error('lain'))).toBe(false)
  })
})
