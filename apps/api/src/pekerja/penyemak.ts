import { readFileSync } from 'node:fs'
import { bilSukuKata, pecahSukuKata, profilTahun, ralatBlok, type Blok } from '@bahan/kongsi'

export interface Masalah {
  blokId: string
  /** "ralat" menyebabkan blok ditulis semula; "amaran" ditunjukkan kepada guru. */
  tahap: 'ralat' | 'amaran'
  mesej: string
}

export type Kamus = ReadonlySet<string>
export const muatKamus = (fail: string): Kamus =>
  new Set(readFileSync(fail, 'utf8').split(/\r?\n/).map((w) => w.trim().toLowerCase()).filter(Boolean))

const VOKAL = 'aeiou'
const AKHIRAN = ['nya', 'lah', 'kah', 'kan', 'an', 'i']
/** [awalan, huruf yang luluh dan perlu dipulihkan sebelum vokal] */
const AWALAN: [string, string][] = [
  ['memper', ''], ['diper', ''], ['meng', 'k'], ['meny', 's'], ['mem', 'p'], ['men', 't'], ['me', ''],
  ['peng', 'k'], ['peny', 's'], ['pem', 'p'], ['pen', 't'], ['pe', ''], ['ber', ''], ['be', ''], ['ter', ''],
  ['per', ''], ['di', ''], ['ke', ''], ['se', ''],
]

/** Kata dasar yang mungkin bagi satu perkataan berimbuhan. */
export function calonDasar(kata: string): string[] {
  const calon = new Set([kata])
  for (const a of AKHIRAN) for (const c of [...calon]) if (c.endsWith(a) && c.length - a.length >= 2) calon.add(c.slice(0, -a.length))
  for (const c of [...calon]) {
    for (const [aw, luluh] of AWALAN) {
      if (!c.startsWith(aw) || c.length - aw.length < 2) continue
      const baki = c.slice(aw.length)
      calon.add(baki)
      if (luluh && VOKAL.includes(baki[0]!)) calon.add(luluh + baki)
    }
  }
  return [...calon]
}

export function dalamKamus(kamus: Kamus, kata: string): boolean {
  const k = kata.toLowerCase()
  if (kamus.has(k)) return true
  // Penggandaan: kanak-kanak, berlari-lari, sayur-sayuran.
  if (k.includes('-')) return k.split('-').every((b) => b && dalamKamus(kamus, b))
  return calonDasar(k).some((c) => kamus.has(c))
}

/**
 * Bentuk meN- yang melanggar peraturan bunyi (menbaca, memtulis, mengpukul).
 * Pemanggil memeriksa kamus dahulu, supaya kata pinjaman seperti "mentega" tidak ditanda.
 */
export function salahMeN(kata: string): boolean {
  const k = kata.toLowerCase()
  if (k.startsWith('meng')) return /^meng[^aeiougkh]/.test(k)
  if (k.startsWith('meny')) return /^meny[^aeiou]/.test(k)
  if (k.startsWith('mem')) return /^mem[^aeioubfvp]/.test(k)
  if (k.startsWith('men')) return /^men(?![aeioucdjz]|sy)/.test(k)
  return false
}

/** Penjodoh bilangan yang jelas salah bagi kata nama lazim. */
const JENIS_NAMA: Record<string, string[]> = {
  orang: ['murid', 'guru', 'budak', 'adik', 'abang', 'kakak', 'ibu', 'bapa', 'ayah', 'emak', 'datuk', 'nenek', 'doktor', 'polis', 'petani', 'nelayan', 'kawan', 'rakan', 'jiran', 'pelajar', 'kanak-kanak'],
  ekor: ['kucing', 'anjing', 'ayam', 'itik', 'ikan', 'burung', 'lembu', 'kambing', 'kerbau', 'gajah', 'harimau', 'arnab', 'rama-rama', 'semut', 'katak', 'kuda', 'monyet', 'rusa', 'ular'],
  buah: ['rumah', 'kereta', 'bas', 'kapal', 'sekolah', 'bangunan', 'buku', 'meja', 'kerusi', 'bandar', 'kampung', 'basikal', 'almari', 'beg', 'negeri', 'lori'],
  biji: ['bola', 'telur', 'cawan', 'pinggan', 'mangkuk', 'epal', 'oren', 'limau', 'guli', 'manggis', 'betik', 'tembikai'],
  helai: ['kertas', 'baju', 'kain', 'daun', 'seluar', 'tuala', 'bendera', 'rambut', 'tudung'],
  batang: ['pensel', 'pen', 'pokok', 'kayu', 'sungai', 'jalan', 'tiang', 'pembaris', 'lilin', 'berus'],
  keping: ['gambar', 'roti', 'papan', 'syiling', 'kad', 'surat', 'poskad', 'kek'],
}
const PENJODOH_NAMA = new Map(Object.entries(JENIS_NAMA).flatMap(([p, nama]) => nama.map((n) => [n, p] as const)))
const PENJODOH = new Set(Object.keys(JENIS_NAMA))

