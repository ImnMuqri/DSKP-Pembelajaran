import { ELAUN_BULANAN, HAD_PENGASAS, PEK, VERSI_HARGA_PELANCARAN, hargaSen, type Produk } from '@bahan/kongsi'
import { json, laksana, pilih, satu, transaksi } from '../db/pangkalan.ts'
import type { Konteks } from '../http.ts'
import { hariIni } from '../kuota.ts'
import { beriKantung } from '../lejar.ts'
import { tambahBulan } from './harga.ts'
import type { BelianChip } from './pintu.ts'

/** Status CHIP yang muktamad. 'error' (percubaan kad gagal) bukan muktamad: pelanggan boleh mencuba lagi pada checkout yang sama. */
const STATUS_GAGAL = new Set(['cancelled', 'expired'])
const PERCUBAAN = 5

/** Rujukan belian CHIP bagi satu baris pembayaran. Disemak semula dalam tunaikan. */
export const rujukanBayar = (id: number | string) => `pembayaran:${id}`

/**
 * Kait yang dipanggil DALAM transaksi pemenuhan, hanya pada pemenuhan baharu (bukan ulangan): Tugasan 7 memasukkan
 * baris e-mel resit ke dalam baris kerja menggunakan sambungan transaksi ini. Objek supaya ujian boleh mengintip.
 */
export const kait = {
  selepasBayar: async (_c: Tx, _pembayaranId: number): Promise<void> => {},
}

const kodRalat = (e: unknown) => (e as { code?: string })?.code

/**
 * Tunaikan satu bayaran daripada panggilan balik CHIP. Badan panggilan balik tidak dipercayai: belian diambil semula
 * daripada CHIP dan id, rujukan, amaun dan status disemak terhadap baris kami sebelum apa-apa diberi. Selamat diulang:
 * bayaran yang sudah dibayar tidak memberi apa-apa lagi.
 */
export async function tunaikan(ktx: Konteks, chipId: string, kini: Date = new Date()): Promise<'dibayar' | 'abai'> {
  const baris = await satu(ktx.pool, 'SELECT id, status, jenis, jumlah_sen FROM pembayaran WHERE chip_id=?', [chipId])
  if (!baris) return 'abai'
  if (baris.status === 'dibayar') return 'dibayar'
  // Pembaharuan automatik dilunaskan oleh kerja pembaharuan, bukan panggilan balik.
  if (baris.jenis === 'pembaharuan' || baris.status === 'dipulangkan') return 'abai'

  const b = await ktx.pintu.dapatBelian(chipId)
  if (b.id !== chipId || b.rujukan !== rujukanBayar(baris.id) || b.amaunSen !== Number(baris.jumlah_sen)) return 'abai'
  if (STATUS_GAGAL.has(b.status)) {
    await laksana(ktx.pool, `UPDATE pembayaran SET status='gagal' WHERE id=? AND status='menunggu'`, [baris.id])
    return 'abai'
  }
  if (b.status !== 'paid') return 'abai'

  let hasil: 'dibayar' | 'sudah' | 'abai' = 'abai'
  for (let cubaan = 1; ; cubaan++) {
    try {
      hasil = await transaksi(ktx.pool, (c) => lunaskan(c, Number(baris.id), b, kini))
      break
    } catch (e) {
      // Kebuntuan dengan kunci kantung atau pengasas serentak: ulang seluruh transaksi.
      if ((kodRalat(e) === 'ER_LOCK_DEADLOCK' || kodRalat(e) === 'ER_LOCK_WAIT_TIMEOUT') && cubaan < PERCUBAAN) continue
      throw e
    }
  }
  return hasil === 'abai' ? 'abai' : 'dibayar'
}

type Tx = Parameters<Parameters<typeof transaksi>[1]>[0]

