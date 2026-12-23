import { resolve } from 'node:path'
import { chip } from './bayar/chip.ts'
import { sapuan } from './bayar/kitaran.ts'
import { pintuPalsu } from './bayar/palsu.ts'
import { bukaPangkalan } from './db/pangkalan.ts'
import { bacaKonfig } from './konfig.ts'
import { mulaGelung, type KonteksPekerja } from './pekerja/gelung.ts'
import { penulisClaude } from './pekerja/penulis-claude.ts'
import { penulisContoh } from './pekerja/penulis-contoh.ts'
import { muatKamus } from './pekerja/penyemak.ts'
import { Prompt } from './pekerja/prompt.ts'
import { pengendaliEksport } from './render/eksport.ts'
import { penghantarLog, penghantarResend } from './emel/resend.ts'
import { PemaparPdf } from './render/pdf.ts'
import { binaStoran } from './storan.ts'

const konfig = bacaKonfig()
const pool = bukaPangkalan(konfig.pangkalan)
const prompt = new Prompt()
const pdf = new PemaparPdf()
const log = {
  info: (o: object, m?: string) => console.log(JSON.stringify({ tahap: 'info', m, ...o })),
  warn: (o: object, m?: string) => console.warn(JSON.stringify({ tahap: 'amaran', m, ...o })),
  error: (o: object, m?: string) => console.error(JSON.stringify({ tahap: 'ralat', m, ...o, err: String((o as { err?: unknown }).err ?? '') })),
}
if (!konfig.anthropic && konfig.produksi) throw new Error('ANTHROPIC_API_KEY diperlukan dalam produksi.')

// Pintu palsu hanya tanpa kunci CHIP dan di luar produksi (bacaKonfig sudah menolak produksi tanpa kunci).
if (!konfig.chip && konfig.produksi) throw new Error('CHIP diperlukan dalam produksi')
const ktx: KonteksPekerja = {
  pool, konfig, log,
  pintu: konfig.chip ? chip(konfig.chip, fetch, log) : pintuPalsu(konfig.urlApi),
  storan: binaStoran(konfig),
  penulis: konfig.anthropic ? penulisClaude(konfig.anthropic, prompt) : penulisContoh(),
  kamus: muatKamus(resolve(import.meta.dirname, '../../../data/bahasa/perkataan.txt')),
  versiPrompt: prompt.versi,
  eksport: pengendaliEksport(pdf),
  penghantar: konfig.resend ? penghantarResend(konfig.resend) : penghantarLog(log),
}
log.info({ penulis: ktx.penulis.model, prompt: prompt.versi, serentak: konfig.serentak }, 'pekerja bermula')
const gelung = mulaGelung(ktx, konfig.serentak)

// Sapuan langganan: setiap 15 minit, sekali ketika bermula, dan dilangkau jika yang sebelumnya masih berjalan.
const MINIT_SAPUAN = 15
let sapuanBerjalan: Promise<void> | null = null
let berhenti = false
const sapu = () => {
  if (sapuanBerjalan || berhenti) return
  sapuanBerjalan = (async () => {
    try {
      log.info(await sapuan(ktx), 'sapuan langganan')
    } catch (e) {
      log.error({ kod: (e as { code?: string })?.code }, 'sapuan langganan gagal')
    }
  })().finally(() => {
    sapuanBerjalan = null
  })
}
sapu()
const pemasaSapuan = setInterval(sapu, MINIT_SAPUAN * 60_000)

for (const isyarat of ['SIGINT', 'SIGTERM'] as const) {
  process.once(isyarat, async () => {
    log.info({ isyarat }, 'menghabiskan kerja yang sedang berjalan')
    berhenti = true
    clearInterval(pemasaSapuan)
    // Sapuan yang sedang mengecaj mesti habis dahulu: jika tidak, caj yang berjaya boleh tinggal tanpa id CHIP.
    await sapuanBerjalan
    await gelung.henti()
    await pdf.tutup()
    await pool.end()
    process.exit(0)
  })
}
