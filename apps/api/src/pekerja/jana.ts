import {
  SkemaDokumen, adalahSoalan, perluRangka, semuaBlok,
  type Bahagian, type Blok, type Dokumen, type DokumenPenuh, type Peringkat, type Semakan,
} from '@bahan/kongsi'
import { beriBonusRujukan } from '../bayar/rujukan.ts'
import { laksana, satu } from '../db/pangkalan.ts'
import { muatDokumen } from '../dokumen.ts'
import { muatPokok } from '../kurikulum.ts'
import type { Kerja } from './baris.ts'
import type { KonteksPekerja } from './gelung.ts'
import { muatPembetulan } from './pembetulan.ts'
import { perluDisemak, sepadan } from './pengesah.ts'
import { sahkanBlok, tanpaJawapan, type BahagianMentah, type KonteksJana, type RangkaBahagian } from './penulis.ts'
import { semakBlok, type Masalah } from './penyemak.ts'
import { blokUntuk, ralatStruktur } from './resepi.ts'

/** Pusingan tulis semula bagi blok yang gagal semakan, sebelum masalah ditunjukkan kepada guru sebagai amaran. */
const PUSINGAN_SEMAK = 2
const CUBAAN_BAHAGIAN = 2

export class RalatKandungan extends Error {}

export async function binaKonteks(ktx: KonteksPekerja, d: DokumenPenuh): Promise<KonteksJana> {
  const p = d.permintaan
  const pokok = await muatPokok(ktx.pool, p.subjek, p.tahun)
  if (!pokok) throw new Error(`Kurikulum Tahun ${p.tahun} tiada.`)
  const sk = pokok.sk.filter((s) => s.sp.some((x) => p.sp.includes(x.kod)))
  return {
    permintaan: p,
    sk: sk.map((s) => ({ kod: s.kod, tajuk: s.tajuk })),
    sp: sk.flatMap((s) => s.sp).filter((x) => p.sp.includes(x.kod)).map(({ kod, pernyataan, butiran }) => ({ kod, pernyataan, butiran })),
    tp: pokok.sk.find((s) => s.kemahiran === p.kemahiran)?.tp ?? [],
    tema: pokok.tema.filter((t) => p.tema.includes(t.nama)).map(({ nama, situasi }) => ({ nama, situasi })),
    blokDibenarkan: blokUntuk(p),
    pembetulan: await muatPembetulan(ktx.pool),
  }
}

async function peringkat(ktx: KonteksPekerja, id: string, p: Peringkat, butiran: string | null = null) {
  await laksana(ktx.pool, `UPDATE dokumen SET status='running', peringkat=?, butiran_peringkat=?, mula_pada=COALESCE(mula_pada, NOW(3)) WHERE id=?`, [p, butiran, id])
}

/** Beri id berurutan dan sahkan setiap blok. */
function susun(mentah: BahagianMentah[]): Dokumen {
  let n = 0
  const bahagian: Bahagian[] = mentah.map((s, i) => ({
    id: `b${i + 1}`, tajuk: s.tajuk, arahan: s.arahan ?? '', tema: s.tema ?? null,
    blok: s.blok.map((b) => sahkanBlok(b, `k${++n}`)),
  }))
  return SkemaDokumen.parse({ bahagian })
}

function ralatRangka(r: RangkaBahagian, s: BahagianMentah): string[] {
  const salah: string[] = []
  const jenis = s.blok.map((b) => b.jenis as Blok['jenis'])
  if (jenis.some((j) => !r.jenisBlok.includes(j))) salah.push('Jenis blok di luar rangka.')
  const n = jenis.filter(adalahSoalan).length
  if (n !== r.bilSoalan) salah.push(`Bahagian perlu ${r.bilSoalan} soalan, ada ${n}.`)
  return salah
}

/** Lebih kecil bilangan panggilan serentak, lebih kurang risiko had kadar. */
async function hadSerentak<T>(tugas: (() => Promise<T>)[], had: number): Promise<T[]> {
  const hasil: T[] = new Array(tugas.length)
  let seterusnya = 0
  await Promise.all(Array.from({ length: Math.min(had, tugas.length) }, async () => {
    while (seterusnya < tugas.length) {
      const i = seterusnya++
      hasil[i] = await tugas[i]!()
    }
  }))
  return hasil
}

