/** Import fail kurikulum. Tanpa --sahkan, hanya paparkan perbezaan. Contoh: npm run kurikulum:import -- --sahkan */
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { bukaPangkalan } from '../db/pangkalan.ts'
import { bacaKonfig } from '../konfig.ts'
import { importKurikulum } from '../kurikulum.ts'

const sahkan = process.argv.includes('--sahkan')
const fail = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const akar = resolve(import.meta.dirname, '../../../../data/kurikulum')
const semua = fail.length ? fail.map((f) => resolve(f)) : readdirSync(akar, { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.json')).map((f) => join(akar, f))

const pool = bukaPangkalan(bacaKonfig().pangkalan)
for (const f of semua.sort()) {
  const b = await importKurikulum(pool, JSON.parse(readFileSync(f, 'utf8')), { sahkan })
  console.log(`${b.versi} ${b.subjek} Tahun ${b.tahun}: ${b.tambah.length} baharu, ${b.ubah.length} berubah, ${b.sama} sama, ${b.tiadaDalamFail.length} tiada dalam fail`)
  for (const u of b.ubah) console.log(`  ubah ${u.kod}: "${u.lama}" -> "${u.baharu}"`)
  for (const k of b.tiadaDalamFail) console.log(`  tiada dalam fail: ${k} (tidak dipadam)`)
}
console.log(sahkan ? 'Import selesai.' : 'Pratonton sahaja. Tambah --sahkan untuk menyimpan.')
await pool.end()
