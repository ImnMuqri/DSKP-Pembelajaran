'use client'
import Link from 'next/link'
import { PELAN, PERCUMA, ELAUN_BULANAN, PEK } from '@bahan/kongsi'
import { rm, tarikhBM, type KodKuota } from '../lib/bayar.ts'
import { useSaya, usePelanKatalog } from '../lib/kueri.ts'
import { Dialog } from './Dialog.tsx'
import { Ikon } from './Ikon.tsx'
import { Maskot } from './Maskot.tsx'
import { panggilan } from './Rangka.tsx'

type Kod = Exclude<KodKuota, 'had_harian'>

/** Dialog bila set (402 set_habis) atau jana semula blok percuma (402 blok_habis) sudah habis. Had harian tidak membukanya. */
export function SetHabis({ kod, tutup }: { kod: Kod; tutup: () => void }) {
  const saya = useSaya()
  const katalog = usePelanKatalog()
  const p = saya.data
  if (!p) return null
  const berpelan = p.pelan !== null && p.pelan.status !== 'tamat'
  const nama = panggilan(p.nama)
  const tajuk = kod === 'blok_habis'
    ? `${nama}, ${PERCUMA.blok} kali jana semula percuma dah digunakan`
    : berpelan ? `${nama}, ${p.baki.bulanan?.diberi ?? ELAUN_BULANAN} set bulan ini dah habis` : `${nama}, ${PERCUMA.set} set percuma dah digunakan`
  const cikgu = katalog.data?.pelan.cikgu_plus
  const harga = cikgu?.tersedia ? cikgu.autoSen : null
  const pek = katalog.data?.pek ?? PEK
  const baharu = p.baki.elaunSeterusnya

  return (
    <Dialog tajuk={tajuk} tutup={tutup}>
      <div className="habis">
        <Maskot pose="avatar" lebar={48} hiasan />
        <p className="redup">Pilihan anda sedang disimpan. Pilih satu cara untuk teruskan:</p>
      </div>
      <div className="habis-pilihan">
        {!berpelan && harga !== null && (
          <section className="habis-kad habis-utama">
            <h3>{PELAN.cikgu_plus.nama}<span>{rm(harga)}/bln</span></h3>
            <p className="kecil redup">{ELAUN_BULANAN} set sebulan untuk semua jenis bahan. Atau pas prabayar dengan FPX.</p>
            <Link className="btn btn-utama btn-penuh btn-kecil" href="/bayar/?produk=cikgu_plus&cara=auto">Pilih {PELAN.cikgu_plus.nama}</Link>
          </section>
        )}
        <section className={`habis-kad${berpelan || harga === null ? ' habis-utama' : ''}`}>
          <h3>Pek kredit<span>{rm(pek.hargaSen)}</span></h3>
          <p className="kecil redup">{pek.set} set, tidak luput. Boleh guna terus sekarang.</p>
          <Link className={`btn btn-penuh ${berpelan || harga === null ? 'btn-utama btn-kecil' : 'btn-garis'}`} href="/bayar/?produk=pek">Beli pek kredit</Link>
        </section>
        {berpelan && baharu && (
          <section className="habis-kad">
            <h3>Tunggu kuota baharu<span>{tarikhBM(baharu, true)}</span></h3>
            <p className="kecil redup">{ELAUN_BULANAN} set baharu masuk secara automatik pada tarikh pembaharuan.</p>
          </section>
        )}
        <section className="habis-kad">
          <h3>Ajak rakan<span>+1 percuma</span></h3>
          <p className="kecil redup">Anda dan rakan masing-masing dapat 1 set percuma bila rakan daftar.</p>
          <Link className="btn btn-garis btn-penuh" href="/ajak/">Ajak rakan</Link>
        </section>
      </div>
      <p className="notis" style={{ marginTop: 14 }}><Ikon n="tik" saiz={18} />Bahan yang sudah ada masih boleh disunting, dimuat turun dan dicetak.</p>
      <button type="button" className="btn-pautan" style={{ display: 'block', margin: '10px auto 0' }} onClick={tutup} data-tutup>Tutup</button>
    </Dialog>
  )
}
