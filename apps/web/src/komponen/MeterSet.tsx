import Link from 'next/link'
import { PELAN, PERCUMA, type BakiSet, type RingkasanPelan } from '@bahan/kongsi'
import { tarikhBM, teksMeter } from '../lib/bayar.ts'

const RENDAH = 3

/**
 * Meter set. Nombor besar ialah set yang boleh digunakan sekarang; pecahan, tarikh baharu dan satu tindakan hanya bila berguna.
 * Biru bila cukup, kuning bila 3 atau kurang, dan keadaan habis sentiasa ada jalan keluar.
 */
export function MeterSet({ baki, pelan, padat }: { baki: BakiSet; pelan: RingkasanPelan | null; padat?: boolean }) {
  const { tajuk, cip } = teksMeter(baki, pelan)
  const percuma = !baki.bulanan && !baki.blok.berbayar
  const [nombor, ...baris] = tajuk.split(' ')
  // Percuma: bar mengira kantung percuma sahaja. Rujukan dan lain-lain ialah cip.
  const sedia = percuma ? baki.percuma : baki.bulanan ? baki.bulanan.baki + baki.dibawa : baki.jumlah
  const jumlah = percuma ? PERCUMA.set : baki.bulanan ? baki.bulanan.diberi + baki.dibawa : Math.max(baki.jumlah, 1)
  const peratus = Math.min(100, Math.round((sedia / Math.max(1, jumlah)) * 100))
  const habis = baki.jumlah <= 0
  const rendah = !habis && sedia <= RENDAH && !percuma
  const baharu = baki.elaunSeterusnya ? `Baharu pada ${tarikhBM(baki.elaunSeterusnya)}` : null
  const label = percuma ? 'Percuma' : baki.bulanan && pelan ? PELAN[pelan.pelan].nama : 'Pek kredit'

  return (
    <div className={`meter${padat ? ' meter-padat' : ''}${habis || rendah ? ' meter-rendah' : ''}`} data-keadaan={habis ? 'habis' : rendah ? 'rendah' : 'banyak'}>
      <div className="meter-kepala">
        <p className="meter-tajuk"><strong>{nombor}</strong> <span>{baris.join(' ')}</span></p>
        <span className="meter-label">{label}</span>
      </div>
      <div className="meter-bar" role="progressbar" aria-valuemin={0} aria-valuemax={jumlah} aria-valuenow={sedia} aria-label="Set berbaki"><div style={{ width: `${peratus}%` }} /></div>
      {cip.length > 0 && (
        <ul className="meter-cip" aria-label="Pecahan set">
          {cip.map((c) => {
            const i = c.lastIndexOf(' ')
            return <li key={c}>{c.slice(0, i)} <strong>{c.slice(i + 1)}</strong></li>
          })}
        </ul>
      )}
      {percuma && !habis && <p className="kecil redup">Set percuma diberi sekali semasa daftar</p>}
      {!percuma && (baharu || habis) && (
        <p className="kecil redup">{[baharu, habis ? 'sunting dan cetak masih boleh' : null].filter(Boolean).join(' · ')}</p>
      )}
      {percuma && habis && <p className="kecil redup">Sunting dan cetak masih boleh</p>}
      {habis
        ? <Link className="btn btn-utama btn-kecil" href={percuma ? '/harga/' : '/bayar/?produk=pek'}>{percuma ? 'Lihat pelan' : 'Tambah kredit'}</Link>
        : percuma
          ? <Link className="btn-pautan" href="/harga/">Lihat pelan</Link>
          : rendah && <Link className="btn-pautan" href="/bayar/?produk=pek">Tambah kredit</Link>}
    </div>
  )
}
