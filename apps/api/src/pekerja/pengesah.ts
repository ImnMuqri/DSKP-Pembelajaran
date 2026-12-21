import { BLOK_DISEMAK, type Blok } from '@bahan/kongsi'

/** Format jawapan penyemak bagi setiap jenis, diterangkan dalam prompt penyemak. */
export const FORMAT_JAWAPAN: Record<string, string> = {
  objektif: 'satu huruf: A, B, C atau D',
  betul_salah: '"betul" atau "salah"',
  isi_kosong: 'perkataan bagi setiap ruang, dipisahkan dengan |',
  padanan: 'nombor item kanan bagi setiap item kiri mengikut urutan, dipisahkan dengan koma (contoh: 2,3,1)',
  susun: 'unsur dalam susunan yang betul, dipisahkan dengan |',
  pecah_suku_kata: 'suku kata dipisahkan dengan - (contoh: se-ko-lah)',
  jawapan_pendek: 'satu ayat jawapan',
}

export const perluDisemak = (b: Blok) => BLOK_DISEMAK.includes(b.jenis)

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/[.,!?;:"']/g, '').replace(/\s+/g, ' ').trim()
const senarai = (s: string, pemisah: RegExp) => s.split(pemisah).map(norm).filter(Boolean)
const sama = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/** Adakah jawapan penyemak (yang tidak melihat jawapan asal) sepadan dengan jawapan blok? */
export function sepadan(b: Blok, jawapan: string): boolean {
  const j = jawapan.trim()
  switch (b.jenis) {
    case 'objektif': return j.toUpperCase().replace(/[^A-D]/g, '').charAt(0) === b.jawapan
    case 'betul_salah': {
      const n = norm(j)
      const nilai = /^(betul|benar|true|ya)$/.test(n) ? true : /^(salah|false|tidak)$/.test(n) ? false : null
      return nilai === b.jawapan
    }
    case 'isi_kosong': return sama(senarai(j, /\|/), b.jawapan.map(norm))
    case 'padanan': return sama(senarai(j, /[,\s|]+/), b.jawapan.map(String))
    case 'susun': return sama(senarai(j, /\|/), b.jawapan.map(norm))
    case 'pecah_suku_kata': return sama(senarai(j, /[-|\s]+/), b.jawapan.map(norm))
    case 'jawapan_pendek': {
      // Jawapan bebas: lulus jika sekurang-kurangnya separuh kata kunci ada.
      const n = norm(j)
      const ada = b.kataKunci.filter((k) => n.includes(norm(k))).length
      return ada >= Math.max(1, Math.ceil(b.kataKunci.length / 2))
    }
    default: return true
  }
}

/** Kod jawapan blok dalam format penyemak; digunakan oleh penulis contoh dan ujian. */
export function kodJawapan(b: Blok): string {
  switch (b.jenis) {
    case 'objektif': return b.jawapan
    case 'betul_salah': return b.jawapan ? 'betul' : 'salah'
    case 'isi_kosong': case 'susun': return b.jawapan.join('|')
    case 'padanan': return b.jawapan.join(',')
    case 'pecah_suku_kata': return b.jawapan.join('-')
    case 'jawapan_pendek': return b.jawapan
    default: return ''
  }
}
