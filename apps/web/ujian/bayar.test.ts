import { describe, expect, it } from 'vitest'
import type { BakiSet, Pengguna, RingkasanPelan } from '@bahan/kongsi'
import { bolehJana, keQueryProduk, produkDariQuery, rm, tarikhBM, teksCajBulanan, teksMeter } from '../src/lib/bayar.ts'

const baki = (o: Partial<BakiSet> = {}): BakiSet => ({
  jumlah: 0, bulanan: null, dibawa: 0, kekal: 0, percuma: 0, rujukan: 0, luputPada: null, elaunSeterusnya: null, blok: { percumaBaki: 10, berbayar: false }, ...o,
})
const pelan: RingkasanPelan = { pelan: 'cikgu_plus', cara: 'auto', status: 'aktif', tamatPada: '2027-01-22T00:00:00.000Z', pengasas: true, hargaSen: 1490, kadAkhir4: null }

describe('rm', () => {
  it('memaparkan sen sebagai ringgit dengan dua titik perpuluhan', () => {
    expect(rm(1490)).toBe('RM14.90')
    expect(rm(2000)).toBe('RM20.00')
    expect(rm(13900)).toBe('RM139.00')
    expect(rm(3980)).toBe('RM39.80')
    expect(rm(100)).toBe('RM1.00')
    expect(rm(0)).toBe('RM0.00')
  })
})