/** Semak bahasa dan jawapan; tulis semula blok bermasalah. Masalah yang kekal menjadi amaran untuk guru. */
async function semakDanBaiki(ktx: KonteksPekerja, k: KonteksJana, dok: Dokumen, sasaran?: string): Promise<{ dok: Dokumen; semakan: Semakan }> {
  const tahun = k.permintaan.tahun
  let masalah: Masalah[] = []
  let disahkan = new Set<string>()
  for (let pusingan = 0; ; pusingan++) {
    const blok = semuaBlok(dok).filter((b) => !sasaran || b.id === sasaran)
    masalah = blok.flatMap((b) => semakBlok(b, tahun, ktx.kamus))
    const soalan = blok.filter(perluDisemak).filter((b) => !disahkan.has(b.id))
    const bahan = semuaBlok(dok).filter((b) => !adalahSoalan(b.jenis))
    const jawapan = soalan.length ? await ktx.penulis.jawab(k, soalan.map(tanpaJawapan), bahan) : []
    for (const b of soalan) {
      const j = jawapan.find((x) => x.id === b.id)
      if (j && sepadan(b, j.jawapan)) disahkan.add(b.id)
      else masalah.push({ blokId: b.id, tahap: 'ralat', mesej: `Jawapan tidak dapat disahkan oleh penyemak (penyemak menjawab "${j?.jawapan ?? 'tiada'}").` })
    }
    const rosak = [...new Set(masalah.filter((m) => m.tahap === 'ralat').map((m) => m.blokId))]
    if (!rosak.length || pusingan >= PUSINGAN_SEMAK) break
    for (const id of rosak) {
      const lama = semuaBlok(dok).find((b) => b.id === id)!
      const sebab = masalah.filter((m) => m.blokId === id).map((m) => m.mesej)
      try {
        const baru = sahkanBlok(await ktx.penulis.blok(k, lama, { sebab }), id)
        if (baru.jenis !== lama.jenis) continue
        dok = gantiBlok(dok, baru)
        disahkan.delete(id)
      } catch (e) {
        ktx.log.warn({ err: e, blok: id }, 'blok gagal ditulis semula')
      }
    }
  }
  disahkan = new Set([...disahkan].filter((id) => semuaBlok(dok).some((b) => b.id === id)))
  const amaran = masalah.map(({ blokId, mesej }) => ({ blokId, mesej }))
  return { dok, semakan: { disahkan: [...disahkan], amaran } }
}

export const gantiBlok = (d: Dokumen, baru: Blok): Dokumen => ({
  bahagian: d.bahagian.map((s) => ({ ...s, blok: s.blok.map((b) => (b.id === baru.id ? baru : b)) })),
})

