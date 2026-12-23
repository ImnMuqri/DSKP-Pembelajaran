'use client'
import { useMutation } from '@tanstack/react-query'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { PELAN, type Bulan, type Produk } from '@bahan/kongsi'
import { RalatApi, api, mesejRalat } from '../../lib/api.ts'
import { produkDariQuery, rm, teksCajBulanan, type KatalogPelan } from '../../lib/bayar.ts'
import { usePelanKatalog, useSebutHarga } from '../../lib/kueri.ts'
import { Ikon } from '../../komponen/Ikon.tsx'
import { RalatAiman, Tip } from '../../komponen/Maskot.tsx'
import { Rangka, RangkaTulang } from '../../komponen/Rangka.tsx'

const BULAN: Bulan[] = [1, 3, 12]

function hargaDariKatalog(k: KatalogPelan, p: Produk): number {
  if (p.jenis === 'pek') return k.pek.hargaSen
  const h = k.pelan[p.pelan]
  return p.cara === 'auto' ? h.autoSen : h.prabayarSen[p.bulan]
}

/** Hari dalam bulan (waktu Malaysia) untuk "pada 22hb setiap bulan", tanpa sesi (tiada sebut harga). */
const hariBulan = () => new Date(Date.now() + 8 * 3_600_000).getUTCDate()

/** Nilai yang dikemas kini selepas pengguna berhenti menaip. */
function useTangguh<T>(nilai: T, ms: number): T {
  const [t, setT] = useState(nilai)
  useEffect(() => {
    const id = setTimeout(() => setT(nilai), ms)
    return () => clearTimeout(id)
  }, [nilai, ms])
  return t
}

