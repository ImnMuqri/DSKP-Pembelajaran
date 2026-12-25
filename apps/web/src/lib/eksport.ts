import type { FormatFail, Salinan } from '@bahan/kongsi'

export type JawapanEksport = { url: string } | { menunggu: true } | { gagal: true; ralat: string } | { tiada: true }
export interface PelayanEksport {
  minta(): Promise<JawapanEksport>
  semak(): Promise<JawapanEksport>
}

export const PILIHAN_EKSPORT: { format: FormatFail; salinan: Salinan; label: string }[] = [
  { format: 'pdf', salinan: 'murid', label: 'PDF Murid' },
  { format: 'pdf', salinan: 'guru', label: 'PDF Guru' },
  { format: 'docx', salinan: 'murid', label: 'Word (.docx) Murid' },
  { format: 'docx', salinan: 'guru', label: 'Word (.docx) Guru' },
]

/** Ralat dengan mesej yang sudah sesuai untuk guru. */
export class RalatMesra extends Error {}

const rehat = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Minta fail, kemudian semak sehingga siap. Fail lama yang masih sepadan dipulangkan serta-merta oleh pelayan. */
export async function tungguEksport(p: PelayanEksport, { selang = 1500, had = 90_000 } = {}): Promise<string> {
  let j = await p.minta()
  for (let masa = 0; masa <= had; masa += selang) {
    if ('url' in j) return j.url
    if ('gagal' in j) throw new RalatMesra(j.ralat)
    await rehat(selang)
    // Dokumen berubah semasa menunggu (tab lain): minta semula untuk kandungan terkini.
    j = 'tiada' in j ? await p.minta() : await p.semak()
  }
  throw new RalatMesra('Fail mengambil masa lebih lama daripada biasa. Cuba muat turun sekali lagi sebentar lagi.')
}
