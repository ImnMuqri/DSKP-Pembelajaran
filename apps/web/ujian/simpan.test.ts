import { describe, expect, it, vi } from 'vitest'
import type { Blok, Dokumen } from '@bahan/kongsi'
import { Penyimpan, RalatKonflik, gabung, type PelayanSimpan } from '../src/lib/simpan.ts'

const blok = (id: string, ayat: string): Blok => ({ id, jenis: 'jawapan_pendek', sp: ['2.1.1'], soalan: ayat, jawapan: 'x' }) as Blok
const dok = (...b: Blok[]): Dokumen => ({ bahagian: [{ id: 'b1', tajuk: 'Bahagian A', arahan: 'Jawab.', blok: b }] }) as Dokumen
const ayat = (d: Dokumen) => d.bahagian[0]!.blok.map((b) => (b as { soalan: string }).soalan)

class StoranMemori {
  m = new Map<string, string>()
  getItem(k: string) { return this.m.get(k) ?? null }
  setItem(k: string, v: string) { this.m.set(k, v) }
  removeItem(k: string) { this.m.delete(k) }
}

function pelayan(awal: Dokumen, versi = 1) {
  const s = { versi, kandungan: awal, panggil: 0, rosak: false as false | 'rangkaian' }
  const api: PelayanSimpan = {
    async simpan(v, kandungan) {
      s.panggil++
      if (s.rosak) throw new TypeError('Failed to fetch')
      if (v !== s.versi) throw new RalatKonflik(s.versi)
      s.versi++
      s.kandungan = kandungan
      return { versi: s.versi }
    },
    async muat() { return { versi: s.versi, kandungan: s.kandungan } },
  }
  return { s, api }
}

describe('gabung (three-way merge per block)', () => {
  const asal = dok(blok('k1', 'satu'), blok('k2', 'dua'), blok('k3', 'tiga'))
  it('takes local edits to blocks the server did not touch, and server edits to the rest', () => {
    const tempatan = dok(blok('k1', 'SATU'), blok('k2', 'dua'), blok('k3', 'tiga'))
    const pelayan = dok(blok('k1', 'satu'), blok('k2', 'DUA baharu'), blok('k3', 'tiga'))
    expect(ayat(gabung(asal, tempatan, pelayan)!)).toEqual(['SATU', 'DUA baharu', 'tiga'])
  })
  it('reports a conflict when both sides changed the same block differently', () => {
    const tempatan = dok(blok('k1', 'A'), blok('k2', 'dua'), blok('k3', 'tiga'))
    const pelayan = dok(blok('k1', 'B'), blok('k2', 'dua'), blok('k3', 'tiga'))
    expect(gabung(asal, tempatan, pelayan)).toBeNull()
  })
  it('keeps a local move or delete when the server kept the order', () => {
    const tempatan = dok(blok('k3', 'tiga'), blok('k1', 'satu'))
    const pelayan = dok(blok('k1', 'satu'), blok('k2', 'DUA'), blok('k3', 'tiga'))
    expect(gabung(asal, tempatan, pelayan)).toBeNull() // k2 deleted locally but changed on the server
    const pelayan2 = dok(blok('k1', 'SATU'), blok('k2', 'dua'), blok('k3', 'tiga'))
    expect(ayat(gabung(asal, tempatan, pelayan2)!)).toEqual(['tiga', 'SATU'])
  })
  it('reports a conflict when both sides changed the order', () => {
    const tempatan = dok(blok('k2', 'dua'), blok('k1', 'satu'), blok('k3', 'tiga'))
    const pelayan = dok(blok('k1', 'satu'), blok('k3', 'tiga'))
    expect(gabung(asal, tempatan, pelayan)).toBeNull()
  })
})

