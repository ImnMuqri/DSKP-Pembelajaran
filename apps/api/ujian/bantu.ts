import { readFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import mysql from 'mysql2/promise'
import type { Dokumen } from '@bahan/kongsi'
import { binaAplikasi } from '../src/aplikasi.ts'
import type { PintuBayar } from '../src/bayar/pintu.ts'
import { pintuPalsu } from '../src/bayar/palsu.ts'
import { bacaKonfig, type Konfig } from '../src/konfig.ts'
import { migrasi } from '../src/db/migrasi.ts'
import { bukaPangkalan, laksana } from '../src/db/pangkalan.ts'
import { importKurikulum } from '../src/kurikulum.ts'
import { storanTempatan } from '../src/storan.ts'

const URL_ASAS = process.env.DATABASE_URL_UJIAN ?? 'mysql://root:root@127.0.0.1:3307/bahancikgu_ujian'

export const KANDUNGAN: Dokumen = {
  bahagian: [{
    id: 'b1', tajuk: 'Bahagian A', arahan: 'Jawab semua soalan.', tema: null,
    blok: [
      { jenis: 'objektif', id: 's1', sp: ['2.1.1'], tp: null, markah: null, imej: null, soalan: 'Siapakah yang memasak?', pilihan: ['Ibu', 'Ayah', 'Adik', 'Nenek'], jawapan: 'A' },
      { jenis: 'betul_salah', id: 's2', sp: ['2.1.1'], tp: null, markah: null, imej: null, pernyataan: 'Ali makan malam bersama keluarga.', jawapan: true },
    ],
  }],
}

export const PERMINTAAN = {
  jenis: 'lembaran_kerja', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'],
  pilihan: { bilSoalan: 8, aras: 'mudah', latihan: [], skema: true, kepala: true },
}

export function bacaFailKurikulum(tahun: number) {
  return JSON.parse(readFileSync(join(import.meta.dirname, `../../../data/kurikulum/KSSR2017/BM_SK/tahun-${tahun}.json`), 'utf8'))
}

/** Pangkalan ujian bersih dengan kurikulum Tahun 1 hingga 3 diimport. */
export async function sediaPangkalan() {
  const u = new URL(URL_ASAS)
  const nama = u.pathname.slice(1)
  const admin = await mysql.createConnection({ host: u.hostname, port: Number(u.port), user: u.username, password: u.password, allowPublicKeyRetrieval: true })
  await admin.query(`DROP DATABASE IF EXISTS \`${nama}\``)
  await admin.query(`CREATE DATABASE \`${nama}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await admin.end()
  const pool = bukaPangkalan(URL_ASAS)
  await migrasi(pool)
  for (const t of [1, 2, 3]) await importKurikulum(pool, bacaFailKurikulum(t), { sahkan: true })
  return pool
}

export async function kosongkanPengguna(pool: mysql.Pool) {
  for (const t of ['guna_ai', 'kod_promo_guna', 'kod_promo', 'lejar', 'kantung', 'pengasas', 'pembayaran', 'langganan', 'pembetulan', 'maklum_balas', 'fail_eksport', 'kerja', 'dokumen_sp', 'dokumen', 'penggunaan', 'sesi', 'pengguna']) await laksana(pool, `DELETE FROM ${t}`)
}

export function konfigUjian(ubah: Partial<Konfig> = {}): Konfig {
  return {
    ...bacaKonfig({ NODE_ENV: 'test', DEV_LOGIN: '1' } as NodeJS.ProcessEnv),
    pangkalan: URL_ASAS,
    hadHarian: 3,
    hadBlok: 5,
    ...ubah,
  }
}

/** `pintu` yang dikembalikan ialah pintu palsu (untuk `tanda`); `tambahan.pintu` menggantikan yang dipasang pada aplikasi. */
export async function aplikasiUjian(pool: mysql.Pool, ubah: Partial<Konfig> = {}, tambahan: { pintu?: PintuBayar } = {}) {
  const konfig = konfigUjian(ubah)
  const pintu = pintuPalsu(konfig.urlApi)
  const folder = mkdtempSync(join(tmpdir(), 'bahan-storan-'))
  const app = await binaAplikasi({ pool, konfig, storan: storanTempatan(folder, konfig), pintu: tambahan.pintu ?? pintu })
  /** Log masuk melalui laluan pembangunan dan pulangkan kuki sesi. */
  const masuk = async (emel: string, nama = 'Cikgu Ujian') => {
    const r = await app.inject({ method: 'GET', url: `/v1/auth/dev?emel=${encodeURIComponent(emel)}&nama=${encodeURIComponent(nama)}` })
    if (r.statusCode !== 302) throw new Error(`log masuk gagal ${r.statusCode} ${r.body}`)
    const kuki = r.cookies.find((c) => c.name === 'sesi')
    if (!kuki) throw new Error('tiada kuki sesi')
    return { sesi: kuki.value }
  }
  return { app, konfig, masuk, pintu }
}

/** Tandakan dokumen siap seperti yang akan dibuat oleh pekerja. */
export async function siapkan(pool: mysql.Pool, id: string, kandungan: Dokumen = KANDUNGAN) {
  await laksana(pool, `UPDATE dokumen SET status='done', kandungan=?, kandungan_asal=?, versi=1, siap_pada=NOW(3) WHERE id=?`, [JSON.stringify(kandungan), JSON.stringify(kandungan), id])
}
