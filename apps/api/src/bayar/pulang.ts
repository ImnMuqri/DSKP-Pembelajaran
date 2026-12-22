import type { Pool } from 'mysql2/promise'
import type { Produk } from '@bahan/kongsi'
import { cubaSemulaBuntu, json, laksana, pilih, satu, transaksi, type Baris } from '../db/pangkalan.ts'
import { RalatHttp } from '../http.ts'
import { tambahBulan } from './harga.ts'

export interface HasilPulang {
  id: number
  status: 'dipulangkan'
  kantungDisifar: number
  setDisifar: number
}

/** Indeks bulan (dari sauh) yang bermula tepat pada `t`, atau -1. */
function indeksBulan(jangkar: Date, t: Date): number {
  for (let n = 0; n <= 240; n++) if (tambahBulan(jangkar, n).getTime() === t.getTime()) return n
  return -1
}

const ringkasan = async (pool: Pool | import('mysql2/promise').PoolConnection, id: number): Promise<HasilPulang> => {
  const r = (await satu(pool, `SELECT COUNT(*) n, COALESCE(-SUM(jumlah),0) s FROM lejar WHERE sebab='pelarasan' AND kunci_unik LIKE ?`, [`pulang:bayar:${id}:%`]))!
  return { id, status: 'dipulangkan', kantungDisifar: Number(r.n), setDisifar: Number(r.s) }
}

/**
 * Catat bayaran yang sudah dipulangkan di papan pemuka CHIP (tiada panggilan ke CHIP). Sifarkan baki setiap kantung yang
 * diberi oleh bayaran itu (satu baris 'pelarasan' bagi setiap kantung), tamatkan tempoh yang dibayarnya, dan buang status
 * pengasas (nombor tidak diguna semula). Set yang sudah digunakan tidak ditarik balik. Selamat diulang: panggilan kedua
 * tidak mengubah apa-apa dan memulangkan keputusan yang sama.
 *
 * Tempoh yang dibayar: jika ia tempoh semasa, langganan menjadi `tamat` sekarang (pas yang dipulangkan tidak memberi elaun
 * lagi); jika ia lanjutan masa depan, `bulan_dibayar` dan `tamat_pada` digulung semula sebanyak bulannya dan tempoh semasa
 * diteruskan.
 */
export async function catatPulang(pool: Pool, id: number, nota: string, kini: Date = new Date()): Promise<HasilPulang> {
  return cubaSemulaBuntu(() =>
    transaksi(pool, async (c) => {
      const p = await satu(c, 'SELECT * FROM pembayaran WHERE id=? FOR UPDATE', [id])
      if (!p) throw new RalatHttp(404, 'Bayaran tidak dijumpai.')
      if (p.status === 'dipulangkan') return ringkasan(c, id)
      if (p.status !== 'dibayar') throw new RalatHttp(409, 'Hanya bayaran yang sudah dibayar boleh dicatat sebagai dipulangkan.')
      const penggunaId = Number(p.pengguna_id)
      const produk = json<Produk>(p.produk)

      const l: Baris | undefined = p.langganan_id == null ? undefined : await satu(c, 'SELECT * FROM langganan WHERE id=? FOR UPDATE', [p.langganan_id])
      const bulan = produk.jenis === 'pelan' && produk.cara === 'prabayar' ? produk.bulan : 1
      const kunci: string[] = []
      let n0 = -1
      if (produk.jenis === 'pek') kunci.push(`pek:${id}`)
      else if (l) {
        const jangkar = new Date(l.jangkar_pada)
        n0 = p.mula_pada ? indeksBulan(jangkar, new Date(p.mula_pada)) : -1
        if (n0 < 0 && p.tamat_pada) {
          const akhir = indeksBulan(jangkar, new Date(p.tamat_pada))
          if (akhir >= bulan) n0 = akhir - bulan
        }
        if (n0 >= 0) for (let i = 0; i < bulan; i++) kunci.push(`elaun:${l.id}:${n0 + i}`)
      }

      if (kunci.length) {
        const kantung = await pilih(c, 'SELECT id, baki FROM kantung WHERE kunci_unik IN (?) ORDER BY id FOR UPDATE', [kunci])
        for (const k of kantung) {
          if (Number(k.baki) <= 0) continue
          await laksana(c, 'UPDATE kantung SET baki=0 WHERE id=?', [k.id])
          await laksana(c, `INSERT INTO lejar (pengguna_id, kantung_id, jumlah, sebab, nota, kunci_unik) VALUES (?,?,?, 'pelarasan', ?, ?)`, [
            penggunaId, k.id, -Number(k.baki), nota.slice(0, 200), `pulang:bayar:${id}:${k.id}`,
          ])
        }
      }

      if (l && produk.jenis === 'pelan') {
        const mula = p.mula_pada ? new Date(p.mula_pada) : null
        const tamat = p.tamat_pada ? new Date(p.tamat_pada) : null
        if (mula && mula.getTime() > kini.getTime()) {
          // Lanjutan masa depan: gulung semula bulannya; tempoh semasa terus berjalan.
          const baru = Math.max(0, Number(l.bulan_dibayar) - bulan)
          await laksana(c, 'UPDATE langganan SET bulan_dibayar=?, tamat_pada=? WHERE id=?', [baru, tambahBulan(new Date(l.jangkar_pada), baru), l.id])
        } else if (tamat && tamat.getTime() > kini.getTime() && l.status !== 'tamat') {
          await laksana(c, `UPDATE langganan SET status='tamat', cuba_semula_pada=NULL WHERE id=?`, [l.id])
        }
      }
      // Pengasas hilang selama-lamanya: baris `pengasas` kekal supaya nombor tidak diguna semula dan baki tempat tidak naik.
      await laksana(c, 'UPDATE langganan SET pengasas=FALSE, harga_kunci_sen=NULL WHERE pengguna_id=?', [penggunaId])

      const catatan = `${p.nota ? `${p.nota} ` : ''}Dipulangkan: ${nota}`.slice(-300)
      await laksana(c, `UPDATE pembayaran SET status='dipulangkan', dipulangkan_pada=?, nota=? WHERE id=?`, [kini, catatan, id])
      return ringkasan(c, id)
    }),
  )
}
