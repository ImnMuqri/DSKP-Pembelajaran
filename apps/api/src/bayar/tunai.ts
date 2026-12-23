import { ELAUN_BULANAN, HAD_PENGASAS, PEK, PELAN, VERSI_HARGA_PELANCARAN, hargaSen, labelProduk, type Produk } from '@bahan/kongsi'
import { barisEmel } from '../emel/baris.ts'
import { json, laksana, pilih, satu, transaksi, type Baris } from '../db/pangkalan.ts'
import type { Konteks } from '../http.ts'
import { hariIni } from '../kuota.ts'
import { beriKantung } from '../lejar.ts'
import { SYARAT_SEMASA } from './akaun.ts'
import { tambahBulan, tarikhBM } from './harga.ts'
import type { BelianChip } from './pintu.ts'

/** Status CHIP yang muktamad. 'error' (percubaan kad gagal) bukan muktamad: pelanggan boleh mencuba lagi pada checkout yang sama. */
const STATUS_GAGAL = new Set(['cancelled', 'expired'])
/** Status CHIP selepas bayaran diterima: 'paid', kemudian 'cleared' dan 'settled' apabila wang dijelaskan. */
const STATUS_DIBAYAR = new Set(['paid', 'cleared', 'settled'])
const PERCUBAAN = 5

/** Rujukan belian CHIP bagi satu baris pembayaran. Disemak semula dalam tunaikan. */
export const rujukanBayar = (id: number | string) => `pembayaran:${id}`

/**
 * Kait yang dipanggil DALAM transaksi pemenuhan/sapuan, sekali bagi setiap peristiwa. Hanya memasukkan e-mel ke baris kerja
 * (barisEmel dengan sambungan transaksi ini): tiada rangkaian, kerana ralat di sini membatalkan pemenuhan. Objek supaya
 * ujian boleh mengintip.
 */