export function salahPenjodoh(teks: string): string[] {
  const hasil: string[] = []
  const re = /\b(?:se|dua|tiga|empat|lima|enam|tujuh|lapan|sembilan|sepuluh|beberapa)\s*(orang|ekor|buah|biji|helai|batang|keping)\s+([\p{L}-]+)/giu
  for (const m of teks.matchAll(re)) {
    const penjodoh = m[1]!.toLowerCase()
    const nama = m[2]!.toLowerCase()
    const betul = PENJODOH_NAMA.get(nama)
    if (betul && betul !== penjodoh && PENJODOH.has(penjodoh)) hasil.push(`"${m[0]}" sepatutnya menggunakan penjodoh bilangan "${betul}".`)
  }
  return hasil
}

const KATA_NAMA_KHAS = ['malaysia', 'kuala lumpur', 'isnin', 'selasa', 'rabu', 'khamis', 'jumaat', 'sabtu', 'ahad', 'januari', 'februari', 'mac', 'april', 'mei', 'jun', 'julai', 'ogos', 'september', 'oktober', 'november', 'disember', 'sabah', 'sarawak', 'johor', 'kedah', 'kelantan', 'melaka', 'pahang', 'perak', 'perlis', 'pulau pinang', 'selangor', 'terengganu', 'putrajaya', 'labuan']

/** Teks yang dibaca murid, dan teks khusus guru yang tidak tertakluk pada had aras. */
function teksMurid(b: Blok): string[] {
  switch (b.jenis) {
    case 'petikan': return [b.tajuk, b.teks]
    case 'dialog': return b.baris.map((x) => x.ucapan)
    case 'puisi': return [...b.baris]
    case 'kad_imbasan': return b.kad.map((k) => k.perkataan)
    case 'nota': return [b.penerangan, ...b.contoh]
    case 'jadual': return b.baris.flat()
    case 'skrip_guru': return []
    case 'objektif': return [b.soalan, ...b.pilihan]
    case 'isi_kosong': return [b.ayat.replaceAll('___', ' '), ...b.jawapan]
    case 'padanan': return [...b.kiri, ...b.kanan]
    case 'betul_salah': return [b.pernyataan]
    case 'susun': return b.unit === 'suku_kata' ? [] : [...b.jawapan]
    case 'pecah_suku_kata': return [b.perkataan]
    case 'jawapan_pendek': return [b.soalan, b.jawapan]
    case 'bina_ayat': return [b.perkataan, b.jawapan]
    case 'penulisan': return [b.arahan, ...b.panduan]
    case 'tugasan_lisan': return [b.aktiviti, b.rangsangan]
  }
}
const teksSemua = (b: Blok): string[] => (b.jenis === 'skrip_guru' ? [b.teks] : teksMurid(b))

const pecahAyat = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean)
const perkataan = (t: string) => t.match(/[\p{L}]+(?:-[\p{L}]+)*/gu) ?? []

/** Bahagian rima: vokal dan koda suku kata terakhir (makan, tekan -> "an"). */
export function rima(baris: string): string {
  const akhir = perkataan(baris).pop() ?? ''
  const suku = pecahSukuKata(akhir.toLowerCase()).pop() ?? ''
  const i = suku.search(/[aeiou]/)
  return i < 0 ? suku : suku.slice(i)
}

