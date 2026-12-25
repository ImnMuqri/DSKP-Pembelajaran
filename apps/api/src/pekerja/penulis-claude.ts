import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { z } from 'zod'
import type { Blok } from '@bahan/kongsi'
import type { LangkahAi } from './guna-ai.ts'
import type { KonteksJana, Penulis } from './penulis.ts'
import { SkemaJawapanAi, skemaBahagianAi, skemaBlokAi, skemaRangkaAi } from './penulis.ts'
import type { Prompt } from './prompt.ts'

type Effort = 'low' | 'medium' | 'high'

/** Model yang menerima sandaran pelayan (`fallbacks`). Haiku tidak. */
export const adaSandaran = (model: string) => !model.startsWith('claude-haiku')

export interface TetapanClaude {
  model: string
  modelSemak: string
}

type Jawapan = Pick<Anthropic.Beta.BetaMessage, 'model' | 'usage'>

/** Satu catatan bagi setiap model yang berjalan: model sandaran mempunyai harga sendiri. */
async function catatUsage(k: KonteksJana, langkah: LangkahAi, r: Jawapan) {
  if (!k.catat || !r.usage) return
  const cubaan = (r.usage.iterations ?? []).filter((i) => i.type === 'message' || i.type === 'fallback_message')
  const senarai = cubaan.length > 1 ? cubaan : [r.usage]
  for (const u of senarai) {
    await k.catat({
      langkah, model: ('model' in u && u.model) || r.model,
      input: u.input_tokens, cacheTulis: u.cache_creation_input_tokens ?? 0, cacheBaca: u.cache_read_input_tokens ?? 0, output: u.output_tokens,
      // Pecahan pemikiran hanya dilaporkan untuk keseluruhan jawapan, iaitu cubaan yang terakhir.
      pemikiran: u === senarai.at(-1) ? r.usage.output_tokens_details?.thinking_tokens ?? 0 : 0,
    })
  }
}

/** Penulis yang memanggil Claude dengan output berstruktur. Pelanggan boleh diganti dalam ujian. */
export function penulisClaude(tetapan: TetapanClaude, prompt: Prompt, client: Pick<Anthropic, 'beta'> = new Anthropic()): Penulis {
  async function panggil<S extends z.ZodType>(k: KonteksJana, langkah: LangkahAi, skema: S, sistem: string, pengguna: string, model: string, effort: Effort): Promise<z.infer<S>> {
    // SDK melempar ralat sebelum memulangkan `usage` jika JSON terpotong. Ralat itu ditangguhkan supaya token
    // yang sudah dibayar tetap dicatat.
    const format = betaZodOutputFormat(skema)
    let ralatBentuk: unknown = null
    const parse = (teks: string) => {
      try {
        return format.parse(teks)
      } catch (e) {
        ralatBentuk = e
        return null as never
      }
    }
    const r = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      // Jika pengelas keselamatan menolak, API menjalankan semula pada model sandaran yang disyorkan.
      // Haiku tiada sandaran pelayan: senarai sandaran ditolak (400), jadi parameter ini tidak dihantar.
      ...(adaSandaran(model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      // Lapisan sistem sama bagi setiap panggilan untuk satu dokumen, jadi ia dicache antara bahagian.
      system: [{ type: 'text', text: sistem, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: pengguna }],
      output_config: { effort, format: { ...format, parse } },
    })
    await catatUsage(k, langkah, r)
    if (r.stop_reason === 'refusal') throw new Error('Model menolak permintaan ini.')
    if (r.stop_reason === 'max_tokens') throw new Error('Jawapan model terpotong (had token).')
    if (ralatBentuk) throw ralatBentuk
    if (r.parsed_output == null) throw new Error('Model tidak memulangkan output berstruktur.')
    return r.parsed_output as z.infer<S>
  }
  // Ketepatan tatabahasa dan fonik memerlukan lebih banyak pemikiran; cerita dan puisi tidak.
  // Satu tahap di bawah asal (high/medium) untuk mengurangkan token pemikiran, iaitu kos terbesar.
  const effort = (k: KonteksJana): Effort => (prompt.kreatif(k) ? 'low' : 'medium')

  return {
    model: tetapan.model,
    async rangka(k) {
      const o = await panggil(k, 'rangka', skemaRangkaAi(k.blokDibenarkan, k.permintaan.sp), prompt.sistem(k), prompt.rangka(), tetapan.model, effort(k))
      return o.bahagian
    },
    async bahagian(k, rangka) {
      const jenis = rangka ? rangka.jenisBlok : k.blokDibenarkan
      const o = await panggil(k, 'bahagian', skemaBahagianAi(jenis, k.permintaan.sp), prompt.sistem(k), rangka ? prompt.bahagian(rangka) : prompt.dokumen(), tetapan.model, effort(k))
      return o.bahagian as never
    },
    async blok(k, blok: Blok, panduan) {
      return (await panggil(k, 'blok', skemaBlokAi([blok.jenis], k.permintaan.sp), prompt.sistem(k), prompt.blok(blok, panduan), tetapan.model, effort(k))) as Record<string, unknown>
    },
    async jawab(k, soalan, bahan) {
      if (!soalan.length) return []
      const o = await panggil(k, 'jawab', SkemaJawapanAi, prompt.penyemakSistem(k), prompt.penyemak(soalan, bahan), tetapan.modelSemak, 'high')
      return o.jawapan
    },
  }
}