export const kait = {
  /** Resit bagi setiap bayaran; selamat datang bagi pembelian pelan yang memulakan rantaian baharu (bukan pembaharuan, pek atau lanjutan). */
  selepasBayar: async (c: Tx, pembayaranId: number): Promise<void> => {
    const p = await satu(c, 'SELECT * FROM pembayaran WHERE id=?', [pembayaranId])
    if (!p) return
    const produk = json<Produk>(p.produk)
    const l = p.langganan_id == null ? null : await satu(c, 'SELECT * FROM langganan WHERE id=?', [p.langganan_id])
    const kad = l?.kad_akhir4 ? `Kad berakhir ${l.kad_akhir4}` : p.kaedah ? String(p.kaedah).toUpperCase() : ''
    const auto = produk.jenis === 'pelan' && produk.cara === 'auto' && l && l.status === 'aktif'
    const penggunaId = Number(p.pengguna_id)
    await barisEmel(c, {
      penggunaId, templat: 'resit', kunciUnik: `emel:resit:${pembayaranId}`,
      data: {
        noResit: String(p.no_resit), tarikh: tarikhBM(new Date(p.dibayar_pada)), tajuk: produk.jenis === 'pek' ? 'Pek kredit' : PELAN[produk.pelan].nama,
        perkara: labelProduk(produk), kaedah: kad, jumlahSen: Number(p.jumlah_sen),
        seterusnyaSen: auto ? Number(l.harga_sen) : 0, seterusnyaTarikh: auto ? tarikhBM(new Date(l.tamat_pada)) : '',
      },
    })
    // Rantaian baharu: bayaran ini bermula pada sauh langganan. Lanjutan bermula pada tamat tempoh lama (selepas sauh).
    const baharu = p.jenis !== 'pembaharuan' && produk.jenis === 'pelan' && l && p.mula_pada && new Date(p.mula_pada).getTime() === new Date(l.jangkar_pada).getTime()
    if (baharu) {
      await barisEmel(c, {
        penggunaId, templat: 'selamat_plus', kunciUnik: `emel:selamat_plus:${pembayaranId}`,
        data: { pelan: PELAN[produk.pelan].nama, hargaSen: Number(l.harga_kunci_sen ?? l.harga_sen ?? hargaSen(produk)), pengasas: l.pengasas ? 1 : 0 },
      })
    }
  },
  /** Peringatan 7 hari sebelum pembaharuan automatik atau pas prabayar tamat. Dipanggil sekali bagi setiap tempoh (kitaran.ts). */
  peringatan: async (c: Tx, a: { langgananId: number; penggunaId: number; jenis: 'auto' | 'prabayar'; tamatPada: Date }): Promise<void> => {
    const l = await satu(c, 'SELECT * FROM langganan WHERE id=?', [a.langgananId])
    if (!l) return
    const pelan = PELAN[l.pelan as keyof typeof PELAN].nama
    const tarikh = tarikhBM(a.tamatPada)
    const tamat = a.tamatPada.toISOString().slice(0, 10)
    if (a.jenis === 'auto') {
      const b = await satu(c, `SELECT COALESCE(SUM(baki),0) jumlah FROM kantung WHERE pengguna_id=? AND unit='set' AND sumber='elaun' AND (luput_pada IS NULL OR luput_pada > ?)`, [a.penggunaId, a.tamatPada])
      await barisEmel(c, {
        penggunaId: a.penggunaId, templat: 'peringatan_pembaharuan', kunciUnik: `emel:peringatan_pembaharuan:${a.langgananId}:${tamat}`,
        data: { pelan, tarikh, jumlahSen: Number(l.harga_sen), kad: String(l.kad_akhir4 ?? ''), baki: Number(b?.jumlah ?? 0), bulanDibawa: bulanBerikut(a.tamatPada) },
      })
    } else {
      const versi = (l.versi_harga as string | null) ?? VERSI_HARGA_PELANCARAN
      // Bulan pas terkini ialah pembayaran prabayar terkini; bulan_dibayar ialah jumlah sejak sauh (lanjutan menokok).
      const akhir = await satu(c, `SELECT produk FROM pembayaran WHERE langganan_id=? AND status='dibayar' AND jenis <> 'pembaharuan' ORDER BY dibayar_pada DESC, id DESC LIMIT 1`, [a.langgananId])
      const produkAkhir = akhir ? json<Produk>(akhir.produk) : null
      const bulanPas = produkAkhir?.jenis === 'pelan' && produkAkhir.cara === 'prabayar' ? produkAkhir.bulan : Number(l.bulan_dibayar)
      const prabayar = (bulan: 3 | 12) => hargaSen({ jenis: 'pelan', pelan: l.pelan, cara: 'prabayar', bulan }, versi)
      await barisEmel(c, {
        penggunaId: a.penggunaId, templat: 'pas_tamat', kunciUnik: `emel:pas_tamat:${a.langgananId}:${tamat}`,
        data: {
          pelan, tarikh, bulan: bulanPas, sen3: prabayar(3), sen12: prabayar(12),
          jimat12Sen: hargaSen({ jenis: 'pelan', pelan: l.pelan, cara: 'prabayar', bulan: 1 }, versi) * 12 - prabayar(12),
        },
      })
    }
  },
  /** Caj pembaharuan gagal kali pertama: meminta pelanggan mengemas kini kad. Sekali bagi setiap tempoh. */
  gagalBayar: async (c: Tx, a: { langgananId: number; penggunaId: number; cubaSemulaPada: Date }): Promise<void> => {
    const l = await satu(c, 'SELECT * FROM langganan WHERE id=?', [a.langgananId])
    if (!l) return
    await barisEmel(c, {
      penggunaId: a.penggunaId, templat: 'kad_gagal', kunciUnik: `emel:kad_gagal:${a.langgananId}:${new Date(l.tamat_pada).toISOString().slice(0, 10)}`,
      data: { pelan: PELAN[l.pelan as keyof typeof PELAN].nama, jumlahSen: Number(l.harga_sen), kad: String(l.kad_akhir4 ?? ''), tarikh: tarikhBM(a.cubaSemulaPada) },
    })
  },
}

