'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ELAUN_BULANAN, HAD_PENGASAS, PERCUMA, type Bulan } from '@bahan/kongsi'
import { RalatApi } from '../../lib/api.ts'
import { rm } from '../../lib/bayar.ts'
import { usePelanKatalog, useSaya } from '../../lib/kueri.ts'
import { Awan, Bintang, Gelombang } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { RalatAiman } from '../../komponen/Maskot.tsx'
import { Kaki, Logo, Rangka, RangkaTulang } from '../../komponen/Rangka.tsx'

const BULAN: Bulan[] = [1, 3, 12]
const Tik = () => <span className="tik-pudina" aria-hidden="true"><Ikon n="tik" saiz={14} tebal={3} /></span>

const CIRI = [
  ['1 set = salinan murid + skema jawapan', 'PDF dan Word, sedia cetak.'],
  ['Sunting & cetak sepuasnya', 'Sunting, muat turun dan cetak semula tidak dikira, pada semua pelan.'],
  ['Bahan anda kekal milik anda', 'Pustaka tidak dipadam, walaupun pelan tamat.'],
  ['Tak jadi? Tak dikira.', 'Jana yang gagal tidak mengurangkan kuota.'],
  ['Ajak rakan', 'Anda dan rakan masing-masing dapat +1 set percuma.'],
] as const

const SOALAN = [
  ['Boleh batal bila-bila?', 'Boleh. Batal auto-baharu di Pelan saya dengan satu ketik dan satu pengesahan. Akses Plus kekal hingga hujung tempoh yang sudah dibayar.'],
  ['Apa jadi pada bahan saya jika pelan tamat?', 'Bahan anda kekal di Pustaka dan masih boleh disunting, dimuat turun dan dicetak. Hanya menjana bahan baharu memerlukan set.'],
  ['Boleh bayar guna FPX?', 'Boleh. Pas prabayar dan pek kredit boleh dibayar dengan FPX, kad, DuitNow QR atau e-dompet. Pelan bulanan guna kad debit atau kredit.'],
] as const

