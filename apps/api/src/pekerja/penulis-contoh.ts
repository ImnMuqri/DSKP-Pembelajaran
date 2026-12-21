/**
 * Penulis luar talian yang menghasilkan kandungan sampel yang sah bagi setiap jenis blok.
 * Untuk pembangunan, ujian dan demo tanpa kunci API. Dokumen yang dihasilkan bertanda model "contoh".
 */
import { adalahSoalan, pecahSukuKata, type Blok, type JenisBlok, type Permintaan } from '@bahan/kongsi'
import { kodJawapan } from './pengesah.ts'
import type { BahagianMentah, KonteksJana, Penulis, RangkaBahagian } from './penulis.ts'
import { tanpaJawapan } from './penulis.ts'

const PERKATAAN = ['buku', 'meja', 'rumah', 'sekolah', 'pantai', 'kucing', 'bola', 'makan', 'baju', 'kereta']
const WATAK = [['Ibu', 'memasak nasi'], ['Ayah', 'membaca buku'], ['Adik', 'bermain bola'], ['Kakak', 'menyapu lantai']] as const
const putar = <T>(a: readonly T[], n: number) => [...a.slice(n % a.length), ...a.slice(0, n % a.length)]

type Mentah = Record<string, unknown> & { jenis: JenisBlok }
const tetap = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]))

function contohBlok(jenis: JenisBlok, i: number, tema: string): Omit<Mentah, 'sp' | 'tp' | 'markah'> {
  const w = PERKATAAN[i % PERKATAAN.length]!
  const [siapa, buat] = WATAK[i % WATAK.length]!
  switch (jenis) {
    case 'petikan':
      return { jenis, tajuk: `Hari Bersama Keluarga`, genre: 'cerita', teks: 'Aiman tinggal bersama keluarganya. Ibu memasak nasi. Ayah membaca buku. Adik bermain bola. Kakak menyapu lantai. Mereka gembira.' }
    case 'dialog':
      return { jenis, baris: [{ watak: 'Mei Ling', ucapan: 'Selamat pagi, Arjun.' }, { watak: 'Arjun', ucapan: 'Selamat pagi. Mari kita ke kelas.' }] }
    case 'puisi':
      return {
        jenis, bentuk: 'pantun_4_kerat', maksud: 'Murid yang baru belajar meminta tunjuk ajar apabila tersalah.',
        baris: ['Buah cempedak di luar pagar,', 'Ambil galah tolong jolokkan;', 'Saya budak baru belajar,', 'Kalau salah tolong tunjukkan.'],
      }
    case 'kad_imbasan':
      return { jenis, kad: putar(PERKATAAN, i).slice(0, 4).map((p) => ({ perkataan: p, sukuKata: pecahSukuKata(p) })) }
    case 'nota':
      return { jenis, tajuk: `Kata Nama Am`, penerangan: 'Kata nama am ialah nama benda, haiwan atau tempat yang umum.', contoh: ['Adik membaca buku.', 'Kucing itu comel.'] }
    case 'jadual':
      return { jenis, kepala: ['Kata dasar', 'Imbuhan', 'Perkataan baharu'], baris: [['baca', 'meN-', 'membaca'], ['main', 'ber-', 'bermain']] }
    case 'skrip_guru':
      return { jenis, teks: `Dengar baik-baik. ${siapa} sedang ${buat} di rumah. Semua ahli keluarga membantu.` }
    case 'objektif': {
      const betul = WATAK[i % WATAK.length]![0]
      const pilihan = putar(WATAK.map((x) => x[0]), i + (i % 3))
      return { jenis, soalan: `Siapakah yang ${buat}?`, pilihan, jawapan: 'ABCD'[pilihan.indexOf(betul)] }
    }
    case 'isi_kosong':
      return { jenis, ayat: `${siapa} ___ di rumah.`, bankPerkataan: ['memasak nasi', 'membaca buku', 'bermain bola', 'menyapu lantai'].slice(0, 4), jawapan: [buat] }
    case 'padanan':
      return { jenis, kiri: ['Ibu', 'Ayah', 'Adik'], kanan: ['bermain bola', 'memasak nasi', 'membaca buku'], jawapan: [2, 3, 1] }
    case 'betul_salah':
      return i % 2 === 0
        ? { jenis, pernyataan: `${siapa} ${buat}.`, jawapan: true }
        : { jenis, pernyataan: `${siapa} tidur di dalam kelas.`, jawapan: false }
    case 'susun': {
      const jawapan = [siapa, ...buat.split(' ')]
      return { jenis, unit: 'perkataan', jawapan, item: [...jawapan.slice(1), jawapan[0]!] }
    }
    case 'pecah_suku_kata':
      return { jenis, perkataan: w, jawapan: pecahSukuKata(w) }
    case 'jawapan_pendek': {
      const benda = buat.split(' ')[1]!
      return { jenis, soalan: `Apakah yang ${siapa.toLowerCase()} lakukan?`, jawapan: `${siapa} ${buat}.`, kataKunci: [benda] }
    }
    case 'bina_ayat':
      return { jenis, perkataan: 'rajin', jawapan: 'Siti seorang murid yang rajin.' }
    case 'penulisan':
      return { jenis, arahan: `Tulis tiga ayat tentang ${tema.toLowerCase()}.`, panduan: ['Siapa', 'Di mana', 'Apa yang dilakukan'], kriteria: ['Ayat lengkap', 'Ejaan betul', 'Tanda baca betul'] }
    case 'tugasan_lisan':
      return { jenis, aktiviti: 'Bercerita kepada rakan.', rangsangan: `Ceritakan satu aktiviti tentang ${tema.toLowerCase()}.`, kriteria: ['Sebutan jelas', 'Ayat lengkap'] }
  }
}

