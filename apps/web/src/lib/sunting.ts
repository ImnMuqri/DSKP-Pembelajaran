import type { Blok, Dokumen } from '@bahan/kongsi'

/** Operasi tulen pada blok. Blok bergerak dalam bahagiannya sahaja (satu bahagian, satu jenis soalan). */
const ubahBahagian = (d: Dokumen, id: string, f: (blok: Blok[], i: number) => Blok[]): Dokumen => ({
  ...d,
  bahagian: d.bahagian.map((s) => {
    const i = s.blok.findIndex((b) => b.id === id)
    return i < 0 ? s : { ...s, blok: f(s.blok, i) }
  }),
})

export const gantiBlok = (d: Dokumen, baru: Blok) => ubahBahagian(d, baru.id, (blok, i) => blok.map((b, j) => (j === i ? baru : b)))
export const padamBlok = (d: Dokumen, id: string) => ubahBahagian(d, id, (blok, i) => blok.filter((_, j) => j !== i))

export function alihBlok(d: Dokumen, id: string, arah: -1 | 1): Dokumen {
  return ubahBahagian(d, id, (blok, i) => {
    const j = i + arah
    if (j < 0 || j >= blok.length) return blok
    const x = [...blok]
    ;[x[i], x[j]] = [x[j]!, x[i]!]
    return x
  })
}

export function bolehAlih(d: Dokumen, id: string) {
  for (const s of d.bahagian) {
    const i = s.blok.findIndex((b) => b.id === id)
    if (i >= 0) return { naik: i > 0, turun: i < s.blok.length - 1 }
  }
  return { naik: false, turun: false }
}

export const cariBlok = (d: Dokumen, id: string) => d.bahagian.flatMap((s) => s.blok).find((b) => b.id === id)
