import type { DokumenPenuh } from '@bahan/kongsi'
import { kosKuota } from '@bahan/kongsi'
import { laksana } from '../db/pangkalan.ts'
import type { Kerja } from './baris.ts'
import type { KonteksPekerja } from './gelung.ts'

/** Langkah penjanaan yang membuat panggilan AI. */
export type LangkahAi = 'rangka' | 'bahagian' | 'blok' | 'jawab'

/** Token satu cubaan model. `input` tidak termasuk token cache; `output` termasuk token pemikiran. */
export interface GunaAi {
  langkah: LangkahAi
  model: string
  input: number
  cacheTulis: number
  cacheBaca: number
  output: number
  pemikiran: number
}

/**
 * USD bagi sejuta token (platform.claude.com/docs/en/about-claude/pricing, disemak 2026-12-25), termasuk model yang
 * mungkin mengambil alih melalui `fallbacks`. Cache tulis ialah harga 5 minit. Harga Haiku 5.5 adalah untuk prompt
 * hingga 100 ribu token; prompt kita jauh lebih pendek.
 */
const HARGA: Record<string, { input: number; cacheTulis: number; cacheBaca: number; output: number }> = {
  'claude-sonnet-5-6': { input: 2, cacheTulis: 2.5, cacheBaca: 0.1, output: 10 },
  'claude-sonnet-5-5': { input: 2, cacheTulis: 2.5, cacheBaca: 0.1, output: 10 },
  'claude-sonnet-5': { input: 2, cacheTulis: 2.5, cacheBaca: 0.2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, cacheTulis: 0.125, cacheBaca: 0.01, output: 0.5 },
  'claude-opus-5-6': { input: 4, cacheTulis: 5, cacheBaca: 0.2, output: 20 },
  'claude-opus-5-5': { input: 4, cacheTulis: 5, cacheBaca: 0.2, output: 20 },
  'claude-opus-5': { input: 5, cacheTulis: 6.25, cacheBaca: 0.5, output: 25 },
  'claude-opus-4-8': { input: 5, cacheTulis: 6.25, cacheBaca: 0.5, output: 25 },
}

/** Kos dalam mikro-USD (USD sejuta token x token = mikro-USD). Null jika harga model tidak diketahui. */
export function kosMikroUsd(g: GunaAi): number | null {
  const h = HARGA[g.model]
  if (!h) return null
  return Math.round(g.input * h.input + g.cacheTulis * h.cacheTulis + g.cacheBaca * h.cacheBaca + g.output * h.output)
}

/** Pencatat untuk satu kerja. Kegagalan mencatat hanya dilog: ia tidak boleh menggagalkan janaan guru. */
export function pencatatGuna(ktx: Pick<KonteksPekerja, 'pool' | 'log'>, kerja: Kerja, d: DokumenPenuh) {
  return async (g: GunaAi): Promise<void> => {
    try {
      await laksana(ktx.pool, `INSERT INTO guna_ai (dokumen_id, kerja_id, jenis_kerja, jenis_dokumen, bil_set, langkah, model,
          input, cache_tulis, cache_baca, output, pemikiran, kos_mikro_usd) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
        d.id, kerja.id, kerja.jenis, d.permintaan.jenis, kosKuota(d.permintaan), g.langkah, g.model,
        g.input, g.cacheTulis, g.cacheBaca, g.output, g.pemikiran, kosMikroUsd(g),
      ])
    } catch (e) {
      ktx.log.warn({ err: e, kerja: kerja.id }, 'guna AI gagal dicatat')
    }
  }
}
