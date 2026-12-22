import { describe, expect, it } from 'vitest'
import { PELAN, SkemaProduk, hargaSen, labelProduk } from '../src/index.ts'

describe('katalog pelan', () => {
  it('harga Cikgu Plus', () => {
    expect(hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' })).toBe(1490)
    expect(hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 1 })).toBe(1490)
    expect(hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 3 })).toBe(3990)
    expect(hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 12 })).toBe(13900)
  })
  it('harga Ibu Bapa Plus dan pek', () => {
    expect(hargaSen({ jenis: 'pelan', pelan: 'ibu_bapa_plus', cara: 'auto' })).toBe(1990)
    expect(hargaSen({ jenis: 'pelan', pelan: 'ibu_bapa_plus', cara: 'prabayar', bulan: 3 })).toBe(5490)
    expect(hargaSen({ jenis: 'pelan', pelan: 'ibu_bapa_plus', cara: 'prabayar', bulan: 12 })).toBe(18900)
    expect(hargaSen({ jenis: 'pek' })).toBe(2000)
  })
  it('versi harga tidak diketahui ditolak', () => {
    expect(() => hargaSen({ jenis: 'pek' }, 'x')).not.toThrow()
    expect(() => hargaSen({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' }, 'x')).toThrow()
  })
  it('Ibu Bapa Plus tersembunyi', () => {
    expect(PELAN.ibu_bapa_plus.tersedia).toBe(false)
    expect(PELAN.cikgu_plus.tersedia).toBe(true)
  })
  it('skema menolak bulan tidak sah', () => {
    expect(() => SkemaProduk.parse({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 2 })).toThrow()
    expect(SkemaProduk.parse({ jenis: 'pek' })).toEqual({ jenis: 'pek' })
  })
  it('label', () => {
    expect(labelProduk({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 12 })).toBe('Cikgu Plus · 12 bulan')
    expect(labelProduk({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' })).toBe('Cikgu Plus · bulanan')
    expect(labelProduk({ jenis: 'pek' })).toBe('Pek kredit · 25 set')
  })
})
