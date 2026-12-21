import { resolve } from 'node:path'
import { bukaPangkalan } from './db/pangkalan.ts'
import { bacaKonfig } from './konfig.ts'
import { mulaGelung, type KonteksPekerja } from './pekerja/gelung.ts'
import { penulisClaude } from './pekerja/penulis-claude.ts'
import { penulisContoh } from './pekerja/penulis-contoh.ts'
import { muatKamus } from './pekerja/penyemak.ts'
import { Prompt } from './pekerja/prompt.ts'
import { pengendaliEksport } from './render/eksport.ts'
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

const ktx: KonteksPekerja = {
  pool, konfig, log,
  storan: binaStoran(konfig),
  penulis: konfig.anthropic ? penulisClaude(konfig.anthropic, prompt) : penulisContoh(),
  kamus: muatKamus(resolve(import.meta.dirname, '../../../data/bahasa/perkataan.txt')),
  versiPrompt: prompt.versi,
  eksport: pengendaliEksport(pdf),
}
log.info({ penulis: ktx.penulis.model, prompt: prompt.versi, serentak: konfig.serentak }, 'pekerja bermula')
const gelung = mulaGelung(ktx, konfig.serentak)

for (const isyarat of ['SIGINT', 'SIGTERM'] as const) {
  process.once(isyarat, async () => {
    log.info({ isyarat }, 'menghabiskan kerja yang sedang berjalan')
    await gelung.henti()
    await pdf.tutup()
    await pool.end()
    process.exit(0)
  })
}
