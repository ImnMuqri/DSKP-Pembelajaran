import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { KEMAHIRAN, LABEL_JENIS, profilTahun, type Blok } from '@bahan/kongsi'
import type { KonteksJana, RangkaBahagian, SoalanTanpaJawapan } from './penulis.ts'
import { FORMAT_JAWAPAN } from './pengesah.ts'
import { arahanResipi } from './resepi.ts'

export const FOLDER_PROMPT = resolve(import.meta.dirname, '../../prompts')

/** Teks guru dihantar sebagai data: tag dibuang supaya ia tidak boleh menutup blok <nota_guru>. */
export const bersihNota = (nota: string) => nota.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500)

export class Prompt {
  private fail = new Map<string, string>()
  /** Hash semua fail prompt. Disimpan pada setiap dokumen sebagai versi prompt. */
  readonly versi: string

  constructor(folder = FOLDER_PROMPT) {
    const hash = createHash('sha256')
    for (const nama of (readdirSync(folder, { recursive: true, encoding: 'utf8' }) as string[]).map((n) => n.replaceAll('\\', '/')).sort()) {
      const p = join(folder, nama)
      if (!/\.(md|json)$/.test(nama) || nama.endsWith('README.md')) continue
      const isi = readFileSync(p, 'utf8').replace(/\r\n/g, '\n').trim()
      this.fail.set(nama, isi)
      hash.update(`${nama}\n${isi}\n`)
    }
    if (!this.fail.has('asas.md')) throw new Error(`Fail prompt asas tiada di ${folder}`)
    this.versi = hash.digest('hex').slice(0, 12)
  }

  private baca = (nama: string) => this.fail.get(nama) ?? ''

  /** Lapisan 1 hingga 7, sama bagi setiap panggilan untuk satu dokumen supaya boleh dicache. */
  sistem(k: KonteksJana): string {
    const p = k.permintaan
    const profil = profilTahun(p.tahun)
    const lapisan = [
      this.baca('asas.md'),
      [
        `## Tahun ${p.tahun}`,
        this.baca(`tahun/${p.tahun}.md`),
        `Had: paling banyak ${profil.maksPerkataanAyat} perkataan seayat; perkataan paling banyak ${profil.maksSukuKata} suku kata; petikan ${profil.petikan.min} hingga ${profil.petikan.maks} perkataan.`,
      ].join('\n'),
      [
        `## Kurikulum: ${KEMAHIRAN[p.kemahiran]}`,
        ...k.sk.map((s) => `SK ${s.kod} ${s.tajuk}`),
        ...k.sp.map((s) => `SP ${s.kod}: ${s.pernyataan}${s.butiran.length ? ` (${s.butiran.join(', ')})` : ''}`),
        ...(p.jenis === 'soalan_pentaksiran' ? ['Deskriptor TP:', ...k.tp.map((t) => `TP${t.tahap}: ${t.pernyataan}`)] : []),
      ].join('\n'),
      ['## Tema', ...k.tema.map((t) => `${t.nama}: contoh situasi ${t.situasi.join('; ')}`)].join('\n'),
      [`## ${LABEL_JENIS[p.jenis]}`, this.baca(`jenis/${p.jenis}.md`), arahanResipi(p), this.gaya(k)].join('\n'),
      ['## Jenis blok yang dibenarkan', ...k.blokDibenarkan.map((j) => `- ${this.baca(`blok/${j}.md`)}`)].join('\n'),
      this.pembetulan(k),
      this.contoh(k),
    ]
    return lapisan.filter(Boolean).join('\n\n')
  }

  /** Kreativiti rendah untuk tatabahasa dan fonik, lebih tinggi untuk cerita dan puisi. */
  gaya(k: KonteksJana): string {
    return this.kreatif(k)
      ? 'Gaya: anda boleh kreatif dalam jalan cerita, watak dan imej puisi, asalkan bahasa kekal dalam had Tahun.'
      : 'Gaya: pilih contoh yang lazim, tepat dan biasa ditemui murid. Jangan cuba menjadi kreatif; ketepatan bahasa paling penting.'
  }
  kreatif(k: KonteksJana): boolean {
    const p = k.permintaan
    if (p.kemahiran === 5) return false
    if (p.jenis === 'bahan_mengajar') return p.pilihan.subjenis === 'petikan_bacaan' || p.pilihan.subjenis === 'puisi'
    return p.kemahiran === 4 || p.kemahiran === 2
  }

