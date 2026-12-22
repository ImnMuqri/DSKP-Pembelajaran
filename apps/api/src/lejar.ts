import type { Pool, PoolConnection } from 'mysql2/promise'
import { PERCUMA, type BakiSet } from '@bahan/kongsi'
import { laksana, pilih, transaksi, type Sambungan } from './db/pangkalan.ts'

export type Unit = 'set' | 'blok'
export type SumberKantung = 'percuma' | 'elaun' | 'pek' | 'rujukan' | 'pulang' | 'admin'

const HARI = 86400_000
/** Set yang dipulangkan selepas kantung asalnya luput masuk kantung baharu yang luput selepas tempoh ini. */
export const HARI_KANTUNG_PULANG = 7

const kodDuplikat = (e: unknown) => (e as { code?: string })?.code === 'ER_DUP_ENTRY'

async function masukKantung(
  c: Sambungan,
  a: { penggunaId: number; unit: Unit; jumlah: number; sumber: SumberKantung; luputPada: Date | null; kunciUnik?: string; rujukan?: string; nota?: string },
): Promise<number | null> {
  if (!Number.isInteger(a.jumlah) || a.jumlah <= 0) throw new Error(`Jumlah kantung tidak sah: ${a.jumlah}`)
  try {
    const h = await laksana(
      c,
      `INSERT INTO kantung (pengguna_id, unit, diberi, baki, sumber, luput_pada, rujukan, nota, kunci_unik) VALUES (?,?,?,?,?,?,?,?,?)`,
      [a.penggunaId, a.unit, a.jumlah, a.jumlah, a.sumber, a.luputPada, a.rujukan ?? null, a.nota ?? null, a.kunciUnik ?? null],
    )
    return h.insertId
  } catch (e) {
    if (a.kunciUnik && kodDuplikat(e)) return null
    throw e
  }
}

/**
 * Beri satu kantung dan tulis baris lejar 'beri'. Dengan `kunciUnik`, pemberian yang sama hanya berlaku sekali:
 * panggilan kedua memulangkan null.
 */
export async function beriKantung(
  c: Sambungan,
  a: { penggunaId: number; unit: Unit; jumlah: number; sumber: SumberKantung; luputPada: Date | null; kunciUnik?: string; rujukan?: string; nota?: string },
): Promise<number | null> {
  // Dengan pool, kantung dan baris lejarnya ditulis dalam satu transaksi.
  if ('getConnection' in c) return transaksi(c, (t) => beriKantung(t, a))
  const id = await masukKantung(c, a)
  if (id === null) return null
  await laksana(c, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab, nota) VALUES (?,?,?, 'beri', ?)`, [a.penggunaId, id, a.jumlah, a.nota ?? null])
  return id
}

/**
 * Ambil `jumlah` unit daripada kantung yang masih boleh digunakan, yang paling awal luput dahulu, yang tidak luput
 * paling akhir. Mesti dijalankan dalam transaksi: kantung dikunci (FOR UPDATE), jadi dua permintaan serentak di hujung
 * baki tidak boleh kedua-duanya lepas. Jika baki tidak cukup, tiada apa-apa diubah dan false dipulangkan.
 */
export async function ambil(
  c: PoolConnection,
  a: { penggunaId: number; unit: Unit; jumlah: number; dokumenId?: string; kerjaId?: number; kini?: Date },
): Promise<boolean> {
  if (!Number.isInteger(a.jumlah) || a.jumlah < 0) throw new Error(`Jumlah tidak sah: ${a.jumlah}`)
  if (a.jumlah === 0) return true
  const kini = a.kini ?? new Date()
  const kantung = await pilih(
    c,
    `SELECT id, baki FROM kantung WHERE pengguna_id=? AND unit=? AND baki > 0 AND (luput_pada IS NULL OR luput_pada > ?)
      ORDER BY luput_pada IS NULL, luput_pada, id FOR UPDATE`,
    [a.penggunaId, a.unit, kini],
  )
  const ada = kantung.reduce((s, k) => s + Number(k.baki), 0)
  if (ada < a.jumlah) return false
  let perlu = a.jumlah
  for (const k of kantung) {
    if (perlu === 0) break
    const ambilSini = Math.min(perlu, Number(k.baki))
    await laksana(c, 'UPDATE kantung SET baki = baki - ? WHERE id=?', [ambilSini, k.id])
    await laksana(c, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab, dokumen_id, kerja_id) VALUES (?,?,?, 'guna', ?, ?)`, [
      a.penggunaId, k.id, -ambilSini, a.dokumenId ?? null, a.kerjaId ?? null,
    ])
    perlu -= ambilSini
  }
  return true
}

