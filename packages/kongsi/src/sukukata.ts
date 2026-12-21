/** Pemecah suku kata Bahasa Melayu berasaskan peraturan. */
const VOKAL = /[aeiouéê]/i
const DIGRAF = ['ng', 'ny', 'sy', 'kh', 'gh']
/** Diftong hanya dikira di hujung kata (pantai, pulau, amboi). Di tengah kata ia dua vokal (da-un, ka-in). */
const DIFTONG = ['ai', 'au', 'oi']

interface Unit { huruf: string; vokal: boolean }

function keUnit(kata: string): Unit[] {
  const u: Unit[] = []
  for (let i = 0; i < kata.length; ) {
    const dua = kata.slice(i, i + 2)
    const kecil = dua.toLowerCase()
    if (DIGRAF.includes(kecil)) {
      u.push({ huruf: dua, vokal: false })
      i += 2
    } else if (i > 0 && i + 2 === kata.length && DIFTONG.includes(kecil)) {
      u.push({ huruf: dua, vokal: true })
      i += 2
    } else {
      u.push({ huruf: kata[i]!, vokal: VOKAL.test(kata[i]!) })
      i++
    }
  }
  return u
}

function pecahSatu(kata: string): string[] {
  const u = keUnit(kata)
  const vokal = u.flatMap((x, i) => (x.vokal ? [i] : []))
  if (vokal.length <= 1) return [kata]
  const potong: number[] = []
  for (let i = 0; i + 1 < vokal.length; i++) {
    const a = vokal[i]!
    const b = vokal[i + 1]!
    const konsonan = b - a - 1
    // V-V, V-KV, VK-KV, VK-KKV
    potong.push(konsonan === 0 ? b : konsonan === 1 ? a + 1 : a + 2)
  }
  const hasil: string[] = []
  let mula = 0
  for (const p of [...potong, u.length]) {
    hasil.push(u.slice(mula, p).map((x) => x.huruf).join(''))
    mula = p
  }
  return hasil
}

export const pecahSukuKata = (perkataan: string): string[] => perkataan.split(/[\s-]+/).filter(Boolean).flatMap(pecahSatu)

export const bilSukuKata = (kata: string) => pecahSukuKata(kata.replace(/[^\p{L}\s-]/gu, '')).length