function IsiHarga({ masuk }: { masuk: boolean }) {
  const [cara, setCara] = useState<'auto' | 'prabayar'>('auto')
  const k = usePelanKatalog()
  if (k.error) return <div className="isi"><RalatAiman mesej="Harga tidak dapat dimuatkan sekarang." cubaLagi={() => k.refetch()} /></div>
  const plus = k.data?.pelan.cikgu_plus
  const ambil = k.data ? HAD_PENGASAS - k.data.pengasasBaki : 0
  const pengasas = !!k.data && k.data.pengasasBaki > 0
  return (
    <div className="isi">
      <div style={{ textAlign: 'center' }}>
        <div className="togol-harga" role="group" aria-label="Cara bayar">
          <button aria-pressed={cara === 'auto'} onClick={() => setCara('auto')}>Bulanan</button>
          <button aria-pressed={cara === 'prabayar'} onClick={() => setCara('prabayar')}>Pas prabayar</button>
        </div>
      </div>
      {!k.data || !plus ? (
        <div className="harga-grid" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="tulang" style={{ height: 380 }} />)}</div>
      ) : (
        <div className="harga-grid">
          <section className="harga-kad" aria-labelledby="h-percuma">
            <h2 id="h-percuma">Percuma</h2>
            <p className="harga-nilai">RM0 <small>untuk mula</small></p>
            <ul className="harga-senarai">
              <li><Tik />{PERCUMA.set} set lengkap semasa daftar</li>
              <li><Tik />{PERCUMA.blok} kali jana semula satu soalan</li>
              <li><Tik />Sunting dan cetak sepuasnya</li>
            </ul>
            <Link className="btn btn-garis" href={masuk ? '/jana/' : '/log-masuk/?kembali=/jana/'}>Mula percuma</Link>
          </section>

          {plus.tersedia && (
            <section className="harga-kad harga-utama" aria-labelledby="h-plus">
              {pengasas && <span className="harga-pita">★ Harga pengasas</span>}
              <h2 id="h-plus">{plus.nama}</h2>
              {cara === 'auto' ? (
                <>
                  <p className="harga-nilai">{rm(plus.autoSen)} <small>/ bulan</small></p>
                  <p className="kecil redup" style={{ marginTop: -8 }}>Kad, auto-baharu. Batal bila-bila.</p>
                </>
              ) : (
                <p className="kecil redup">Bayar sekali untuk 1, 3 atau 12 bulan. Tiada auto-baharu.</p>
              )}
              <ul className="harga-senarai">
                <li><Tik />{k.data.elaunBulanan ?? ELAUN_BULANAN} set setiap bulan</li>
                <li><Tik />Semua 4 jenis bahan</li>
                <li><Tik />Baki tak guna dibawa ke bulan depan</li>
              </ul>
              {pengasas && (
                <p className="harga-pengasas"><strong>Pelanggan pengasas kekalkan harga ini selagi pelan diteruskan tanpa putus.</strong> {ambil.toLocaleString('en-US')} daripada {HAD_PENGASAS.toLocaleString('en-US')} tempat sudah diambil.</p>
              )}
              {cara === 'auto' ? (
                <Link className="btn btn-utama" href="/bayar/?produk=cikgu_plus&cara=auto">Pilih {plus.nama} <Ikon n="kanan" /></Link>
              ) : (
                <div className="pilihan-bulan">
                  {BULAN.map((b) => (
                    <Link key={b} href={`/bayar/?produk=cikgu_plus&cara=prabayar&bulan=${b}`}>
                      <span>{b} bulan{b === 12 && <small>Jimat {rm(plus.autoSen * 12 - plus.prabayarSen[12])}</small>}{b === 3 && plus.autoSen * 3 > plus.prabayarSen[3] && <small>Jimat {rm(plus.autoSen * 3 - plus.prabayarSen[3])}</small>}</span>
                      <span>{rm(plus.prabayarSen[b])}</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="harga-kad" aria-labelledby="h-pek">
            <h2 id="h-pek">Pek kredit</h2>
            <p className="harga-nilai">{rm(k.data.pek.hargaSen).replace('.00', '')} <small>= {k.data.pek.set} set</small></p>
            <ul className="harga-senarai">
              <li><Tik />Tidak luput, guna bila-bila</li>
              <li><Tik />Tambah pada mana-mana pelan</li>
              <li><Tik />FPX, kad, DuitNow QR, e-dompet</li>
            </ul>
            <Link className="btn btn-garis" href="/bayar/?produk=pek">Beli pek kredit</Link>
          </section>
        </div>
      )}

      <section className="kad" aria-labelledby="semua" style={{ marginTop: 28 }}>
        <h2 id="semua" style={{ marginBottom: 18 }}>Apa yang anda dapat, pada semua pelan</h2>
        <div className="semua-pelan">
          {CIRI.map(([t, i]) => (
            <div key={t}><span className="ikon-kuning"><Ikon n="tik" saiz={18} /></span><p><strong>{t}</strong><br /><span className="kecil redup">{i}</span></p></div>
          ))}
        </div>
      </section>

      <section className="faq" aria-labelledby="soalan" style={{ maxWidth: 760, margin: '36px auto 0' }}>
        <h2 id="soalan" style={{ marginBottom: 14 }}>Soalan lazim</h2>
        {SOALAN.map(([s, j], i) => <details key={s} open={i === 0}><summary>{s}</summary><p>{j}</p></details>)}
      </section>
    </div>
  )
}

function HeroHarga({ masuk }: { masuk: boolean }) {
  return (
    <>
      <Awan gaya={{ top: 70, right: '5%', opacity: 0.14 }} lebar={150} />
      <Bintang gaya={{ top: 150, left: '48%' }} saiz={26} />
      <div style={{ marginTop: masuk ? 36 : 28 }}>
        <h1>Mula percuma. Naik taraf bila perlu.</h1>
        <p className="sub">Harga jelas, tiada caj tersembunyi, batal bila-bila.</p>
      </div>
    </>
  )
}

/** Halaman awam: pelawat nampak harga dengan butang Log masuk, guru yang sudah masuk nampak rangka biasa. */
export default function Halaman() {
  const saya = useSaya({ tanpaAlih: true })
  if (saya.isPending) return <RangkaTulang />
  if (saya.data || !(saya.error instanceof RalatApi && saya.error.status === 401)) {
    return <Rangka aktif={null} hero={<HeroHarga masuk />}><IsiHarga masuk /></Rangka>
  }
  return (
    <>
      <header className="hero">
        <div className="hero-dalam">
          <nav className="nav" aria-label="Utama">
            <Logo />
            <span />
            <Link href="/log-masuk/?kembali=/harga/" className="btn btn-gelap">Log masuk</Link>
          </nav>
          <HeroHarga masuk={false} />
        </div>
        <Gelombang />
      </header>
      <main id="isi"><IsiHarga masuk={false} /></main>
      <Kaki />
    </>
  )
}