export async function janaDokumen(ktx: KonteksPekerja, kerja: Kerja) {
  const d = await muatDokumen(ktx.pool, kerja.dokumen_id!, null)
  if (!d || d.status === 'done') return
  const k = await binaKonteks(ktx, d)
  const p = d.permintaan
  let mentah: BahagianMentah[]
  if (perluRangka(p)) {
    await peringkat(ktx, d.id, 'rangka')
    const rangka = await ktx.penulis.rangka(k)
    if (!rangka.length) throw new RalatKandungan('Rangka kosong.')
    let siap = 0
    await peringkat(ktx, d.id, 'bahagian', `0 daripada ${rangka.length}`)
    // Setiap bahagian ditulis berasingan; hanya bahagian yang gagal dicuba semula.
    mentah = (await hadSerentak(rangka.map((r) => async () => {
      for (let cubaan = 1; ; cubaan++) {
        try {
          const s = (await ktx.penulis.bahagian(k, r))[0]
          if (!s) throw new RalatKandungan('Bahagian kosong.')
          const salah = ralatRangka(r, s)
          if (salah.length) throw new RalatKandungan(salah.join(' '))
          s.tema = r.tema
          susun([s])
          await peringkat(ktx, d.id, 'bahagian', `${++siap} daripada ${rangka.length}`)
          return s
        } catch (e) {
          if (cubaan >= CUBAAN_BAHAGIAN) throw e
          ktx.log.warn({ err: e, bahagian: r.tajuk }, 'bahagian dicuba semula')
        }
      }
    }), 3))
  } else {
    await peringkat(ktx, d.id, 'bahagian')
    mentah = await ktx.penulis.bahagian(k, null)
  }

  let dok = susun(mentah)
  const struktur = ralatStruktur(p, dok)
  if (struktur.length) throw new RalatKandungan(struktur.slice(0, 5).join(' '))

  await peringkat(ktx, d.id, 'semakan')
  const hasil = await semakDanBaiki(ktx, k, dok)
  dok = hasil.dok
  await laksana(ktx.pool, `UPDATE dokumen SET status='done', kandungan=?, kandungan_asal=?, versi=1, semakan=?, model=?, versi_prompt=?,
      peringkat=NULL, butiran_peringkat=NULL, ralat=NULL, siap_pada=NOW(3) WHERE id=? AND status <> 'done'`, [
    JSON.stringify(dok), JSON.stringify(dok), JSON.stringify(hasil.semakan), ktx.penulis.model, ktx.versiPrompt, d.id,
  ])
  // Bonus rujukan tidak boleh menggagalkan atau mengulang kerja: hanya id pengguna dan kod ralat dilog.
  let penggunaId = 0
  try {
    penggunaId = Number((await satu(ktx.pool, 'SELECT pengguna_id FROM dokumen WHERE id=?', [d.id]))?.pengguna_id)
    await beriBonusRujukan(ktx.pool, penggunaId)
  } catch (e) {
    ktx.log.warn({ penggunaId, kod: (e as { code?: string })?.code ?? (e instanceof Error ? e.name : 'ralat') }, 'bonus rujukan gagal')
  }
}

/** Tulis semula satu blok atas permintaan guru, kemudian gantikan blok itu dalam versi terkini dokumen. */
export async function janaSemulaBlok(ktx: KonteksPekerja, kerja: Kerja) {
  const { blokId, nota } = kerja.muatan as { blokId: string; nota?: string }
  const d = await muatDokumen(ktx.pool, kerja.dokumen_id!, null)
  const lama = d?.kandungan && semuaBlok(d.kandungan).find((b) => b.id === blokId)
  if (!d || !lama) return
  const k = await binaKonteks(ktx, d)
  const baru = sahkanBlok(await ktx.penulis.blok(k, lama, { nota }), blokId)
  if (baru.jenis !== lama.jenis) throw new RalatKandungan('Jenis blok berubah.')
  if (baru.sp.some((x) => !d.permintaan.sp.includes(x))) throw new RalatKandungan('SP di luar permintaan.')
  const { dok: diperiksa, semakan } = await semakDanBaiki(ktx, k, { bahagian: [{ id: 'x', tajuk: 'x', arahan: '', tema: null, blok: [baru] }] }, blokId)
  const blokAkhir = semuaBlok(diperiksa)[0]!

  // Kunci optimis: jika guru menyunting serentak, baca semula dan cuba lagi supaya suntingan itu tidak hilang.
  for (let i = 0; i < 5; i++) {
    const b = await satu(ktx.pool, 'SELECT versi, kandungan, semakan FROM dokumen WHERE id=?', [d.id])
    if (!b?.kandungan) return
    const semasa = typeof b.kandungan === 'string' ? JSON.parse(b.kandungan) as Dokumen : b.kandungan as Dokumen
    if (!semuaBlok(semasa).some((x) => x.id === blokId)) return // blok dipadam oleh guru
    const lamaSemak: Semakan = (typeof b.semakan === 'string' ? JSON.parse(b.semakan) : b.semakan) ?? { disahkan: [], amaran: [] }
    const semakanBaru: Semakan = {
      disahkan: [...lamaSemak.disahkan.filter((x) => x !== blokId), ...semakan.disahkan],
      amaran: [...lamaSemak.amaran.filter((x) => x.blokId !== blokId), ...semakan.amaran],
    }
    const h = await laksana(ktx.pool, `UPDATE dokumen SET kandungan=?, semakan=?, versi=versi+1 WHERE id=? AND versi=?`, [
      JSON.stringify(gantiBlok(semasa, blokAkhir)), JSON.stringify(semakanBaru), d.id, b.versi,
    ])
    if (h.affectedRows === 1) return
  }
  throw new Error('Dokumen sentiasa berubah; blok tidak dapat disimpan.')
}

