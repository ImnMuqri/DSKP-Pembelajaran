/** @jsxRuntime automatic */
/** @jsxImportSource react */
import type { CSSProperties, ReactNode } from 'react'
import {
  KEMAHIRAN, adalahSoalan, profilTahun, rujukanCetak,
  type Bahagian, type Blok, type Dokumen, type Permintaan, type Salinan,
} from '@bahan/kongsi'
import { BlokPaparan } from './blok.tsx'
import { jumlahMarkah, kodBahagian, nomborSoalan, ringkasanTp, teksJawapan } from './jawapan.ts'

export interface MetaCetak {
  permintaan: Permintaan
  sekolah: string | null
  sp: { kod: string; pernyataan: string }[]
}

export interface ItemDokumen {
  kunci: string
  nod: ReactNode
  ikutSeterusnya?: boolean
  mulaHalaman?: boolean
}

/** A4 menegak dengan margin 2 cm. Kaki halaman duduk di dalam margin bawah. */
export const TINGGI_KANDUNGAN_MM = 297 - 40

const TAJUK_CETAK = {
  lembaran_kerja: 'LEMBARAN KERJA', bahan_mengajar: 'BAHAN MENGAJAR', modul_latihan: 'MODUL LATIHAN', soalan_pentaksiran: 'SOALAN PENTAKSIRAN',
} as const
export const tajukCetak = (p: Permintaan) => `${TAJUK_CETAK[p.jenis]} BAHASA MELAYU · TAHUN ${p.tahun}`
export const adaRuangNama = (p: Permintaan) => (p.jenis === 'lembaran_kerja' ? p.pilihan.kepala : p.jenis !== 'bahan_mengajar')
export const adaSkema = (p: Permintaan) => p.jenis !== 'lembaran_kerja' || p.pilihan.skema
export const adaKulit = (p: Permintaan) => p.jenis === 'modul_latihan' && p.pilihan.kulit
export const barisJawapan = (b: Blok, tahun: number) => {
  const j = profilTahun(tahun).barisJawapan
  return b.jenis in j ? j[b.jenis as keyof typeof j] : 1
}
/** Skrip guru tidak pernah masuk ke salinan murid. */
export const blokUntuk = (s: Bahagian, salinan: Salinan) => s.blok.filter((b) => salinan === 'guru' || b.jenis !== 'skrip_guru')

const RuangNama = ({ markah }: { markah: number }) => (
  <div className="ck-nama">
    <span className="ck-n1">Nama: <i /></span>
    <span className="ck-n2">Kelas: <i /></span>
    <span className="ck-n2">Tarikh: <i /></span>
    {markah > 0 && <span className="ck-n2">Markah: <i /> / {markah}</span>}
  </div>
)

function Kepala({ meta, dok }: { meta: MetaCetak; dok: Dokumen }) {
  const p = meta.permintaan
  return (
    <header className="ck-kepala">
      {meta.sekolah && <p className="ck-sekolah">{meta.sekolah}</p>}
      <h1>{tajukCetak(p)}</h1>
      <p>Tema: {p.tema.join(', ')}</p>
      {adaRuangNama(p) && <RuangNama markah={p.jenis === 'soalan_pentaksiran' ? jumlahMarkah(dok) : 0} />}
      <hr />
    </header>
  )
}

function Kulit({ meta }: { meta: MetaCetak }) {
  const p = meta.permintaan
  return (
    <div className="ck-kulit">
      {meta.sekolah && <p className="ck-sekolah">{meta.sekolah}</p>}
      <h1>MODUL LATIHAN<br />BAHASA MELAYU</h1>
      <p className="ck-kulit-tahun">TAHUN {p.tahun}</p>
      <div className="ck-kulit-tema">{p.tema.map((t) => <p key={t}>{t}</p>)}</div>
      <p>{KEMAHIRAN[p.kemahiran]}</p>
      <RuangNama markah={0} />
      <h2>Standard Pembelajaran</h2>
      <ul>{meta.sp.map((s) => <li key={s.kod}><strong>{s.kod}</strong> {s.pernyataan}</li>)}</ul>
    </div>
  )
}