describe('produkDariQuery', () => {
  const q = (s: string) => new URLSearchParams(s)
  it('membaca pek, pelan auto dan pelan prabayar', () => {
    expect(produkDariQuery(q('produk=pek'))).toEqual({ jenis: 'pek' })
    expect(produkDariQuery(q('produk=cikgu_plus'))).toEqual({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' })
    expect(produkDariQuery(q('produk=cikgu_plus&cara=auto'))).toEqual({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'auto' })
    expect(produkDariQuery(q('produk=cikgu_plus&cara=prabayar&bulan=3'))).toEqual({ jenis: 'pelan', pelan: 'cikgu_plus', cara: 'prabayar', bulan: 3 })
  })
  it('menolak yang tidak sah atau tidak tersedia', () => {
    expect(produkDariQuery(q(''))).toBeNull()
    expect(produkDariQuery(q('produk=lain'))).toBeNull()
    expect(produkDariQuery(q('produk=ibu_bapa_plus'))).toBeNull()
    expect(produkDariQuery(q('produk=cikgu_plus&cara=prabayar'))).toBeNull()
    expect(produkDariQuery(q('produk=cikgu_plus&cara=prabayar&bulan=2'))).toBeNull()
    expect(produkDariQuery(q('produk=cikgu_plus&cara=lain'))).toBeNull()
  })
  it('keQueryProduk ialah songsangan produkDariQuery', () => {
    for (const s of ['produk=pek', 'produk=cikgu_plus&cara=auto', 'produk=cikgu_plus&cara=prabayar&bulan=12']) {
      const p = produkDariQuery(new URLSearchParams(s))!
      expect(keQueryProduk(p).toString()).toBe(s)
    }
  })
})

describe('teksMeter', () => {
  it('akaun percuma: x daripada 3', () => {
    const t = teksMeter(baki({ jumlah: 2, kekal: 2, percuma: 2 }), null)
    expect(t.tajuk).toBe('2 daripada 3 set percuma')
    expect(t.cip).toEqual([])
  })
  it('percuma dengan bonus rujukan: tajuk kira kantung percuma sahaja', () => {
    const t = teksMeter(baki({ jumlah: 4, kekal: 4, percuma: 3, rujukan: 1 }), null)
    expect(t.tajuk).toBe('3 daripada 3 set percuma')
    expect(t.cip).toEqual(['Rujukan 1'])
  })
  it('percuma sudah habis tetapi ada bonus rujukan', () => {
    const t = teksMeter(baki({ jumlah: 1, kekal: 1, percuma: 0, rujukan: 1 }), null)
    expect(t.tajuk).toBe('0 daripada 3 set percuma')
    expect(t.cip).toEqual(['Rujukan 1'])
  })
  it('bulanan dengan rujukan: pek kredit tidak mengira rujukan', () => {
    const t = teksMeter(baki({ jumlah: 31, bulanan: { baki: 30, diberi: 30 }, kekal: 1, rujukan: 1, blok: { percumaBaki: 10, berbayar: true } }), pelan)
    expect(t.cip).toEqual(['Bulanan 30/30', 'Dibawa 0', 'Pek kredit 0', 'Rujukan 1'])
  })
  it('bulanan dengan baki dibawa dan pek kredit', () => {
    const t = teksMeter(baki({ jumlah: 49, bulanan: { baki: 18, diberi: 30 }, dibawa: 6, kekal: 25, blok: { percumaBaki: 10, berbayar: true } }), pelan)
    expect(t.tajuk).toBe('24 set lagi bulan ini')
    expect(t.cip).toEqual(['Bulanan 18/30', 'Dibawa 6', 'Pek kredit 25'])
  })
  it('sifar', () => {
    const t = teksMeter(baki({ jumlah: 0, bulanan: { baki: 0, diberi: 30 }, blok: { percumaBaki: 10, berbayar: true } }), pelan)
    expect(t.tajuk).toBe('0 set lagi bulan ini')
    expect(t.cip).toEqual(['Bulanan 0/30', 'Dibawa 0', 'Pek kredit 0'])
  })
  it('hanya pek kredit, tanpa pelan', () => {
    const t = teksMeter(baki({ jumlah: 25, kekal: 25, blok: { percumaBaki: 10, berbayar: true } }), null)
    expect(t.tajuk).toBe('25 set lagi')
    expect(t.cip).toEqual(['Pek kredit 25'])
  })
})

describe('bolehJana', () => {
  const p = (jumlah: number, guna: number, had = 15) => ({ baki: baki({ jumlah }), hadHarian: { had, guna } }) as Pengguna
  it('perlu baki set yang mencukupi', () => {
    expect(bolehJana(p(1, 0), 1)).toBe(true)
    expect(bolehJana(p(0, 0), 1)).toBe(false)
    expect(bolehJana(p(2, 0), 3)).toBe(false)
  })
  it('perlu ruang pada had harian', () => {
    expect(bolehJana(p(30, 14), 1)).toBe(true)
    expect(bolehJana(p(30, 15), 1)).toBe(false)
    expect(bolehJana(p(30, 14), 2)).toBe(false)
  })
})

describe('tarikhBM', () => {
  it('tarikh Malaysia, bukan UTC', () => {
    expect(tarikhBM('2027-01-21T17:00:00.000Z')).toBe('22 Jan 2027')
    expect(tarikhBM('2026-12-22T00:00:00.000Z', true)).toBe('22 Dis')
  })
})

describe('teksCajBulanan', () => {
  // 22 Dis 2026 10:00 waktu Malaysia.
  const kini = Date.parse('2026-12-22T02:00:00.000Z')
  const sebut = (o: Partial<{ amaunSen: number; mulaPada: string; seterusnyaSen: number; seterusnyaPada: string }> = {}) => ({
    amaunSen: 1490, mulaPada: new Date(kini).toISOString(), nota: null, seterusnyaSen: 1490, seterusnyaPada: '2027-01-22T02:00:00.000Z', ...o,
  })
  it('bermula hari ini: hari bulan caj seterusnya (waktu Malaysia)', () => {
    expect(teksCajBulanan(sebut(), kini)).toBe('Hari ini, kemudian RM14.90 pada 22hb setiap bulan.')
    // 21 Jan 20:00Z ialah 22 Jan di Malaysia.
    expect(teksCajBulanan(sebut({ seterusnyaPada: '2027-01-21T20:00:00.000Z' }), kini)).toContain('pada 22hb')
  })
  it('harga promo bulan pertama, kemudian harga biasa', () => {
    expect(teksCajBulanan(sebut({ amaunSen: 100 }), kini)).toBe('RM1.00 hari ini untuk bulan pertama, kemudian RM14.90 pada 22hb setiap bulan.')
  })
  it('bermula kemudian (selepas pas atau tempoh semasa): tarikh mula sebenar dan caj seterusnya', () => {
    const t = sebut({ mulaPada: '2027-01-04T16:00:00.000Z', seterusnyaPada: '2027-02-04T16:00:00.000Z' })
    expect(teksCajBulanan(t, kini)).toBe('Dibayar hari ini. Bulan pertama bermula 5 Jan 2027, kemudian RM14.90 pada 5hb setiap bulan.')
  })
})
