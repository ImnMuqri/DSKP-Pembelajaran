import { PELAN, VERSI_HARGA_PELANCARAN, type Bulan, type RingkasanPelan } from '@bahan/kongsi'
import { satu, type Baris, type Sambungan } from '../db/pangkalan.ts'

/**
 * Syarat SQL (satu `?` untuk masa kini) bagi langganan yang masih memberi faedah: aktif atau dibatalkan dan belum tamat
 * tempoh, atau gagal bayar (tempoh bertangguh: faedah kekal sehingga percubaan semula berjaya atau langganan tamat).
 * Auto yang masih `aktif` kekal semasa walaupun tempohnya sudah lepas: sapuan belum mengecajnya (pekerja terhenti, atau caj
 * tergantung) dan masih akan mengecajnya. Jika tidak, pembelian dalam jurang itu memulakan rantaian kedua dan kad dicaj dua kali.
 */
export const SYARAT_SEMASA = `((status IN ('aktif','batal') AND tamat_pada > ?) OR status = 'gagal_bayar' OR (status = 'aktif' AND cara = 'auto'))`

/** Langganan yang masih memberi faedah (lihat SYARAT_SEMASA). Jika ada lebih daripada satu, yang paling lewat tamat dipilih. */
export async function langgananSemasa(db: Sambungan, penggunaId: number, kini: Date = new Date()): Promise<Baris | null> {
  return (
    (await satu(
      db,
      `SELECT * FROM langganan WHERE pengguna_id=? AND ${SYARAT_SEMASA}
        ORDER BY tamat_pada DESC, id DESC LIMIT 1`,
      [penggunaId, kini],
    )) ?? null
  )
}

/** Berbayar: ada langganan semasa, atau baki set pek (kantung `pek`) yang belum luput. */
export async function statusAkaun(db: Sambungan, penggunaId: number, kini: Date = new Date()): Promise<{ berbayar: boolean; langganan: Baris | null }> {
  const langganan = await langgananSemasa(db, penggunaId, kini)
  if (langganan) return { berbayar: true, langganan }
  const pek = await satu(
    db,
    `SELECT 1 ada FROM kantung WHERE pengguna_id=? AND sumber='pek' AND unit='set' AND baki > 0 AND (luput_pada IS NULL OR luput_pada > ?) LIMIT 1`,
    [penggunaId, kini],
  )
  return { berbayar: Boolean(pek), langganan: null }
}

const BULAN: Bulan[] = [1, 3, 12]

/** Ringkasan langganan untuk `Pengguna.pelan`. Harga ialah harga yang dibayar terakhir (`harga_sen`); baris lama tanpanya guna harga terkunci atau harga senarai. */
export function ringkasanPelan(l: Baris): RingkasanPelan {
  let harga = l.harga_sen != null ? Number(l.harga_sen) : l.harga_kunci_sen == null ? null : Number(l.harga_kunci_sen)
  if (harga === null) {
    const senarai = PELAN[l.pelan as keyof typeof PELAN].harga[l.versi_harga ?? VERSI_HARGA_PELANCARAN] ?? Object.values(PELAN[l.pelan as keyof typeof PELAN].harga)[0]!
    if (l.cara === 'auto') harga = senarai.autoSen
    else {
      const bulan = Math.round((new Date(l.tamat_pada).getTime() - new Date(l.mula_pada).getTime()) / (30 * 86400_000))
      harga = senarai.prabayarSen[BULAN.reduce((p, b) => (Math.abs(b - bulan) < Math.abs(p - bulan) ? b : p), 1 as Bulan)]
    }
  }
  return {
    pelan: l.pelan, cara: l.cara, status: l.status, tamatPada: new Date(l.tamat_pada).toISOString(),
    pengasas: Boolean(l.pengasas), hargaSen: harga, kadAkhir4: l.kad_akhir4 ?? null,
  }
}
