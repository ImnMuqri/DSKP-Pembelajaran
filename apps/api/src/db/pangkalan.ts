import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from 'mysql2/promise'

export type Sambungan = Pool | PoolConnection
export type Baris = RowDataPacket & Record<string, any>

/**
 * MySQL 8 tanpa TLS memerlukan kunci awam pelayan (caching_sha2_password). Mengambilnya hanya selamat apabila
 * laluan tidak boleh dipintas: alamat loopback (Docker tempatan) dan rangkaian persendirian Railway
 * (*.railway.internal, disulitkan WireGuard antara perkhidmatan). Hos lain mesti guna TLS.
 */
export function bolehAmbilKunciAwam(url: string) {
  const hos = new URL(url).hostname
  return ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(hos) || hos.endsWith('.railway.internal')
}

export function bukaPangkalan(url: string): Pool {
  return mysql.createPool({
    uri: url,
    allowPublicKeyRetrieval: bolehAmbilKunciAwam(url),
    connectionLimit: 10,
    // Tarikh disimpan dan dibaca dalam UTC; JSON dipulangkan sebagai objek.
    timezone: 'Z',
    dateStrings: ['DATE'],
    supportBigNumbers: true,
    multipleStatements: false,
  })
}

export async function pilih<T = Baris>(db: Sambungan, sql: string, nilai: unknown[] = []): Promise<T[]> {
  const [baris] = await db.query<RowDataPacket[]>(sql, nilai)
  return baris as T[]
}
export async function satu<T = Baris>(db: Sambungan, sql: string, nilai: unknown[] = []): Promise<T | undefined> {
  return (await pilih<T>(db, sql, nilai))[0]
}
export async function laksana(db: Sambungan, sql: string, nilai: unknown[] = []): Promise<ResultSetHeader> {
  const [h] = await db.query<ResultSetHeader>(sql, nilai)
  return h
}

/**
 * Jalankan fn dalam satu transaksi. Ralat membatalkan semuanya. `tahap` menukar tahap pengasingan untuk
 * transaksi ini sahaja (lalai MySQL: REPEATABLE READ).
 */
export async function transaksi<T>(pool: Pool, fn: (c: PoolConnection) => Promise<T>, tahap?: 'READ COMMITTED'): Promise<T> {
  const c = await pool.getConnection()
  try {
    if (tahap) await c.query(`SET TRANSACTION ISOLATION LEVEL ${tahap}`)
    await c.beginTransaction()
    const hasil = await fn(c)
    await c.commit()
    return hasil
  } catch (e) {
    await c.rollback().catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

/** Jalankan fn semula jika MySQL memilihnya sebagai mangsa kebuntuan, sehingga `cubaan` kali kesemuanya. */
export async function cubaSemulaBuntu<T>(fn: () => Promise<T>, cubaan = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if ((e as { code?: string })?.code === 'ER_LOCK_DEADLOCK' && i < cubaan) continue
      throw e
    }
  }
}

/** mysql2 memulangkan lajur JSON sebagai objek, tetapi sesetengah pemacu memberi rentetan. */
export const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T