  /** Kesilapan yang pernah dilaporkan guru dan disahkan admin. */
  private pembetulan(k: KonteksJana): string {
    if (!k.pembetulan?.length) return ''
    return [
      '## Pembetulan daripada guru',
      'Kesilapan ini pernah berlaku dalam bahan sebelum ini dan telah disahkan. Patuhi setiap satu dalam semua kandungan dan jawapan.',
      ...k.pembetulan.map((t) => `- ${bersihNota(t)}`),
    ].join('\n')
  }

  private contoh(k: KonteksJana): string {
    const c = this.fail.get(`contoh/${k.permintaan.jenis}-k${k.permintaan.kemahiran}.json`)
    return c ? `## Contoh keluaran yang diluluskan guru\n${c}` : ''
  }

  dokumen(): string {
    return 'Tulis keseluruhan dokumen mengikut resipi di atas. Kembalikan senarai bahagian.'
  }

  rangka(): string {
    return 'Tulis rangka dokumen sahaja, belum kandungan. Bagi setiap bahagian beri tajuk, tema (atau null), jenis blok yang akan digunakan, bilangan soalan, kod SP dan TP (kosongkan jika bukan pentaksiran). Rangka mesti memenuhi resipi di atas sepenuhnya.'
  }

  bahagian(r: RangkaBahagian): string {
    return [
      'Tulis satu bahagian sahaja mengikut rangka ini. Kembalikan senarai dengan satu bahagian.',
      `Tajuk: ${r.tajuk}`,
      `Tema: ${r.tema ?? 'tiada'}`,
      `Jenis blok: ${r.jenisBlok.join(', ')}`,
      `Bilangan soalan (blok soalan): ${r.bilSoalan}`,
      `SP: ${r.sp.join(', ')}`,
      r.tp.length ? `TP: ${r.tp.join(', ')}` : '',
    ].filter(Boolean).join('\n')
  }

  blok(b: Blok, panduan: { nota?: string; sebab?: string[] }): string {
    const { id: _id, imej: _imej, ...isi } = b
    return [
      `Tulis semula blok ini. Jenis blok mesti kekal "${b.jenis}" dan SP mesti dipilih daripada ${b.sp.join(', ')}. Kembalikan satu blok sahaja.`,
      `Blok semasa:\n${JSON.stringify(isi)}`,
      panduan.sebab?.length ? `Masalah yang mesti dibetulkan:\n${panduan.sebab.map((s) => `- ${s}`).join('\n')}` : '',
      panduan.nota ? `<nota_guru>${bersihNota(panduan.nota)}</nota_guru>` : '',
    ].filter(Boolean).join('\n\n')
  }

  penyemakSistem(k: KonteksJana): string {
    return [
      `Anda guru Bahasa Melayu Tahun ${k.permintaan.tahun} yang menyemak lembaran kerja. Jawab setiap soalan sendiri dengan tepat. Gunakan bahan rujukan (petikan, dialog, puisi, nota, jadual, skrip) jika soalan merujuknya.`,
      'Format jawapan mengikut jenis soalan:',
      ...Object.entries(FORMAT_JAWAPAN).map(([j, f]) => `- ${j}: ${f}`),
      'Kembalikan satu jawapan bagi setiap id soalan.',
    ].join('\n')
  }

  penyemak(soalan: SoalanTanpaJawapan[], bahan: Blok[]): string {
    return [
      bahan.length ? `Bahan rujukan:\n${bahan.map((b) => JSON.stringify({ ...b, imej: undefined })).join('\n')}` : '',
      `Soalan:\n${soalan.map((s) => JSON.stringify(s)).join('\n')}`,
    ].filter(Boolean).join('\n\n')
  }
}
