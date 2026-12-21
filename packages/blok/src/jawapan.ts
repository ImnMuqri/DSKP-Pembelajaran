import { HURUF, adalahSoalan, type Blok, type Dokumen } from '@bahan/kongsi'

/** Jawapan satu blok sebagai teks, untuk skema di hujung salinan guru (PDF dan DOCX). */
export function teksJawapan(b: Blok): string | null {
  switch (b.jenis) {
    case 'objektif': return `${b.jawapan}. ${b.pilihan[HURUF.indexOf(b.jawapan)]}`
    case 'isi_kosong': return b.jawapan.join(', ')
    case 'padanan': return b.kiri.map((k, i) => `${k} → ${b.kanan[(b.jawapan[i] ?? 0) - 1] ?? '?'}`).join('; ')
    case 'betul_salah': return b.jawapan ? 'Betul' : 'Salah'
    case 'susun': return gabungSusun(b.unit, b.jawapan)
    case 'pecah_suku_kata': return b.jawapan.join(' - ')
    case 'jawapan_pendek': return `${b.jawapan} (Kata kunci: ${b.kataKunci.join(', ')})`
    case 'bina_ayat': return `Contoh: ${b.jawapan}`
    case 'penulisan':
    case 'tugasan_lisan': return `Kriteria: ${b.kriteria.join('; ')}`
    default: return null
  }
}

export const gabungSusun = (unit: 'suku_kata' | 'perkataan' | 'ayat', x: string[]) => x.join(unit === 'suku_kata' ? '' : ' ')

/** Nombor soalan bermula semula pada setiap bahagian. */
export function nomborSoalan(d: Dokumen): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of d.bahagian) {
    let n = 0
    for (const b of s.blok) if (adalahSoalan(b.jenis)) m.set(b.id, ++n)
  }
  return m
}

/** "Bahagian A: Suku kata" menjadi "A", supaya soalan boleh dirujuk sebagai A1, A2. */
export const kodBahagian = (tajuk: string, i: number) => /^Bahagian ([A-Z])\b/.exec(tajuk)?.[1] ?? String.fromCharCode(65 + (i % 26))

export interface BarisTp { tp: number; soalan: string[]; markah: number }
export function ringkasanTp(d: Dokumen): BarisTp[] {
  const no = nomborSoalan(d)
  const m = new Map<number, BarisTp>()
  d.bahagian.forEach((s, i) => {
    for (const b of s.blok) {
      if (!b.tp || !adalahSoalan(b.jenis)) continue
      const r = m.get(b.tp) ?? { tp: b.tp, soalan: [], markah: 0 }
      r.soalan.push(`${kodBahagian(s.tajuk, i)}${no.get(b.id)}`)
      r.markah += b.markah ?? 0
      m.set(b.tp, r)
    }
  })
  return [...m.values()].sort((a, b) => a.tp - b.tp)
}
export const jumlahMarkah = (d: Dokumen) => d.bahagian.flatMap((s) => s.blok).reduce((n, b) => n + (b.markah ?? 0), 0)