async function lunaskan(c: Tx, id: number, b: BelianChip, kini: Date): Promise<'dibayar' | 'sudah' | 'abai'> {
  const p = (await satu(c, 'SELECT * FROM pembayaran WHERE id=? FOR UPDATE', [id]))!
  if (p.status === 'dibayar') return 'sudah'
  if (p.status === 'dipulangkan' || b.amaunSen !== Number(p.jumlah_sen)) return 'abai'
  const penggunaId = Number(p.pengguna_id)
  const produk = json<Produk>(p.produk)
  const resit = `BC-${hariIni(kini).slice(0, 4)}-${String(id).padStart(6, '0')}`

  let langgananId: number | null = null
  let mula: Date | null = null
  let tamat: Date | null = null
  if (produk.jenis === 'pek') {
    await beriKantung(c, {
      penggunaId, unit: 'set', jumlah: PEK.set, sumber: 'pek', luputPada: null, kunciUnik: `pek:${id}`, rujukan: rujukanBayar(id),
    })
  } else {
    // Satu rantaian bagi setiap pengguna: kunci baris pengguna supaya dua bayaran serentak tidak mencipta dua langganan.
    await satu(c, 'SELECT id FROM pengguna WHERE id=? FOR UPDATE', [penggunaId])
    const semasa = await satu(
      c,
      `SELECT * FROM langganan WHERE pengguna_id=? AND status IN ('aktif','gagal_bayar','batal') AND tamat_pada > ?
        ORDER BY tamat_pada DESC, id DESC LIMIT 1 FOR UPDATE`,
      [penggunaId, kini],
    )
    const pengasas = await tetapkanPengasas(c, penggunaId, Boolean(semasa?.pengasas))
    const versi = semasa?.pengasas && semasa.versi_harga ? (semasa.versi_harga as string) : (p.versi_harga as string | null) ?? VERSI_HARGA_PELANCARAN
    // Harga katalog pada versi itu, bukan amaun yang dicaj (promo hanya untuk bulan pertama).
    const harga = hargaSen(produk, versi)
    const hargaKunci = pengasas ? hargaSen({ jenis: 'pelan', pelan: produk.pelan, cara: 'auto' }, versi) : null
    const auto = produk.cara === 'auto'
    const bulan = produk.cara === 'auto' ? 1 : produk.bulan
    const token = auto && b.tokenBerulang ? b.id : null
    const kad = auto ? b.kadAkhir4 : null

    mula = semasa ? new Date(semasa.tamat_pada) : kini
    tamat = tambahBulan(mula, bulan)
    if (semasa) {
      langgananId = Number(semasa.id)
      // Elaun bulan ini sudah diberi (atau dijadualkan): tarikh elaun seterusnya tidak berubah.
      await laksana(
        c,
        `UPDATE langganan SET cara=?, status='aktif', tamat_pada=?, cuba_semula_pada=NULL, token_chip=?, kad_akhir4=?,
          pengasas=?, versi_harga=?, harga_kunci_sen=?, harga_sen=? WHERE id=?`,
        [produk.cara, tamat, token, kad, pengasas, versi, hargaKunci, harga, langgananId],
      )
    } else {
      const h = await laksana(
        c,
        `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, elaun_seterusnya, token_chip, kad_akhir4,
          pengasas, versi_harga, harga_kunci_sen, harga_sen) VALUES (?,?,?, 'aktif', ?,?,?,?,?,?,?,?,?)`,
        [penggunaId, produk.pelan, produk.cara, mula, tamat, tambahBulan(mula, 1), token, kad, pengasas, versi, hargaKunci, harga],
      )
      langgananId = h.insertId
      // Elaun bulan pertama, luput pada hujung tempoh berikutnya.
      await beriKantung(c, {
        penggunaId, unit: 'set', jumlah: ELAUN_BULANAN, sumber: 'elaun', luputPada: tambahBulan(mula, 2),
        kunciUnik: `elaun:${langgananId}:${hariIni(mula).slice(0, 7)}`, rujukan: rujukanBayar(id),
      })
    }
  }

  // Wang sudah diterima: pemenuhan tidak pernah ditolak kerana promo. Lebihan had (perlumbaan) dicatat dalam nota.
  let nota = (p.nota as string | null) ?? null
  if (p.kod_promo) {
    const k = await satu(c, 'SELECT id, had_guna, kiraan_guna FROM kod_promo WHERE kod=? FOR UPDATE', [p.kod_promo])
    if (k) {
      const sudahGuna = await satu(c, 'SELECT 1 ada FROM kod_promo_guna WHERE kod_promo_id=? AND pengguna_id=?', [k.id, penggunaId])
      const lebihHad = k.had_guna !== null && Number(k.kiraan_guna) >= Number(k.had_guna)
      if (sudahGuna || lebihHad) {
        nota = `${nota ? `${nota} ` : ''}Melebihi ${sudahGuna ? 'sekali seorang' : 'had guna'} kod promo (dihormati).`.slice(0, 300)
      }
      // Penggunaan sentiasa direkod (kecuali akaun ini sudah ada satu), supaya sekali seorang kekal terpelihara.
      if (!sudahGuna) await laksana(c, 'INSERT INTO kod_promo_guna (kod_promo_id, pengguna_id, pembayaran_id) VALUES (?,?,?)', [k.id, penggunaId, id])
      await laksana(c, 'UPDATE kod_promo SET kiraan_guna = kiraan_guna + 1 WHERE id=?', [k.id])
    }
  }
  await laksana(
    c,
    `UPDATE pembayaran SET status='dibayar', kaedah=?, dibayar_pada=?, no_resit=?, langganan_id=?, mula_pada=?, tamat_pada=?, respons_chip=?, nota=? WHERE id=?`,
    [b.kaedah, kini, resit, langgananId, mula ?? kini, tamat, JSON.stringify(b), nota, id],
  )
  await kait.selepasBayar(c, id)
  return 'dibayar'
}

/**
 * Pengasas: 1,000 pengguna pertama yang membayar pelan (bukan pek). Pengguna yang rantaiannya berterusan kekal pengasas.
 * Selainnya, jika belum pernah diberi nombor dan masih ada tempat, ambil nombor terkecil yang kosong di bawah kunci
 * semua baris, jadi dua bayaran serentak tidak mendapat nombor yang sama.
 */
async function tetapkanPengasas(c: Tx, penggunaId: number, kekal: boolean): Promise<boolean> {
  if (kekal) return true
  if (await satu(c, 'SELECT 1 ada FROM pengasas WHERE pengguna_id=?', [penggunaId])) return false
  const diambil = new Set((await pilih(c, 'SELECT nombor FROM pengasas FOR UPDATE')).map((r) => Number(r.nombor)))
  if (diambil.size >= HAD_PENGASAS) return false
  let nombor = 1
  while (diambil.has(nombor)) nombor++
  await laksana(c, 'INSERT INTO pengasas (pengguna_id, nombor) VALUES (?,?)', [penggunaId, nombor])
  return true
}
