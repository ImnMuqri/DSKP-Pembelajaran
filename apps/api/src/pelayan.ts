import { binaAplikasi } from './aplikasi.ts'
import { bukaPangkalan } from './db/pangkalan.ts'
import { bacaKonfig } from './konfig.ts'
import { binaStoran } from './storan.ts'

const konfig = bacaKonfig()
const pool = bukaPangkalan(konfig.pangkalan)
const app = await binaAplikasi({ pool, konfig, storan: binaStoran(konfig) }, true)
await app.listen({ port: konfig.port, host: '0.0.0.0' })

for (const isyarat of ['SIGINT', 'SIGTERM'] as const) {
  process.once(isyarat, async () => {
    await app.close()
    await pool.end()
    process.exit(0)
  })
}
