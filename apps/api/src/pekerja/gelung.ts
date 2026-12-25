import type { Pool } from 'mysql2/promise'
import type { PintuBayar } from '../bayar/pintu.ts'
import type { Konfig } from '../konfig.ts'
import { hariIni, pulangKuota, pulangKuotaBlok } from '../kuota.ts'
import type { Storan } from '../storan.ts'
import { json, laksana, satu } from '../db/pangkalan.ts'
import { hantarEmel } from '../emel/baris.ts'
import type { Penghantar } from '../emel/resend.ts'
import { pulang } from '../lejar.ts'
import { denyut, pulihTergantung, tandaGagal, tandaSelesai, tuntut, type KesanGagal, type Kerja, type Lorong } from './baris.ts'
import { janaDokumen, janaSemulaBlok } from './jana.ts'
import type { Penulis } from './penulis.ts'
import { ralatRingkas } from './ralat-ringkas.ts'
import type { Kamus } from './penyemak.ts'

export interface Log {
  info(o: object, m?: string): void
  warn(o: object, m?: string): void
  error(o: object, m?: string): void
}

export interface KonteksPekerja {
  pool: Pool
  konfig: Konfig
  /** Pintu bayar: sapuan langganan mengecaj token melaluinya. */
  pintu: PintuBayar
  storan: Storan
  penulis: Penulis
  kamus: Kamus
  versiPrompt: string
  log: Log
  /** Penghantar e-mel (Resend, atau log tanpa kunci). */
  penghantar?: Penghantar
  /** Pengendali eksport dipasang oleh modul render. */
  eksport?: (ktx: KonteksPekerja, k: Kerja) => Promise<void>
}

const PENGENDALI: Record<Kerja['jenis'], (ktx: KonteksPekerja, k: Kerja) => Promise<void>> = {
  jana: janaDokumen,
  jana_blok: janaSemulaBlok,
  eksport: async (ktx, k) => {
    if (!ktx.eksport) throw new Error('Eksport belum dipasang pada pekerja ini.')
    await ktx.eksport(ktx, k)
  },
  emel: hantarEmel,
}

/** Mesej yang guru lihat apabila janaan gagal. Butiran teknikal kekal dalam log dan jadual kerja. */
const MESEJ_GAGAL = 'Maaf, bahan ini tidak dapat disiapkan. Kuota cikgu tidak digunakan.'

export function kesanGagal(ktx: Pick<KonteksPekerja, 'pool'>): KesanGagal {
  return async (k) => {
    // Kerja emel tiada dokumen dan tiada kuota untuk dipulangkan.
    if (k.dokumen_id === null) return
    if (k.jenis === 'jana') {
      await laksana(ktx.pool, `UPDATE dokumen SET status='failed', ralat=?, peringkat=NULL, butiran_peringkat=NULL WHERE id=? AND status <> 'done'`, [MESEJ_GAGAL, k.dokumen_id])
      // Dokumen yang sudah siap (pekerja mati sebelum kerja ditanda selesai) tidak dipulangkan apa-apa.
      const d = await satu(ktx.pool, 'SELECT status FROM dokumen WHERE id=?', [k.dokumen_id])
      if (d?.status !== 'failed') return
      await pulangKuota(ktx.pool, k.dokumen_id)
      await pulang(ktx.pool, { kunciUnik: `pulang:dok:${k.dokumen_id}`, dokumenId: k.dokumen_id })
    } else if (k.jenis === 'jana_blok') {
      if (json<{ dariLejar?: boolean }>(k.muatan ?? {}).dariLejar) {
        await pulang(ktx.pool, { kunciUnik: `pulang:kerja:${k.id}`, kerjaId: k.id })
      } else {
        const d = await satu(ktx.pool, 'SELECT pengguna_id FROM dokumen WHERE id=?', [k.dokumen_id])
        if (d) await pulangKuotaBlok(ktx.pool, d.pengguna_id, hariIni(new Date(k.dicipta_pada)))
      }
    }
  }
}

/** Tuntut dan proses satu kerja. Pulangkan false jika lorong kosong. */
export async function prosesSatu(ktx: KonteksPekerja, lorong: Lorong): Promise<boolean> {
  const k = await tuntut(ktx.pool, lorong)
  if (!k) return false
  const mula = Date.now()
  const nadi = setInterval(() => denyut(ktx.pool, k.id).catch(() => {}), 60_000)
  try {
    await PENGENDALI[k.jenis](ktx, k)
    await tandaSelesai(ktx.pool, k.id)
    ktx.log.info({ kerja: k.id, jenis: k.jenis, ms: Date.now() - mula, model: ktx.penulis.model, prompt: ktx.versiPrompt }, 'kerja selesai')
  } catch (e) {
    const ralat = ralatRingkas(e instanceof Error ? e.message : String(e))
    const hasil = await tandaGagal(ktx.pool, k, ralat, kesanGagal(ktx), (e as { kekal?: boolean })?.kekal === true)
    if (hasil === 'cuba_semula' && k.jenis === 'jana') {
      await laksana(ktx.pool, `UPDATE dokumen SET status='queued', peringkat=NULL, butiran_peringkat=NULL WHERE id=? AND status='running'`, [k.dokumen_id])
    }
    ktx.log.warn({ kerja: k.id, jenis: k.jenis, cubaan: k.cubaan, hasil, ralat, ms: Date.now() - mula }, 'kerja gagal')
  } finally {
    clearInterval(nadi)
  }
  return true
}

/** Jalankan pekerja sehingga henti() dipanggil. Kerja yang sedang berjalan dihabiskan dahulu. */
export function mulaGelung(ktx: KonteksPekerja, serentak: Record<Lorong, number>) {
  let berhenti = false
  const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const ulang = async (lorong: Lorong) => {
    while (!berhenti) {
      try {
        if (!(await prosesSatu(ktx, lorong))) await tidur(800 + Math.random() * 400)
      } catch (e) {
        ktx.log.error({ err: e, lorong }, 'gelung pekerja')
        await tidur(5000)
      }
    }
  }
  const sapu = setInterval(() => {
    pulihTergantung(ktx.pool, kesanGagal(ktx)).catch((e) => ktx.log.error({ err: e }, 'sapuan kerja tergantung'))
  }, 60_000)
  const gelung = (Object.entries(serentak) as [Lorong, number][]).flatMap(([l, n]) => Array.from({ length: n }, () => ulang(l)))
  return {
    async henti() {
      berhenti = true
      clearInterval(sapu)
      await Promise.all(gelung)
    },
  }
}