/**
 * Pulangkan tepat apa yang diambil oleh baris 'guna' bagi dokumen ini (unit `set` sahaja) atau kerja ini (semua unit),
 * ke kantung asal. Setiap baris 'guna' dipulangkan sekali sahaja: baris 'pulang'nya berkunci `pulang:guna:<id guna>`,
 * jadi baris yang membawa id dokumen dan id kerja tidak dipulangkan dua kali melalui kedua-dua kunci. `kunciUnik`
 * pemanggil disimpan dalam nota. Jika kantung asal sudah luput, set itu masuk kantung 'pulang' baharu yang luput
 * selepas 7 hari. Pulangkan true jika ada yang dipulangkan.
 *
 * Dijalankan dalam READ COMMITTED dengan kunci baris mengikut kunci utama sahaja (tiada kunci jurang), supaya
 * pemulangan serentak bagi dokumen berlainan tidak saling mengunci; kebuntuan yang masih berlaku dicuba semula.
 */
export async function pulang(pool: Pool, a: { kunciUnik: string; dokumenId?: string; kerjaId?: number; kini?: Date }): Promise<boolean> {
  if (a.dokumenId === undefined && a.kerjaId === undefined) throw new Error('pulang memerlukan dokumenId atau kerjaId')
  const kini = a.kini ?? new Date()
  for (let cubaan = 1; ; cubaan++) {
    try {
      return await transaksi(pool, (c) => pulangSekali(c, a, kini), 'READ COMMITTED')
    } catch (e) {
      const kod = (e as { code?: string })?.code
      // Perlumbaan yang jarang: panggilan lain sudah memulangkan baris yang sama.
      if (kod === 'ER_DUP_ENTRY') return false
      if ((kod === 'ER_LOCK_DEADLOCK' || kod === 'ER_LOCK_WAIT_TIMEOUT') && cubaan < 5) continue
      throw e
    }
  }
}

async function pulangSekali(c: PoolConnection, a: { kunciUnik: string; dokumenId?: string; kerjaId?: number }, kini: Date): Promise<boolean> {
  const ikutKerja = a.kerjaId !== undefined && a.dokumenId === undefined
  const calon = ikutKerja
    ? await pilih(c, `SELECT id FROM lejar WHERE kerja_id=? AND sebab='guna'`, [a.kerjaId])
    : await pilih(c, `SELECT l.id FROM lejar l JOIN kantung k ON k.id = l.kantung_id WHERE l.dokumen_id=? AND l.sebab='guna' AND k.unit='set'`, [a.dokumenId])
  if (calon.length === 0) return false
  // Kunci baris 'guna' melalui kunci utama: panggilan serentak bagi baris yang sama menunggu di sini.
  const guna = await pilih(c, 'SELECT id, pengguna_id, kantung_id, jumlah FROM lejar WHERE id IN (?) ORDER BY id FOR UPDATE', [calon.map((g) => g.id)])
  const kunci = (id: unknown) => `pulang:guna:${id}`
  const sudah = new Set((await pilih(c, 'SELECT kunci_unik FROM lejar WHERE kunci_unik IN (?)', [guna.map((g) => kunci(g.id))])).map((b) => b.kunci_unik as string))
  const baki = guna.filter((g) => !sudah.has(kunci(g.id)))
  if (baki.length === 0) return false
  // Kunci kantung mengikut id supaya dua pemulangan untuk pengguna yang sama mengunci dalam urutan yang sama.
  const idKantung = [...new Set(baki.map((g) => Number(g.kantung_id)))]
  const kantung = new Map((await pilih(c, 'SELECT id, unit, luput_pada FROM kantung WHERE id IN (?) ORDER BY id FOR UPDATE', [idKantung])).map((k) => [Number(k.id), k]))
  for (const g of baki) {
    const jumlah = -Number(g.jumlah)
    const asal = kantung.get(Number(g.kantung_id))!
    let kantungId = Number(asal.id)
    if (asal.luput_pada !== null && (asal.luput_pada as Date).getTime() <= kini.getTime()) {
      kantungId = (await masukKantung(c, {
        penggunaId: Number(g.pengguna_id), unit: asal.unit as Unit, jumlah, sumber: 'pulang',
        luputPada: new Date(kini.getTime() + HARI_KANTUNG_PULANG * HARI), kunciUnik: `pulang:${g.id}`, rujukan: String(g.id),
      }))!
    } else {
      await laksana(c, 'UPDATE kantung SET baki = baki + ? WHERE id=?', [jumlah, kantungId])
    }
    await laksana(c, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab, dokumen_id, kerja_id, nota, kunci_unik) VALUES (?,?,?, 'pulang', ?, ?, ?, ?)`, [
      g.pengguna_id, kantungId, jumlah, a.dokumenId ?? null, a.kerjaId ?? null, a.kunciUnik, kunci(g.id),
    ])
  }
  return true
}

/** Sifarkan kantung yang sudah luput dengan baris lejar 'luput', supaya baki dan sejarah sepadan. Pulangkan bilangan kantung. */
export async function luputkan(pool: Pool, kini: Date = new Date()): Promise<number> {
  return transaksi(pool, async (c) => {
    const luput = await pilih(c, 'SELECT id, pengguna_id, baki FROM kantung WHERE luput_pada IS NOT NULL AND luput_pada <= ? AND baki > 0 ORDER BY id FOR UPDATE', [kini])
    for (const k of luput) {
      await laksana(c, 'UPDATE kantung SET baki = 0 WHERE id=?', [k.id])
      await laksana(c, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab) VALUES (?,?,?, 'luput')`, [k.pengguna_id, k.id, -Number(k.baki)])
    }
    return luput.length
  })
}

