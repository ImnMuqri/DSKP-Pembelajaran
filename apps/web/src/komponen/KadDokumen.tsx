import Link from 'next/link'
import { LABEL_JENIS, type Jenis, type RingkasanDokumen } from '@bahan/kongsi'
import { masaLalu } from '../lib/masa.ts'
import { IKON_JENIS, Ikon } from './Ikon.tsx'

export const HURAIAN_JENIS: Record<Jenis, { ringkas: string; panjang: string; contoh: string }> = {
  lembaran_kerja: {
    ringkas: 'Latihan untuk murid, dengan salinan guru beserta skema.',
    panjang: 'Latihan untuk murid, dengan salinan guru beserta skema.',
    contoh: 'Pecah suku kata, susun perkataan, isi tempat kosong',
  },
  bahan_mengajar: {
    ringkas: 'Petikan, kad imbasan, nota dan aktiviti untuk sesi PdP.',
    panjang: 'Bahan untuk guru guna semasa PdP di kelas.',
    contoh: 'Petikan bacaan, kad imbasan, nota tatabahasa',
  },
  modul_latihan: {
    ringkas: 'Himpunan latihan untuk satu tema atau lebih, siap dengan kulit.',
    panjang: 'Himpunan latihan untuk satu tema atau lebih.',
    contoh: 'Kulit hadapan, isi kandungan, skema di belakang',
  },
  soalan_pentaksiran: {
    ringkas: 'Soalan mengikut TP1 hingga TP6, dengan skema pemarkahan.',
    panjang: 'Soalan mengikut tahap penguasaan TP1 hingga TP6.',
    contoh: 'Objektif, subjektif, skema pemarkahan, jadual TP',
  },
}

/** Dokumen siap dibuka dalam editor; yang masih dijana atau gagal dibuka di skrin Menjana. */
export const pautanDokumen = (d: Pick<RingkasanDokumen, 'id' | 'status'>) =>
  `${d.status === 'done' ? '/dokumen/' : '/menjana/'}?id=${encodeURIComponent(d.id)}`

function Status({ d }: { d: RingkasanDokumen }) {
  if (d.status === 'failed') return <span className="lencana-status gagal">Gagal</span>
  if (d.status !== 'done') return <span className="lencana-status">Sedang dijana</span>
  return null
}

const Lakaran = ({ kecil }: { kecil?: boolean }) => (
  <div className={`lakaran${kecil ? ' lakaran-kecil' : ''}`} aria-hidden="true"><i /><i /><i /><i /><i /></div>
)

export function KadDokumen({ d, baris }: { d: RingkasanDokumen; baris?: boolean }) {
  return (
    <Link href={pautanDokumen(d)} className={`kad-dok j-${d.jenis}${baris ? ' kad-dok-baris' : ''}`}>
      <Lakaran kecil={baris} />
      <div>
        <span className="label-jenis">{LABEL_JENIS[d.jenis]}</span>
        <span className="tajuk">{d.tajuk}</span>
        <span className="kecil redup">{d.tema.join(', ')} · {masaLalu(d.dikemasPada)} <Status d={d} /></span>
      </div>
    </Link>
  )
}

export function KadJenisCepat({ jenis, href }: { jenis: Jenis; href: string }) {
  return (
    <Link href={href} className={`kad-pilih j-${jenis}`} style={{ border: 0, boxShadow: 'var(--bayang)', borderRadius: 28 }}>
      <span className="ikon-jenis"><Ikon n={IKON_JENIS[jenis]} saiz={26} /></span>
      <h3 style={{ fontSize: 22 }}>{LABEL_JENIS[jenis]}</h3>
      <p className="redup" style={{ marginTop: 12 }}>{HURAIAN_JENIS[jenis].ringkas}</p>
    </Link>
  )
}

export function TulangKad({ n, tinggi = 220 }: { n: number; tinggi?: number }) {
  return <>{Array.from({ length: n }, (_, i) => <div key={i} className="tulang" style={{ height: tinggi }} aria-hidden="true" />)}</>
}
