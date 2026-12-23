import { binaAplikasi } from './aplikasi.ts'
import { chip } from './bayar/chip.ts'
import { pintuPalsu } from './bayar/palsu.ts'
import { bukaPangkalan } from './db/pangkalan.ts'
import { bacaKonfig } from './konfig.ts'
import { binaStoran } from './storan.ts'

const konfig = bacaKonfig()
const pool = bukaPangkalan(konfig.pangkalan)
// Pintu palsu hanya tanpa kunci CHIP dan di luar produksi (bacaKonfig sudah menolak produksi tanpa kunci).
if (!konfig.chip && konfig.produksi) throw new Error('CHIP diperlukan dalam produksi')
const pintu = konfig.chip ? chip(konfig.chip) : pintuPalsu(konfig.urlApi)
const app = await binaAplikasi({ pool, konfig, storan: binaStoran(konfig), pintu }, true)
// '::' menerima IPv6 dan IPv4: rangkaian persendirian Railway (laluan dari Caddy web) mungkin IPv6 sahaja.
await app.listen({ port: konfig.port, host: '::' })

for (const isyarat of ['SIGINT', 'SIGTERM'] as const) {
  process.once(isyarat, async () => {
    await app.close()
    await pool.end()
    process.exit(0)
  })
}
