import { createHash, randomBytes } from 'node:crypto'
import type { DokumenPenuh, FormatFail, RingkasanDokumen, Salinan } from '@bahan/kongsi'
import { json, pilih, satu, type Baris, type Sambungan } from './db/pangkalan.ts'

export const idBaharu = () => randomBytes(12).toString('base64url')
export const ID_SAH = /^[A-Za-z0-9_-]{16}$/

const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : String(d))

export function keRingkasan(b: Baris): RingkasanDokumen {
  return {
    id: b.id, jenis: b.jenis, tajuk: b.tajuk, tahun: b.tahun, tema: json(b.tema), status: b.status,
    diciptaPada: iso(b.dicipta_pada), dikemasPada: iso(b.dikemas_pada),
  }
}

/**
 * Muat dokumen penuh. `pemilik` null hanya untuk admin dan pekerja; laluan guru sentiasa memberi
 * id pengguna supaya dokumen guru lain tidak pernah kelihatan.
 */
export async function muatDokumen(db: Sambungan, id: string, pemilik: number | null): Promise<DokumenPenuh | null> {
  if (!ID_SAH.test(id)) return null
  const b = await satu(db, `SELECT d.*, p.sekolah FROM dokumen d JOIN pengguna p ON p.id = d.pengguna_id
    WHERE d.id=? AND (? IS NULL OR d.pengguna_id=?)`, [id, pemilik, pemilik])
  if (!b) return null
  const sp = await pilih(db, `SELECT sp.kod, sp.pernyataan FROM dokumen_sp ds JOIN standard_pembelajaran sp ON sp.id = ds.sp_id
    WHERE ds.dokumen_id=? ORDER BY sp.kod`, [id])
  const menunggu = await pilih(db, `SELECT muatan FROM kerja WHERE dokumen_id=? AND jenis='jana_blok' AND status IN ('queued','running') ORDER BY id`, [id])
  return {
    ...keRingkasan(b),
    permintaan: json(b.permintaan),
    kandungan: b.kandungan === null ? null : json(b.kandungan),
    versi: b.versi,
    peringkat: b.peringkat,
    butiranPeringkat: b.butiran_peringkat,
    ralat: b.ralat,
    semakan: b.semakan === null ? null : json(b.semakan),
    model: b.model,
    sekolah: b.sekolah,
    sp: sp.map((s) => ({ kod: s.kod, pernyataan: s.pernyataan })),
    blokMenunggu: menunggu.map((m) => json<{ blokId: string }>(m.muatan).blokId),
  }
}

/** Naikkan apabila templat cetakan berubah, supaya fail lama tidak digunakan semula. */
export const VERSI_TEMPLAT = '1'

/** Hash input eksport. API dan pekerja mesti mengira hash yang sama untuk dokumen yang sama. */
export function hashEksport(d: Pick<DokumenPenuh, 'kandungan' | 'tajuk' | 'sekolah' | 'permintaan' | 'sp'>, format: FormatFail, salinan: Salinan) {
  return createHash('sha256')
    .update(JSON.stringify([VERSI_TEMPLAT, format, salinan, d.tajuk, d.sekolah, d.permintaan, d.sp, d.kandungan]))
    .digest('hex')
}

/** Nama fail muat turun, contohnya "Lembaran Kerja - Membaca - T1 (Guru).pdf". */
export function namaFail(tajuk: string, format: FormatFail, salinan: Salinan) {
  const asas = tajuk.replace(/ · /g, ' - ').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 100) || 'Dokumen'
  return `${asas} (${salinan === 'guru' ? 'Guru' : 'Murid'}).${format}`
}
