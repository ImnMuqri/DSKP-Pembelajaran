import { migrasi } from '../db/migrasi.ts'
import { bukaPangkalan } from '../db/pangkalan.ts'
import { bacaKonfig } from '../konfig.ts'

const pool = bukaPangkalan(bacaKonfig().pangkalan)
const baharu = await migrasi(pool)
console.log(baharu.length ? `Migrasi dijalankan: ${baharu.join(', ')}` : 'Tiada migrasi baharu.')
await pool.end()