/**
 * Pecahan baki set yang boleh digunakan. `bulanan` ialah kantung elaun yang belum luput dan paling lewat luput (walaupun
 * bakinya sifar, supaya "0/30" masih dipaparkan); `dibawa` ialah baki kantung elaun lain. `elaunSeterusnya` dan
 * `blok.berbayar` diisi oleh pemanggil yang tahu tentang langganan.
 */
export async function bakiSet(db: Sambungan, penggunaId: number, kini: Date = new Date()): Promise<BakiSet> {
  const kantung = await pilih(
    db,
    `SELECT id, unit, sumber, diberi, baki, luput_pada FROM kantung WHERE pengguna_id=? AND (luput_pada IS NULL OR luput_pada > ?)
      ORDER BY luput_pada IS NULL, luput_pada, id`,
    [penggunaId, kini],
  )
  const set = kantung.filter((k) => k.unit === 'set')
  const elaun = set.filter((k) => k.sumber === 'elaun' && k.luput_pada !== null)
  const semasa = elaun.reduce<(typeof elaun)[number] | null>(
    (p, k) => (p === null || (k.luput_pada as Date).getTime() >= (p.luput_pada as Date).getTime() ? k : p),
    null,
  )
  const jumlahBaki = (ks: typeof kantung) => ks.reduce((s, k) => s + Number(k.baki), 0)
  const adaBaki = set.filter((k) => Number(k.baki) > 0)
  const awal = adaBaki.find((k) => k.luput_pada !== null)
  return {
    jumlah: jumlahBaki(set),
    bulanan: semasa ? { baki: Number(semasa.baki), diberi: Number(semasa.diberi) } : null,
    dibawa: jumlahBaki(elaun.filter((k) => k !== semasa)),
    kekal: jumlahBaki(set.filter((k) => k.luput_pada === null)),
    percuma: jumlahBaki(set.filter((k) => k.sumber === 'percuma')),
    rujukan: jumlahBaki(set.filter((k) => k.sumber === 'rujukan')),
    luputPada: awal ? (awal.luput_pada as Date).toISOString() : null,
    elaunSeterusnya: null,
    blok: { percumaBaki: jumlahBaki(kantung.filter((k) => k.unit === 'blok')), berbayar: false },
  }
}

/** Kantung percuma sekali seumur akaun: 3 set dan 10 blok, tidak luput. Selamat dipanggil berulang kali. */
export async function sediaPercuma(c: Sambungan, penggunaId: number): Promise<void> {
  await beriKantung(c, { penggunaId, unit: 'set', jumlah: PERCUMA.set, sumber: 'percuma', luputPada: null, kunciUnik: `percuma:${penggunaId}` })
  await beriKantung(c, { penggunaId, unit: 'blok', jumlah: PERCUMA.blok, sumber: 'percuma', luputPada: null, kunciUnik: `percuma:${penggunaId}:blok` })
}