describe('Penyimpan (autosave and offline queue)', () => {
  const asal = dok(blok('k1', 'satu'), blok('k2', 'dua'))

  it('saves once after a pause, however many edits came before', async () => {
    vi.useFakeTimers()
    const { s, api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan: new StoranMemori(), tunda: 1000 })
    p.ubah(dok(blok('k1', 'a'), blok('k2', 'dua')))
    p.ubah(dok(blok('k1', 'ab'), blok('k2', 'dua')))
    expect(p.status).toBe('menunggu')
    await vi.advanceTimersByTimeAsync(1000)
    expect(s.panggil).toBe(1)
    expect(ayat(s.kandungan)).toEqual(['ab', 'dua'])
    expect(p.status).toBe('disimpan')
    expect(p.versi).toBe(2)
    vi.useRealTimers()
  })

  it('keeps edits made offline in storage and sends them when the connection returns', async () => {
    const storan = new StoranMemori()
    const { s, api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan, tunda: 0 })
    s.rosak = 'rangkaian'
    p.ubah(dok(blok('k1', 'luar talian'), blok('k2', 'dua')))
    await p.flush()
    expect(p.status).toBe('luar_talian')
    expect(storan.getItem('bc:simpan:d1')).toContain('luar talian')

    // The tab is closed and reopened: a new saver restores the queued edit.
    const p2 = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan, tunda: 0 })
    expect(ayat(p2.kandungan)).toEqual(['luar talian', 'dua'])
    s.rosak = false
    await p2.flush()
    expect(p2.status).toBe('disimpan')
    expect(ayat(s.kandungan)).toEqual(['luar talian', 'dua'])
    expect(storan.getItem('bc:simpan:d1')).toBeNull()
  })

  it('merges with a newer server version instead of overwriting it', async () => {
    const { s, api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan: new StoranMemori(), tunda: 0 })
    // Another tab, or a block regeneration, saved first.
    s.kandungan = dok(blok('k1', 'satu'), blok('k2', 'DIJANA SEMULA'))
    s.versi = 2
    p.ubah(dok(blok('k1', 'disunting'), blok('k2', 'dua')))
    await p.flush()
    expect(p.status).toBe('disimpan')
    expect(ayat(s.kandungan)).toEqual(['disunting', 'DIJANA SEMULA'])
    expect(p.versi).toBe(3)
  })

  it('stops and reports a conflict when the same block changed in both places', async () => {
    const storan = new StoranMemori()
    const { s, api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan, tunda: 0 })
    s.kandungan = dok(blok('k1', 'tab lain'), blok('k2', 'dua'))
    s.versi = 2
    p.ubah(dok(blok('k1', 'tab ini'), blok('k2', 'dua')))
    await p.flush()
    expect(p.status).toBe('konflik')
    expect(ayat(s.kandungan)).toEqual(['tab lain', 'dua'])
    expect(storan.getItem('bc:simpan:d1')).toContain('tab ini')
    // The teacher chooses to load the latest version: local edits are dropped.
    await p.buangTempatan()
    expect(ayat(p.kandungan)).toEqual(['tab lain', 'dua'])
    expect(p.status).toBe('disimpan')
    expect(storan.getItem('bc:simpan:d1')).toBeNull()
  })

  it('lets the teacher keep their own version after a conflict', async () => {
    const storan = new StoranMemori()
    const { s, api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan, tunda: 0 })
    s.kandungan = dok(blok('k1', 'tab lain'), blok('k2', 'dua'))
    s.versi = 2
    p.ubah(dok(blok('k1', 'tab ini'), blok('k2', 'dua')))
    await p.flush()
    expect(p.status).toBe('konflik')
    await p.kekalTempatan()
    expect(ayat(s.kandungan)).toEqual(['tab ini', 'dua'])
    expect(p.status).toBe('disimpan')
    expect(p.versi).toBe(3)
    expect(storan.getItem('bc:simpan:d1')).toBeNull()
  })

  it('adopts server content when there is nothing unsaved', () => {
    const { api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan: new StoranMemori(), tunda: 1000 })
    const dengar = vi.fn()
    p.dengar(dengar)
    p.terimaPelayan(3, dok(blok('k1', 'baharu'), blok('k2', 'dua')))
    expect(p.versi).toBe(3)
    expect(ayat(p.kandungan)).toEqual(['baharu', 'dua'])
    expect(dengar).toHaveBeenCalled()
    // An older version never replaces a newer one.
    p.terimaPelayan(2, asal)
    expect(p.versi).toBe(3)
  })

  it('merges server content into unsaved local edits', () => {
    const { api } = pelayan(asal)
    const p = new Penyimpan({ id: 'd1', versi: 1, kandungan: asal, pelayan: api, storan: new StoranMemori(), tunda: 1000 })
    p.ubah(dok(blok('k1', 'tempatan'), blok('k2', 'dua')))
    p.terimaPelayan(2, dok(blok('k1', 'satu'), blok('k2', 'pelayan')))
    expect(ayat(p.kandungan)).toEqual(['tempatan', 'pelayan'])
    expect(p.status).toBe('menunggu')
  })
})