/** Rangka tetap yang memenuhi resipi setiap jenis. */
export function rangkaContoh(p: Permintaan, dibenarkan: JenisBlok[]): RangkaBahagian[] {
  const soalan = dibenarkan.filter(adalahSoalan)
  const kandungan = dibenarkan.filter((j) => !adalahSoalan(j))
  const bahagi = (n: number, k: number) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0))
  const asas = { sp: p.sp, tp: [] as number[], tema: null as string | null }
  const huruf = (i: number) => `Bahagian ${'ABCDEFGH'[i]}`
  switch (p.jenis) {
    case 'lembaran_kerja': {
      const k = Math.max(1, Math.min(soalan.length, p.pilihan.bilSoalan >= 9 ? 3 : 2))
      return bahagi(p.pilihan.bilSoalan, k).map((n, i) => ({ ...asas, tajuk: huruf(i), jenisBlok: [soalan[i]!], bilSoalan: n }))
    }
    case 'soalan_pentaksiran': {
      const tp = [...p.pilihan.tp].sort()
      return bahagi(p.pilihan.bilSoalan, tp.length).map((n, i) => ({ ...asas, tajuk: `${huruf(i)} (TP${tp[i]})`, tp: [tp[i]!], jenisBlok: [soalan[i % soalan.length]!], bilSoalan: n }))
    }
    case 'modul_latihan':
      return p.tema.flatMap((tema) => Array.from({ length: p.pilihan.latihanSetema }, (_, i) => ({
        ...asas, tema, tajuk: `${tema}: Latihan ${i + 1}`, jenisBlok: [...(i === 0 ? ['nota' as const] : []), soalan[i % soalan.length]!], bilSoalan: 3,
      })))
    case 'bahan_mengajar':
      return [{ ...asas, tajuk: 'Bahan Pengajaran', jenisBlok: [...kandungan, ...soalan], bilSoalan: soalan.length ? 3 : 0 }]
  }
}

export function penulisContoh(): Penulis {
  let n = 0
  /** Penyemak contoh "mengingati" jawapan yang ditulisnya, dikunci pada isi soalan tanpa jawapan. */
  const ingat = new Map<string, string>()
  const kunci = (b: Record<string, unknown>) => {
    const { id: _id, ...x } = tanpaJawapan(b as Blok) as Record<string, unknown>
    return JSON.stringify(Object.keys(x).sort().map((k) => [k, x[k]]))
  }

  function buat(k: KonteksJana, jenis: JenisBlok, sp: string[], tp: number | null, tema: string): Mentah {
    const b = { ...contohBlok(jenis, n++, tema), sp: [sp[n % sp.length]!], tp, markah: k.permintaan.jenis === 'soalan_pentaksiran' && adalahSoalan(jenis) ? 2 : null } as unknown as Mentah
    if (adalahSoalan(jenis)) ingat.set(kunci(b), kodJawapan({ ...b, id: '' } as unknown as Blok))
    return b
  }

  function tulisBahagian(k: KonteksJana, r: RangkaBahagian): BahagianMentah {
    const tema = r.tema ?? k.tema[0]?.nama ?? 'Keluarga'
    const isi = r.jenisBlok.filter((j) => !adalahSoalan(j)).map((j) => buat(k, j, r.sp, null, tema))
    const jenisSoalan = r.jenisBlok.filter(adalahSoalan)
    const soalan = Array.from({ length: r.bilSoalan }, (_, i) => buat(k, jenisSoalan[i % jenisSoalan.length]!, r.sp, r.tp[0] ?? null, tema))
    return { tajuk: r.tajuk, arahan: 'Jawab semua soalan.', tema: r.tema, blok: [...isi, ...soalan] }
  }

  return {
    model: 'contoh',
    async rangka(k) {
      return rangkaContoh(k.permintaan, k.blokDibenarkan)
    },
    async bahagian(k, rangka) {
      return (rangka ? [rangka] : rangkaContoh(k.permintaan, k.blokDibenarkan)).map((r) => tulisBahagian(k, r))
    },
    async blok(k, blok) {
      // Jana semula mesti menghasilkan sesuatu yang berbeza daripada blok semasa.
      const { id: _id, imej: _imej, ...lama } = blok
      for (let i = 0; ; i++) {
        const b = buat(k, blok.jenis, blok.sp, blok.tp, k.tema[0]?.nama ?? 'Keluarga')
        const calon = { ...b, sp: lama.sp }
        if (tetap(calon) !== tetap(lama) || i > 20) return calon
      }
    },
    async jawab(_k, soalan) {
      return soalan.map((s) => ({ id: s.id, jawapan: ingat.get(kunci(s)) ?? '' }))
    },
  }
}