/** Menukar dokumen menjadi item aliran yang boleh diukur dan dibahagikan kepada muka surat. */
export function binaAliran(
  dok: Dokumen, meta: MetaCetak, salinan: Salinan,
  opsyen: { bungkus?: (b: Blok, nod: ReactNode) => ReactNode; onUbah?: (b: Blok) => ((x: Blok) => void) | undefined } = {},
): ItemDokumen[] {
  const p = meta.permintaan
  const no = nomborSoalan(dok)
  const item: ItemDokumen[] = []
  if (adaKulit(p)) item.push({ kunci: 'kulit', nod: <Kulit meta={meta} /> })
  else item.push({ kunci: 'kepala', nod: <Kepala meta={meta} dok={dok} />, ikutSeterusnya: true })

  dok.bahagian.forEach((s, i) => {
    const blok = blokUntuk(s, salinan)
    if (!blok.length) return
    item.push({
      kunci: s.id,
      mulaHalaman: p.jenis === 'modul_latihan' && (i > 0 || adaKulit(p)) && s.tema !== dok.bahagian[i - 1]?.tema,
      ikutSeterusnya: true,
      nod: <div className="ck-bahagian"><h2>{s.tajuk}</h2>{s.arahan && <p>{s.arahan}</p>}</div>,
    })
    blok.forEach((b, j) => {
      const nod = <BlokPaparan blok={b} salinan={salinan} no={no.get(b.id)} baris={barisJawapan(b, p.tahun)} onUbah={opsyen.onUbah?.(b)} />
      item.push({
        kunci: b.id,
        // Petikan, puisi dan dialog kekal bersama soalan pertamanya.
        ikutSeterusnya: !adalahSoalan(b.jenis) && j + 1 < blok.length,
        nod: opsyen.bungkus ? opsyen.bungkus(b, nod) : nod,
      })
    })
  })

  if (salinan === 'guru') {
    const adaJawapan = dok.bahagian.some((s) => s.blok.some((b) => teksJawapan(b)))
    if (adaSkema(p) && adaJawapan) {
      item.push({ kunci: 'skema', mulaHalaman: true, ikutSeterusnya: true, nod: <div className="ck-bahagian"><h2>Skema jawapan</h2></div> })
      dok.bahagian.forEach((s, i) => {
        const j = s.blok.flatMap((b) => { const t = teksJawapan(b); return t ? [{ b, t }] : [] })
        j.forEach(({ b, t }, k) => item.push({
          kunci: `skema-${b.id}`,
          nod: <div className="ck-skema">{k === 0 && <h3>{s.tajuk}</h3>}<p><strong>{kodBahagian(s.tajuk, i)}{no.get(b.id)}.</strong> {t}{b.markah ? ` [${b.markah} markah]` : ''}</p></div>,
        }))
      })
    }
    const tp = p.jenis === 'soalan_pentaksiran' ? ringkasanTp(dok) : []
    if (tp.length) item.push({
      kunci: 'jadual-tp',
      nod: (
        <div className="ck-tp">
          <h2>Ringkasan Tahap Penguasaan</h2>
          <table className="bk-jadual">
            <thead><tr><th>TP</th><th>Soalan</th><th>Bilangan</th><th>Markah</th></tr></thead>
            <tbody>{tp.map((r) => <tr key={r.tp}><td>TP{r.tp}</td><td>{r.soalan.join(', ')}</td><td>{r.soalan.length}</td><td>{r.markah}</td></tr>)}</tbody>
          </table>
        </div>
      ),
    })
  }
  return item
}

export function gayaTahun(tahun: number): CSSProperties {
  const t = profilTahun(tahun)
  return { '--ck-teks': `${t.saizTeks}pt`, '--ck-baris': `${t.tinggiBaris}mm`, '--ck-petak-l': `${t.petak.lebar}mm`, '--ck-petak-t': `${t.petak.tinggi}mm` } as CSSProperties
}

export function Halaman({ meta, no, jumlah, children }: { meta: MetaCetak; no: number; jumlah: number; children: ReactNode }) {
  return (
    <section className="cetak ck-halaman" style={gayaTahun(meta.permintaan.tahun)} aria-label={`Muka surat ${no}`}>
      <div className="ck-kandungan">{children}</div>
      <footer className="ck-kaki">
        <span>SP: {meta.sp.map((s) => s.kod).join(', ')}<br />{rujukanCetak(meta.permintaan.tahun)}</span>
        <span>m/s {no}/{jumlah}</span>
      </footer>
    </section>
  )
}

/** Semua item dalam satu lajur selebar kandungan A4, untuk diukur. */
export function AliranUkur({ item, tahun }: { item: ItemDokumen[]; tahun: number }) {
  return <div className="cetak ck-ukur" style={gayaTahun(tahun)}>{item.map((x) => <div key={x.kunci} className="ck-item">{x.nod}</div>)}</div>
}
