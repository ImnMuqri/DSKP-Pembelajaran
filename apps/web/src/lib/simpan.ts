/**
 * Simpan automatik untuk editor, dengan baris gilir luar talian.
 *
 * - Suntingan dihantar sebagai senarai blok penuh selepas jeda pendek.
 * - Suntingan yang belum dihantar disimpan dalam localStorage, jadi ia kekal walaupun tab ditutup semasa luar talian.
 * - Pelayan menolak versi lama (409). Kita gabungkan mengikut blok: perubahan tempatan pada blok yang tidak diubah di
 *   tempat lain dikekalkan. Jika blok yang sama berubah di kedua-dua tempat, kita berhenti dan bertanya kepada guru.
 *   Tiada suntingan ditulis ganti secara senyap.
 */
import type { Bahagian, Blok, Dokumen } from '@bahan/kongsi'

export class RalatKonflik extends Error {
  constructor(public versi: number) { super('konflik') }
}

export interface PelayanSimpan {
  simpan(versi: number, kandungan: Dokumen): Promise<{ versi: number }>
  muat(): Promise<{ versi: number; kandungan: Dokumen }>
}

export type StatusSimpan = 'disimpan' | 'menunggu' | 'menyimpan' | 'luar_talian' | 'konflik' | 'ralat'

export interface StoranRingkas {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
}

