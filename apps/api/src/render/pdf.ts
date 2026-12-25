import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { createElement as h, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium, type Browser } from 'playwright'
import { bahagiHalaman, type Dokumen, type Salinan } from '@bahan/kongsi'
import { AliranUkur, CSS_CETAK, Halaman, TINGGI_KANDUNGAN_MM, binaAliran, type MetaCetak } from '@bahan/blok'

const require = createRequire(import.meta.url)

/** Andika dibenamkan supaya PDF sama di setiap mesin. Huruf "a" satu tingkat untuk pembaca awal. */
function cssFon(): string {
  const folder = join(dirname(require.resolve('@fontsource/andika/package.json')), 'files')
  return (['normal', 'italic'] as const).flatMap((gaya) => ([400, 700] as const).map((berat) => {
    const data = readFileSync(join(folder, `andika-latin-${berat}-${gaya}.woff2`)).toString('base64')
    return `@font-face{font-family:'Andika';font-style:${gaya};font-weight:${berat};src:url(data:font/woff2;base64,${data}) format('woff2')}`
  })).join('\n')
}
let fon: string | undefined

const dokumenHtml = (badan: ReactNode) =>
  `<!doctype html><html lang="ms"><head><meta charset="utf-8"><style>${(fon ??= cssFon())}\n${CSS_CETAK}\nbody{margin:0;background:#fff}</style></head><body>${renderToStaticMarkup(badan as never)}</body></html>`

/** Pelayar ditutup selepas tempoh ini tanpa eksport. Chromium memegang ratusan MB, dan Railway mengecaj memori setiap minit. */
const TUTUP_SELEPAS_MS = 3 * 60_000

/** Satu pelayar dikongsi oleh semua eksport dalam proses pekerja, dibuka apabila perlu dan ditutup apabila lama tidak digunakan. */
export class PemaparPdf {
  private pelayar: Promise<Browser> | null = null
  /** Bilangan render yang sedang berjalan. Pelayar tidak pernah ditutup semasa ia lebih daripada sifar. */
  private aktif = 0
  private pemasa: NodeJS.Timeout | undefined
  private tutupSelepasMs: number

  constructor(tutupSelepasMs = TUTUP_SELEPAS_MS) {
    this.tutupSelepasMs = tutupSelepasMs
  }

  private async dapat(): Promise<Browser> {
    const sedia = this.pelayar
    if (sedia) {
      const p = await sedia.catch(() => null)
      if (p?.isConnected()) return p
      if (this.pelayar === sedia) this.pelayar = null
    }
    // --disable-dev-shm-usage: dalam bekas (Railway), /dev/shm kecil (64 MB lazimnya); Chromium guna /tmp dan tidak ranap.
    this.pelayar ??= chromium.launch({ args: ['--font-render-hinting=none', '--disable-dev-shm-usage'] })
    return this.pelayar
  }

  /** Pelayar yang gagal mungkin rosak walaupun masih bersambung ("Target crashed"). Cubaan seterusnya membuka yang baharu. */
  private async buang(rosak: Browser) {
    if (this.pelayar && (await this.pelayar.catch(() => null)) === rosak) this.pelayar = null
    await rosak.close().catch(() => {})
  }

  async render(dok: Dokumen, meta: MetaCetak, salinan: Salinan): Promise<{ pdf: Buffer; halaman: number }> {
    this.aktif++
    clearTimeout(this.pemasa)
    try {
      return await this.paparkan(dok, meta, salinan)
    } finally {
      if (--this.aktif === 0) {
        this.pemasa = setTimeout(() => void this.tutup().catch(() => {}), this.tutupSelepasMs)
        this.pemasa.unref()
      }
    }
  }

  private async paparkan(dok: Dokumen, meta: MetaCetak, salinan: Salinan): Promise<{ pdf: Buffer; halaman: number }> {
    const pelayar = await this.dapat()
    const konteks = await pelayar.newContext({ javaScriptEnabled: true })
    try {
      const page = await konteks.newPage()
      const item = binaAliran(dok, meta, salinan)
      // 1. Ukur setiap item pada lebar kandungan A4, dengan fon sebenar.
      await page.setContent(dokumenHtml(h(AliranUkur, { item, tahun: meta.permintaan.tahun })), { waitUntil: 'load' })
      await page.evaluate(() => document.fonts.ready)
      const tinggi = await page.$$eval('.ck-item', (el) => el.map((e) => (e.getBoundingClientRect().height * 25.4) / 96))
      // 2. Fungsi pembahagian yang sama dengan pratonton web, supaya pemisah halaman sepadan.
      const hal = bahagiHalaman(item.map((x, i) => ({ tinggi: tinggi[i] ?? 0, ikutSeterusnya: x.ikutSeterusnya, mulaHalaman: x.mulaHalaman })), TINGGI_KANDUNGAN_MM)
      const halaman = hal.map((indeks, n) => h(Halaman, {
        key: n, meta, no: n + 1, jumlah: hal.length,
        children: indeks.map((i) => h('div', { key: item[i]!.kunci, className: 'ck-item' }, item[i]!.nod)),
      }))
      await page.setContent(dokumenHtml(halaman), { waitUntil: 'load' })
      await page.evaluate(() => document.fonts.ready)
      const pdf = await page.pdf({ format: 'A4', printBackground: true, margin: { top: '0', right: '0', bottom: '0', left: '0' }, preferCSSPageSize: true })
      return { pdf: Buffer.from(pdf), halaman: hal.length }
    } catch (e) {
      await this.buang(pelayar)
      throw e
    } finally {
      await konteks.close().catch(() => {})
    }
  }

  async tutup() {
    clearTimeout(this.pemasa)
    // Dikosongkan sebelum menunggu, supaya eksport yang bermula semasa penutupan membuka pelayar baharu.
    const lama = this.pelayar
    this.pelayar = null
    if (lama) await (await lama).close()
  }
}
