import { json, laksana, satu, type Sambungan } from '../db/pangkalan.ts'
import type { Kerja } from '../pekerja/baris.ts'
import type { KonteksPekerja } from '../pekerja/gelung.ts'
import { binaEmel, type DataEmel, type Templat } from './templat.ts'

/**
 * Masukkan e-mel ke baris kerja (lorong emel). Hanya memasukkan: tiada rangkaian di sini, jadi boleh dipanggil dalam
 * transaksi pemenuhan tanpa risiko membatalkannya. `kunciUnik` yang sama diabaikan (lihat migrasi 006). Penerima
 * dibaca ketika dihantar, bukan disimpan.
 */
export async function barisEmel(c: Sambungan, a: { penggunaId: number; templat: Templat; data: DataEmel; kunciUnik: string }): Promise<void> {
  await laksana(
    c,
    `INSERT INTO kerja (dokumen_id, jenis, lorong, muatan, kunci_unik) VALUES (NULL, 'emel', 'emel', ?, ?)
     ON DUPLICATE KEY UPDATE id = id`,
    [JSON.stringify({ penggunaId: a.penggunaId, templat: a.templat, data: a.data }), a.kunciUnik],
  )
}

/** Pengendali lorong emel. Mesej ralat tidak memuatkan e-mel; hanya id kerja dan templat yang dilog oleh pemanggil. */
export async function hantarEmel(ktx: KonteksPekerja, k: Kerja): Promise<void> {
  if (!ktx.penghantar) throw new Error('Penghantar e-mel belum dipasang pada pekerja ini.')
  const m = json<{ penggunaId: number; templat: Templat; data: DataEmel }>(k.muatan)
  const u = await satu(ktx.pool, 'SELECT emel FROM pengguna WHERE id=?', [m.penggunaId])
  if (!u) {
    ktx.log.warn({ kerja: k.id, templat: m.templat }, 'e-mel dilangkau: pengguna sudah tiada')
    return
  }
  const e = binaEmel(m.templat, m.data, { urlWeb: ktx.konfig.urlWeb, urlApi: ktx.konfig.urlApi, nama: ktx.konfig.perniagaan.nama, ssm: ktx.konfig.perniagaan.ssm })
  await ktx.penghantar.hantar(String(u.emel), e, `emel-kerja-${k.id}`, m.templat)
}