const BULAN = ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember']
/** Nama bulan (Malaysia) selepas tarikh itu: elaun bulan ini dibawa ke sana. */
const bulanBerikut = (d: Date) => BULAN[(new Date(d.getTime() + 8 * 3600_000).getUTCMonth() + 1) % 12]!

const kodRalat = (e: unknown) => (e as { code?: string })?.code

/**
 * Tunaikan satu bayaran daripada panggilan balik CHIP. Badan panggilan balik tidak dipercayai: belian diambil semula
 * daripada CHIP dan id, rujukan, amaun dan status disemak terhadap baris kami sebelum apa-apa diberi. Selamat diulang:
 * bayaran yang sudah dibayar tidak memberi apa-apa lagi.
 */
export async function tunaikan(ktx: Pick<Konteks, 'pool' | 'pintu'>, chipId: string, kini: Date = new Date()): Promise<'dibayar' | 'abai'> {
  const baris = await satu(ktx.pool, 'SELECT id, status, jenis, jumlah_sen FROM pembayaran WHERE chip_id=?', [chipId])
  if (!baris) return 'abai'
  if (baris.status === 'dibayar') return 'dibayar'
  if (baris.status === 'dipulangkan') return 'abai'

  const b = await ktx.pintu.dapatBelian(chipId)
  if (b.id !== chipId || b.rujukan !== rujukanBayar(baris.id) || b.amaunSen !== Number(baris.jumlah_sen)) return 'abai'
  if (STATUS_GAGAL.has(b.status)) {
    await laksana(ktx.pool, `UPDATE pembayaran SET status='gagal' WHERE id=? AND status='menunggu'`, [baris.id])
    return 'abai'
  }
  if (!STATUS_DIBAYAR.has(b.status)) return 'abai'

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
  let notaTambahan: string | null = null
  if (p.jenis === 'pembaharuan') {
    const r = await sambungPembaharuan(c, p, produk, b, kini)
    if (!r) return 'abai'
    ;({ langgananId, mula, tamat } = r)
    notaTambahan = r.nota
  } else if (produk.jenis === 'pek') {
    await beriKantung(c, {
      penggunaId, unit: 'set', jumlah: PEK.set, sumber: 'pek', luputPada: null, kunciUnik: `pek:${id}`, rujukan: rujukanBayar(id),
    })
  } else {
    // Satu rantaian bagi setiap pengguna: kunci baris pengguna supaya dua bayaran serentak tidak mencipta dua langganan.
    await satu(c, 'SELECT id FROM pengguna WHERE id=? FOR UPDATE', [penggunaId])
    const semasa = await satu(
      c,
      `SELECT * FROM langganan WHERE pengguna_id=? AND ${SYARAT_SEMASA}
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

    // Rantaian bersambung hanya jika tempoh semasa belum tamat. Tempoh bertangguh (gagal bayar) yang sudah lalu ditutup dan
    // pas baharu bermula sekarang (pengasas dibawa, kerana tiada jurang sebenar).
    const lanjut = semasa && new Date(semasa.tamat_pada) > kini ? semasa : null
    if (semasa && !lanjut) await laksana(c, `UPDATE langganan SET status='tamat', cuba_semula_pada=NULL WHERE id=?`, [semasa.id])
    mula = lanjut ? new Date(lanjut.tamat_pada) : kini
    if (lanjut) {
      langgananId = Number(lanjut.id)
      // Tempoh dan elaun diambil daripada satu sauh (jangkar) dan indeks bulan, bukan dirantai tarikh demi tarikh.
      const bulanBaru = Number(lanjut.bulan_dibayar) + bulan
      tamat = tambahBulan(new Date(lanjut.jangkar_pada), bulanBaru)
      await laksana(
        c,
        `UPDATE langganan SET cara=?, status='aktif', tamat_pada=?, bulan_dibayar=?, cuba_semula_pada=NULL, dibatalkan_pada=NULL, token_chip=?, kad_akhir4=?,
          pengasas=?, versi_harga=?, harga_kunci_sen=?, harga_sen=? WHERE id=?`,
        [produk.cara, tamat, bulanBaru, token, kad, pengasas, versi, hargaKunci, harga, langgananId],
      )
    } else {
      tamat = tambahBulan(mula, bulan)
      const h = await laksana(
        c,
        `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, jangkar_pada, bulan_dibayar, elaun_n, elaun_seterusnya,
          token_chip, kad_akhir4, pengasas, versi_harga, harga_kunci_sen, harga_sen) VALUES (?,?,?, 'aktif', ?,?,?,?, 0, ?, ?,?,?,?,?,?)`,
        [penggunaId, produk.pelan, produk.cara, mula, tamat, mula, bulan, mula, token, kad, pengasas, versi, hargaKunci, harga],
      )
      langgananId = h.insertId
    }
    await beriElaunTerlaku(c, langgananId, kini, rujukanBayar(id))
  }

  // Wang sudah diterima: pemenuhan tidak pernah ditolak kerana promo. Lebihan had (perlumbaan) dicatat dalam nota.
  let nota = (p.nota as string | null) ?? null
  if (notaTambahan) nota = `${nota ? `${nota} ` : ''}${notaTambahan}`.slice(0, 300)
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
 * Beri elaun bulanan yang sudah sampai masanya (dan yang tertinggal) bagi satu langganan, dalam transaksi pemanggil. Elaun
 * ke-n jatuh pada tambahBulan(jangkar, n) (n dari 0), kunci `elaun:<langganan>:<n>`, luput di hujung tempoh berikutnya
 * (tambahBulan(jangkar, n + 2)). Hanya bulan yang sudah dibayar (n < bulan_dibayar). Pulangkan bilangan kantung baharu.
 */
export async function beriElaunTerlaku(c: Tx, id: number, kini: Date, rujukan?: string): Promise<number> {
  const l = await satu(c, `SELECT * FROM langganan WHERE id=? AND status IN ('aktif','batal') FOR UPDATE`, [id])
  if (!l) return 0
  const jangkar = new Date(l.jangkar_pada)
  const dibayar = Number(l.bulan_dibayar)
  let n = Number(l.elaun_n)
  let baharu = 0
  for (let i = 0; i < 36 && n < dibayar && tambahBulan(jangkar, n).getTime() <= kini.getTime(); i++, n++) {
    const k = await beriKantung(c, {
      penggunaId: Number(l.pengguna_id), unit: 'set', jumlah: ELAUN_BULANAN, sumber: 'elaun', luputPada: tambahBulan(jangkar, n + 2),
      kunciUnik: `elaun:${id}:${n}`, rujukan: rujukan ?? `langganan:${id}`,
    })
    if (k !== null) baharu++
  }
  await laksana(c, 'UPDATE langganan SET elaun_n=?, elaun_seterusnya=? WHERE id=?', [n, tambahBulan(jangkar, n), id])
  return baharu
}

/**
 * Pembaharuan satu tempoh langganan bulanan: caj token oleh kitaran.ts, atau kad baharu yang dibayar untuk tempoh itu
 * (POST /v1/langganan/kad). Tempoh baharu bermula pada hujung tempoh semasa walaupun tempoh itu sudah dibayar oleh
 * pembayaran lain sejak checkout dibuka (dihormati, dengan nota). Langganan yang sudah tamat dimulakan semula sebagai baris
 * baharu bermula sekarang tanpa pengasas; jika ia pernah dibatalkan, ia kekal `batal` (tiada caj lagi) dan hanya tempoh yang
 * dibayar dihormati. Elaun diberi oleh beriElaunTerlaku: segera jika tempoh sudah bermula, jika tidak oleh kitaran pada masanya.
 */
async function sambungPembaharuan(c: Tx, p: Baris, produk: Produk, b: BelianChip, kini: Date) {
  const penggunaId = Number(p.pengguna_id)
  if (produk.jenis !== 'pelan' || p.langganan_id == null) return null
  await satu(c, 'SELECT id FROM pengguna WHERE id=? FOR UPDATE', [penggunaId])
  const l = await satu(c, 'SELECT * FROM langganan WHERE id=? FOR UPDATE', [p.langganan_id])
  if (!l) return null
  // Baris yang sudah ditutup: jika pengguna kini ada rantaian semasa lain (cth. membeli pas selepas itu), bayaran ini menyambung
  // rantaian itu. Hanya jika tiada yang semasa, rantaian baharu dimulakan. Tidak pernah dua rantaian hidup.
  const t = l.status !== 'tamat'
    ? l
    : await satu(c, `SELECT * FROM langganan WHERE pengguna_id=? AND ${SYARAT_SEMASA} ORDER BY tamat_pada DESC, id DESC LIMIT 1 FOR UPDATE`, [penggunaId, kini])
  // Pembatalan yang dibuat sebelum bayaran ini dicipta (atau status batal) dihormati; pembatalan lama yang sudah dibatalkan oleh
  // pembelian semula dibersihkan di lunaskan.
  const dibatalSelepas = (r: Baris) => Boolean(r.dibatalkan_pada) && new Date(r.dibatalkan_pada).getTime() > new Date(p.dicipta_pada).getTime()
  const rujukan = rujukanBayar(Number(p.id))
  const versi = ((t ?? l).versi_harga as string | null) ?? VERSI_HARGA_PELANCARAN
  const harga = hargaSen(produk, versi)

  if (!t) {
    const status = l.status === 'batal' || dibatalSelepas(l) ? 'batal' : 'aktif'
    const tamat = tambahBulan(kini, 1)
    const token = b.tokenBerulang ? b.id : l.token_chip
    const kad = b.tokenBerulang ? b.kadAkhir4 : l.kad_akhir4
    const h = await laksana(
      c,
      `INSERT INTO langganan (pengguna_id, pelan, cara, status, mula_pada, tamat_pada, jangkar_pada, bulan_dibayar, elaun_n, elaun_seterusnya,
        token_chip, kad_akhir4, pengasas, versi_harga, harga_sen, dibatalkan_pada) VALUES (?,?, 'auto', ?, ?,?,?, 1, 0, ?, ?,?, FALSE, ?,?,?)`,
      [penggunaId, l.pelan, status, kini, tamat, kini, kini, token, kad, versi, harga, status === 'batal' ? l.dibatalkan_pada : null],
    )
    await beriElaunTerlaku(c, h.insertId, kini, rujukan)
    return { langgananId: h.insertId, mula: kini, tamat, nota: null }
  }

  const pengasas = Boolean(t.pengasas)
  const hargaKunci = pengasas ? harga : null
  // Kad baharu (bukan caj token) menjadi token berulang yang baharu, hanya pada rantaian auto.
  const kadBaharu = b.tokenBerulang && t.cara === 'auto'
  const token = kadBaharu ? b.id : t.token_chip
  const kad = kadBaharu ? b.kadAkhir4 : t.kad_akhir4
  const status = t.status === 'batal' || dibatalSelepas(t) ? 'batal' : 'aktif'
  const mula = new Date(t.tamat_pada)
  const bulanBaru = Number(t.bulan_dibayar) + 1
  const tamat = tambahBulan(new Date(t.jangkar_pada), bulanBaru)
  const sudahDibayar = Number(t.id) !== Number(l.id) || (p.mula_pada && new Date(p.mula_pada).getTime() !== mula.getTime())
  await laksana(
    c,
    `UPDATE langganan SET status=?, tamat_pada=?, bulan_dibayar=?, cuba_semula_pada=NULL, token_chip=?, kad_akhir4=?,
      pengasas=?, harga_kunci_sen=?, harga_sen=? WHERE id=?`,
    [status, tamat, bulanBaru, token, kad, pengasas, hargaKunci, harga, t.id],
  )
  await beriElaunTerlaku(c, Number(t.id), kini, rujukan)
  return {
    langgananId: Number(t.id), mula, tamat,
    nota: sudahDibayar ? 'Tempoh ini sudah dibayar sebelum ini: tempoh seterusnya disambung.' : null,
  }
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