/** JSON dengan kunci tersusun: MySQL menyusun semula kunci JSON, jadi susunan tidak boleh mempengaruhi perbandingan. */
export function tetap(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(tetap).join(',')}]`
  if (x && typeof x === 'object') {
    return `{${Object.keys(x).sort().filter((k) => (x as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${tetap((x as Record<string, unknown>)[k])}`).join(',')}}`
  }
  return JSON.stringify(x)
}
const sama = (a: unknown, b: unknown) => tetap(a) === tetap(b)

const struktur = (d: Dokumen) => tetap(d.bahagian.map((s) => [s.id, s.blok.map((b) => b.id)]))
const indeksBlok = (d: Dokumen) => new Map(d.bahagian.flatMap((s) => s.blok.map((b) => [b.id, b] as const)))
const meta = ({ blok: _b, ...m }: Bahagian) => m

/** Pilih satu daripada tiga: yang berubah daripada asal menang; jika kedua-dua berubah secara berbeza, konflik. */
function pilihTiga<T>(a: T | undefined, l: T | undefined, s: T | undefined): { ok: true; v: T | undefined } | { ok: false } {
  if (sama(l, a)) return { ok: true, v: s }
  if (sama(s, a) || sama(l, s)) return { ok: true, v: l }
  return { ok: false }
}

/** Gabungan tiga hala mengikut blok. Pulangkan null jika ada konflik yang perlu diputuskan oleh guru. */
export function gabung(asal: Dokumen, tempatan: Dokumen, pelayan: Dokumen): Dokumen | null {
  const sA = struktur(asal), sL = struktur(tempatan), sS = struktur(pelayan)
  let rangka: Dokumen
  if (sL === sA || sL === sS) rangka = pelayan
  else if (sS === sA) rangka = tempatan
  else return null

  const A = indeksBlok(asal), L = indeksBlok(tempatan), S = indeksBlok(pelayan)
  const dalamRangka = new Set(indeksBlok(rangka).keys())
  // Blok yang dibuang di satu pihak tetapi diubah di pihak lain.
  for (const [id, a] of A) {
    if (dalamRangka.has(id)) continue
    const l = L.get(id), s = S.get(id)
    if ((l && !sama(l, a)) || (s && !sama(s, a))) return null
  }

  const mA = new Map(asal.bahagian.map((s) => [s.id, meta(s)]))
  const mL = new Map(tempatan.bahagian.map((s) => [s.id, meta(s)]))
  const mS = new Map(pelayan.bahagian.map((s) => [s.id, meta(s)]))
  const bahagian: Bahagian[] = []
  for (const s of rangka.bahagian) {
    const m = pilihTiga(mA.get(s.id), mL.get(s.id), mS.get(s.id))
    if (!m.ok) return null
    const blok: Blok[] = []
    for (const b of s.blok) {
      const x = pilihTiga(A.get(b.id), L.get(b.id), S.get(b.id))
      if (!x.ok) return null
      blok.push(x.v ?? b)
    }
    bahagian.push({ ...(m.v ?? meta(s)), blok } as Bahagian)
  }
  return { ...pelayan, bahagian }
}

interface Tertunda { versi: number; asal: Dokumen; kandungan: Dokumen }

export interface OpsyenPenyimpan {
  id: string
  versi: number
  kandungan: Dokumen
  pelayan: PelayanSimpan
  storan?: StoranRingkas | null
  /** Jeda sebelum menyimpan (ms). */
  tunda?: number
}

const ralatRangkaian = (e: unknown) =>
  e instanceof TypeError || (typeof navigator !== 'undefined' && 'onLine' in navigator && navigator.onLine === false)

export class Penyimpan {
  status: StatusSimpan = 'disimpan'
  versi: number
  kandungan: Dokumen
  private asal: Dokumen
  private kotor = false
  private pemasa: ReturnType<typeof setTimeout> | null = null
  private sedang: Promise<void> | null = null
  private pendengar = new Set<() => void>()
  private readonly kunci: string
  private readonly storan: StoranRingkas | null
  private readonly tunda: number

  constructor(private o: OpsyenPenyimpan) {
    this.kunci = `bc:simpan:${o.id}`
    this.storan = o.storan === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : o.storan
    this.tunda = o.tunda ?? 1200
    this.versi = o.versi
    this.kandungan = o.kandungan
    this.asal = o.kandungan
    const t = this.bacaTertunda()
    if (t) {
      // Suntingan yang belum dihantar daripada sesi lepas. Versi lamanya memaksa gabungan jika pelayan telah berubah.
      this.versi = t.versi
      this.asal = t.asal
      this.kandungan = t.kandungan
      this.kotor = true
      this.status = 'menunggu'
    }
  }

  get adaTertunda() { return this.kotor }

  dengar(f: () => void) {
    this.pendengar.add(f)
    return () => { this.pendengar.delete(f) }
  }

  private maklum() { for (const f of this.pendengar) f() }

  private set(status: StatusSimpan) {
    this.status = status
    this.maklum()
  }

  private bacaTertunda(): Tertunda | null {
    try {
      const s = this.storan?.getItem(this.kunci)
      return s ? (JSON.parse(s) as Tertunda) : null
    } catch {
      return null
    }
  }

  private tulisTertunda() {
    try {
      this.storan?.setItem(this.kunci, JSON.stringify({ versi: this.versi, asal: this.asal, kandungan: this.kandungan } satisfies Tertunda))
    } catch { /* storan penuh: suntingan masih dalam memori */ }
  }

  private buangTertunda() {
    try { this.storan?.removeItem(this.kunci) } catch { /* abaikan */ }
  }

  /** Suntingan tempatan. Disimpan selepas jeda. */
  ubah(kandungan: Dokumen) {
    this.kandungan = kandungan
    this.kotor = true
    this.tulisTertunda()
    if (this.status !== 'konflik') this.status = 'menunggu'
    this.maklum()
    if (this.status === 'konflik') return
    if (this.pemasa) clearTimeout(this.pemasa)
    this.pemasa = setTimeout(() => { void this.flush() }, this.tunda)
  }

  /** Hantar sekarang. Selamat dipanggil berulang kali; hanya satu simpanan berjalan pada satu masa. */
  async flush(): Promise<void> {
    if (this.pemasa) clearTimeout(this.pemasa), (this.pemasa = null)
    while (this.sedang) await this.sedang
    if (!this.kotor || this.status === 'konflik') return
    this.sedang = this.hantar().finally(() => { this.sedang = null })
    await this.sedang
  }

  private async hantar() {
    for (let cubaan = 0; this.kotor && cubaan < 4; cubaan++) {
      const dihantar = this.kandungan
      this.set('menyimpan')
      try {
        const r = await this.o.pelayan.simpan(this.versi, dihantar)
        this.versi = r.versi
        this.asal = dihantar
        if (this.kandungan === dihantar) {
          this.kotor = false
          this.buangTertunda()
        } else this.tulisTertunda()
      } catch (e) {
        if (e instanceof RalatKonflik) {
          let s: { versi: number; kandungan: Dokumen }
          try { s = await this.o.pelayan.muat() } catch (e2) { return this.set(ralatRangkaian(e2) ? 'luar_talian' : 'ralat') }
          const g = gabung(this.asal, this.kandungan, s.kandungan)
          if (!g) return this.set('konflik')
          this.asal = s.kandungan
          this.versi = s.versi
          this.kandungan = g
          this.tulisTertunda()
          continue
        }
        return this.set(ralatRangkaian(e) ? 'luar_talian' : 'ralat')
      }
    }
    this.set(this.kotor ? 'menunggu' : 'disimpan')
  }

  /** Versi pelayan yang lebih baharu (contohnya selepas blok dijana semula). */
  terimaPelayan(versi: number, kandungan: Dokumen) {
    if (versi <= this.versi || this.sedang) return
    if (!this.kotor) {
      this.versi = versi
      this.asal = kandungan
      this.kandungan = kandungan
      return this.maklum()
    }
    const g = gabung(this.asal, this.kandungan, kandungan)
    if (!g) return this.set('konflik')
    this.versi = versi
    this.asal = kandungan
    this.kandungan = g
    this.tulisTertunda()
    this.maklum()
  }

  /** Guru memilih versi terkini daripada pelayan: suntingan tempatan dibuang. */
  async buangTempatan() {
    const s = await this.o.pelayan.muat()
    this.versi = s.versi
    this.asal = s.kandungan
    this.kandungan = s.kandungan
    this.kotor = false
    this.buangTertunda()
    this.set('disimpan')
  }

  /** Guru memilih suntingannya sendiri: versi pelayan diganti dengan sengaja. */
  async kekalTempatan() {
    const s = await this.o.pelayan.muat()
    this.versi = s.versi
    this.asal = s.kandungan
    this.tulisTertunda()
    this.set('menunggu')
    await this.flush()
  }

  /** Dokumen telah dipadam: jangan hantar apa-apa lagi. */
  lupakan() {
    if (this.pemasa) clearTimeout(this.pemasa)
    this.kotor = false
    this.buangTertunda()
  }

  tutup() {
    if (this.pemasa) clearTimeout(this.pemasa)
    this.pendengar.clear()
  }
}
