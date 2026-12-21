import { afterAll, expect, it } from 'vitest'
import type { Browser } from 'playwright'
import { SkemaPermintaan, type Dokumen } from '@bahan/kongsi'
import { PemaparPdf } from '../src/render/pdf.ts'

const pemapar = new PemaparPdf()
afterAll(() => pemapar.tutup())

const dok: Dokumen = { bahagian: [{ id: 's1', tajuk: 'Bahagian A', arahan: 'Jawab.', tema: null, blok: [] }] }
const meta = {
  permintaan: SkemaPermintaan.parse({ jenis: 'lembaran_kerja', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'], pilihan: { bilSoalan: 4, aras: 'mudah', latihan: [], skema: true, kepala: true } }),
  sekolah: null, sp: [{ kod: '2.1.1', pernyataan: 'Membaca' }],
}

it('pelayar yang mati diganti, jadi eksport seterusnya tetap berjaya', async () => {
  expect((await pemapar.render(dok, meta, 'murid')).halaman).toBe(1)
  await (await (pemapar as unknown as { pelayar: Promise<Browser> }).pelayar).close()
  expect((await pemapar.render(dok, meta, 'murid')).halaman).toBe(1)
}, 20_000)
