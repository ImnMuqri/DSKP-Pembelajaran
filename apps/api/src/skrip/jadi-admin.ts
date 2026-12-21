/** Jadikan pengguna sedia ada admin. Contoh: npm run jadi-admin -- cikgu@moe-dl.edu.my */
import { bukaPangkalan, laksana } from '../db/pangkalan.ts'
import { bacaKonfig } from '../konfig.ts'

const emel = process.argv[2]
if (!emel) throw new Error('Beri emel pengguna.')
const pool = bukaPangkalan(bacaKonfig().pangkalan)
const h = await laksana(pool, `UPDATE pengguna SET peranan='admin' WHERE emel=?`, [emel])
console.log(h.affectedRows ? `${emel} kini admin.` : `Tiada pengguna dengan emel ${emel}. Log masuk sekali dahulu.`)
await pool.end()