function Bayar() {
  const q = useSearchParams()
  const awal = produkDariQuery(q)
  const k = usePelanKatalog()
  const [cara, setCara] = useState<'auto' | 'prabayar'>(awal?.jenis === 'pelan' ? awal.cara : 'auto')
  const [bulan, setBulan] = useState<Bulan>(awal?.jenis === 'pelan' && awal.cara === 'prabayar' ? awal.bulan : 1)
  const [promo, setPromo] = useState('')
  const kodTangguh = useTangguh(promo.trim(), 400)

  const produk: Produk | null = !awal ? null : awal.jenis === 'pek' ? awal : cara === 'auto' ? { jenis: 'pelan', pelan: awal.pelan, cara: 'auto' } : { jenis: 'pelan', pelan: awal.pelan, cara: 'prabayar', bulan }
  const auto = produk?.jenis === 'pelan' && produk.cara === 'auto'
  // Kod promo hanya untuk auto. Yang disebut harga ialah yang dihantar, supaya jumlah yang dipaparkan ialah yang dicaj.
  const kodPromo = auto && kodTangguh ? kodTangguh : undefined
  const sebut = useSebutHarga(produk, kodPromo)
  const tanpaSesi = sebut.error instanceof RalatApi && sebut.error.status === 401
  const ralatSebut = sebut.error && !tanpaSesi ? sebut.error : null

  const hantar = useMutation({
    mutationFn: (p: Produk) => api<{ id: number; urlBayar: string }>('/v1/pembayaran', { badan: { produk: p, ...(kodPromo ? { kodPromo } : {}) } }),
    onSuccess: ({ urlBayar }) => window.location.assign(urlBayar),
  })

  if (!awal || !produk) {
    return (
      <div className="isi isi-sempit">
        <RalatAiman mesej="Pilihan ini tidak dijumpai." />
        <Link className="btn btn-garis" href="/harga/" style={{ marginTop: 16 }}>Lihat harga</Link>
      </div>
    )
  }
  if (k.error) return <div className="isi isi-sempit"><RalatAiman mesej={mesejRalat(k.error)} cubaLagi={() => k.refetch()} /></div>

  const katalogSen = k.data ? hargaDariKatalog(k.data, produk) : null
  // Harga sebenar daripada sebut harga (promo, harga pengasas); tanpa sesi, harga katalog.
  const sen = sebut.data ? sebut.data.amaunSen : tanpaSesi || ralatSebut ? katalogSen : null
  const menaip = auto && promo.trim() !== kodTangguh
  const pelan = awal.jenis === 'pelan' ? k.data?.pelan[awal.pelan] : null
  const pengasas = !!k.data && k.data.pengasasBaki > 0

  return (
    <div className="isi isi-sempit">
      <div className="bayar-grid">
        <div>
          <div className="kad" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: 18 }}>
            <span className="ikon-kuning" style={{ width: 52, height: 52, borderRadius: 16, background: 'var(--lilac)', color: 'var(--biru)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 }} aria-hidden="true">★</span>
            <div style={{ flex: 1 }}>
              <h2 style={{ fontSize: 22 }}>{awal.jenis === 'pek' ? 'Pek kredit' : PELAN[awal.pelan].nama}</h2>
              <p className="kecil redup">
                {awal.jenis === 'pek' ? `${k.data?.pek.set ?? 25} set · tidak luput · guna bila-bila` : `${k.data?.elaunBulanan ?? 30} set sebulan · semua 4 jenis bahan${pengasas ? ' · harga pengasas' : ''}`}
              </p>
            </div>
            <Link href="/harga/" style={{ fontWeight: 800 }}>Tukar</Link>
          </div>

          {awal.jenis === 'pelan' && pelan && (
            <>
              <h2 style={{ fontSize: 20, margin: '24px 0 12px' }}>Pilih cara bayar</h2>
              <div role="radiogroup" aria-label="Cara bayar">
                <button type="button" role="radio" aria-checked={cara === 'auto'} className="pilih-cara" onClick={() => setCara('auto')}>
                  <span className="baris"><span>Bayar bulanan</span><span>{rm(pelan.autoSen)}/bln</span></span>
                  <span className="kecil redup">Kad, auto-baharu setiap bulan. Batal bila-bila di Pelan saya.</span>
                </button>
                <button type="button" role="radio" aria-checked={cara === 'prabayar'} className="pilih-cara" onClick={() => setCara('prabayar')}>
                  <span className="baris"><span>Pas prabayar</span><span>{rm(pelan.prabayarSen[bulan])}</span></span>
                  <span className="kecil redup">Bayar sekali untuk 1, 3 atau 12 bulan. FPX, kad, DuitNow QR atau e-dompet.</span>
                </button>
              </div>
              {cara === 'prabayar' && (
                <div className="cip-baris" role="radiogroup" aria-label="Tempoh" style={{ marginTop: 14 }}>
                  {BULAN.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={bulan === b} aria-pressed={bulan === b} className="cip cip-gelap" onClick={() => setBulan(b)}>
                      {b} bulan · {rm(pelan.prabayarSen[b])}
                    </button>
                  ))}
                </div>
              )}
              {auto && (
                <div className="medan" style={{ marginTop: 18 }}>
                  <label htmlFor="promo">Kod promo (jika ada)</label>
                  <input id="promo" className="input" value={promo} maxLength={40} autoComplete="off" onChange={(e) => setPromo(e.target.value)} />
                </div>
              )}
            </>
          )}
        </div>

        <aside>
          <div className="kad" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
              <strong>Jumlah hari ini</strong>
              <span className="harga-nilai">{sen === null ? '…' : rm(sen)}</span>
            </div>
            {auto && sebut.data && <p style={{ marginTop: 8 }}>{teksCajBulanan(sebut.data)}</p>}
            {auto && tanpaSesi && katalogSen !== null && <p style={{ marginTop: 8 }}>Hari ini, kemudian {rm(katalogSen)} pada {hariBulan()}hb setiap bulan.</p>}
            {/* Notis rantaian sebelum bayar, cth. "Auto-baharu akan dihentikan. Pas bermula 5 Januari 2027." */}
            {!auto && sebut.data?.nota && <p className="notis" style={{ marginTop: 8 }}>{sebut.data.nota}</p>}
            <p className="kecil redup" style={{ marginTop: 8 }}>Cara bayar: {auto ? 'Kad debit atau kredit' : 'FPX, kad, DuitNow QR atau e-dompet'}</p>
          </div>
          {ralatSebut && <div style={{ marginTop: 14 }}><Tip ralat>{mesejRalat(ralatSebut)}</Tip></div>}
          {hantar.error && <div style={{ marginTop: 14 }}><Tip ralat>{mesejRalat(hantar.error)}</Tip></div>}
          <button className="btn btn-utama btn-penuh" style={{ marginTop: 14 }} disabled={sen === null || menaip || !!ralatSebut || hantar.isPending || hantar.isSuccess} onClick={() => hantar.mutate(produk)}>
            {hantar.isPending || hantar.isSuccess ? 'Membawa ke pembayaran…' : <>Teruskan ke pembayaran <Ikon n="kanan" /></>}
          </button>
          <p className="kecil redup" style={{ display: 'flex', gap: 10, marginTop: 14 }}><span aria-hidden="true"><Ikon n="kunci" saiz={16} /></span>Anda akan dibawa ke halaman pembayaran selamat CHIP, kemudian kembali ke sini.</p>
        </aside>
      </div>
    </div>
  )
}

export default function Halaman() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif={null} hero={<h1 style={{ marginTop: 36 }}>Cara bayar</h1>}><Bayar /></Rangka>
    </Suspense>
  )
}