export function semakBlok(b: Blok, tahun: number, kamus: Kamus): Masalah[] {
  const m: Masalah[] = []
  const ralat = (mesej: string) => m.push({ blokId: b.id, tahap: 'ralat', mesej })
  const amaran = (mesej: string) => m.push({ blokId: b.id, tahap: 'amaran', mesej })
  for (const r of ralatBlok(b)) ralat(r)

  // Suku kata disemak dengan pemecah berasaskan peraturan.
  const sukuSalah = (kata: string, diberi: string[]) => {
    const jangka = pecahSukuKata(kata.toLowerCase())
    if (jangka.join('-') !== diberi.map((x) => x.toLowerCase()).join('-')) ralat(`Suku kata "${kata}" sepatutnya ${jangka.join('-')}, bukan ${diberi.join('-')}.`)
  }
  if (b.jenis === 'pecah_suku_kata') sukuSalah(b.perkataan, b.jawapan)
  if (b.jenis === 'kad_imbasan') for (const k of b.kad) sukuSalah(k.perkataan, k.sukuKata)

  if (b.jenis === 'puisi' && (b.bentuk === 'pantun_4_kerat' || b.bentuk === 'pantun_2_kerat')) {
    const n = b.bentuk === 'pantun_4_kerat' ? 4 : 2
    if (b.baris.length !== n) ralat(`Pantun ${n} kerat mesti ${n} baris.`)
    else {
      const r = b.baris.map(rima)
      const ok = n === 4 ? r[0] === r[2] && r[1] === r[3] : r[0] === r[1]
      if (!ok) ralat(`Rima pantun mesti ${n === 4 ? 'a-b-a-b' : 'a-a'} (sekarang ${r.join(', ')}).`)
      for (const [i, baris] of b.baris.entries()) {
        const suku = perkataan(baris).reduce((s, w) => s + bilSukuKata(w), 0)
        if (suku < 8 || suku > 12) amaran(`Baris ${i + 1} pantun ada ${suku} suku kata (biasanya 8 hingga 12).`)
      }
    }
  }

  const profil = profilTahun(tahun)
  const murid = teksMurid(b)
  if (b.jenis !== 'puisi') {
    for (const ayat of murid.flatMap(pecahAyat)) {
      const n = perkataan(ayat).length
      if (n > profil.maksPerkataanAyat) {
        amaran(`Ayat terlalu panjang untuk Tahun ${tahun} (${n} perkataan, had ${profil.maksPerkataanAyat}): "${ayat.slice(0, 60)}".`)
        break
      }
    }
  }
  const panjang = [...new Set(murid.flatMap(perkataan).filter((w) => w === w.toLowerCase() && bilSukuKata(w) > profil.maksSukuKata))]
  if (panjang.length) amaran(`Perkataan panjang untuk Tahun ${tahun}: ${panjang.slice(0, 5).join(', ')}.`)

  const semua = teksSemua(b)
  const tidakDikenal = new Set<string>()
  const meN = new Set<string>()
  for (const ayat of semua.flatMap(pecahAyat)) {
    for (const [i, w] of perkataan(ayat).entries()) {
      // Kata nama khas (huruf besar di tengah ayat) tidak disemak ejaannya.
      if (i > 0 && w[0] !== w[0]!.toLowerCase()) continue
      if (kamus.has(w.toLowerCase())) continue
      if (salahMeN(w)) meN.add(w)
      else if (!dalamKamus(kamus, w)) tidakDikenal.add(w.toLowerCase())
    }
    // Perkataan tunggal, pilihan jawapan dan kepingan susun bukan ayat.
    if (/^\p{Ll}/u.test(ayat) && /[.!?]$/.test(ayat) && perkataan(ayat).length > 1) amaran(`Ayat mesti bermula dengan huruf besar: "${ayat.slice(0, 40)}".`)
    for (const nama of KATA_NAMA_KHAS) if (new RegExp(`\\b${nama}\\b`).test(ayat)) amaran(`"${nama}" ialah kata nama khas dan perlu huruf besar.`)
  }
  if (meN.size) amaran(`Bentuk imbuhan meN- tidak betul: ${[...meN].join(', ')}.`)
  if (tidakDikenal.size) amaran(`Perkataan tidak ditemui dalam senarai kata: ${[...tidakDikenal].slice(0, 6).join(', ')}.`)
  for (const s of semua.flatMap(salahPenjodoh)) amaran(s)
  return m
}
