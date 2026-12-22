import type { FormatFail, Salinan } from '@bahan/kongsi'
import type { MetaCetak } from '@bahan/blok'
import { laksana } from '../db/pangkalan.ts'
import { hashEksport, muatDokumen } from '../dokumen.ts'
import type { Kerja } from '../pekerja/baris.ts'
import type { KonteksPekerja } from '../pekerja/gelung.ts'
import { renderDocx } from './docx.ts'
import type { PemaparPdf } from './pdf.ts'

export const JENIS_KANDUNGAN: Record<FormatFail, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

/**
 * Hasilkan fail untuk versi semasa dokumen. Fail disimpan di bawah hash kandungan semasa,
 * jadi jika guru menyunting selepas meminta, pautan lama tidak sekali-kali menunjukkan kandungan baharu.
 */
export function pengendaliEksport(pdf: PemaparPdf) {
  return async (ktx: KonteksPekerja, k: Kerja) => {
    const { format, salinan } = k.muatan as { format: FormatFail; salinan: Salinan }
    const d = await muatDokumen(ktx.pool, k.dokumen_id!, null)
    if (!d?.kandungan || d.status !== 'done') return
    const hash = hashEksport(d, format, salinan)
    const meta: MetaCetak = { permintaan: d.permintaan, sekolah: d.sekolah, sp: d.sp }
    const data = format === 'pdf' ? (await pdf.render(d.kandungan, meta, salinan)).pdf : await renderDocx(d.kandungan, meta, salinan)
    const kunci = `${d.id}/${hash.slice(0, 24)}-${salinan}.${format}`
    await ktx.storan.simpan(kunci, data, JENIS_KANDUNGAN[format])
    await laksana(ktx.pool, 'INSERT IGNORE INTO fail_eksport (dokumen_id, format, salinan, hash, kunci) VALUES (?,?,?,?,?)', [d.id, format, salinan, hash, kunci])
  }
}
