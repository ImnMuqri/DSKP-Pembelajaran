'use client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { PELAN, PEK, labelProduk } from '@bahan/kongsi'
import { RalatApi, URL_API, api, mesejRalat } from '../../../lib/api.ts'
import { keQueryProduk, rm, type ItemBayar } from '../../../lib/bayar.ts'
import { Ikon } from '../../../komponen/Ikon.tsx'
import { Maskot, RalatAiman } from '../../../komponen/Maskot.tsx'
import { MeterSet } from '../../../komponen/MeterSet.tsx'
import { Rangka, RangkaTulang, useSesi } from '../../../komponen/Rangka.tsx'

const SELANG = 2000
/** Selepas ini tinjauan berhenti dan teks "menunggu bank" ditunjukkan. */
const HAD_MASA = 120_000

function Langkah({ kini }: { kini: 0 | 1 }) {
  const baris = ['Bayaran dihantar dari bank', 'Menunggu pengesahan', 'Pelan diaktifkan']
  return (
    <ol className="langkah-bayar">
      {baris.map((t, i) => {
        const gaya = i === 0 ? 'siap' : i === 1 ? (kini === 1 ? 'siap' : 'kini') : kini === 1 ? 'kini' : ''
        return <li key={t} className={gaya}><i aria-hidden="true">{gaya === 'siap' && <Ikon n="tik" saiz={14} tebal={3} />}</i>{t}</li>
      })}
    </ol>
  )
}

function Berjaya({ b }: { b: ItemBayar }) {
  const saya = useSesi()
  const p = b.produk
  const pek = p.jenis === 'pek'
  const nama = p.jenis === 'pelan' ? PELAN[p.pelan].nama : 'Pek kredit'
  const jumlah = rm(b.amaunSen)
  return (
    <div className="selesai">
      <Maskot pose="ibu-jari" lebar={170} />
      <h2>{pek ? `Terima kasih, cikgu! ${PEK.set} set sudah ditambah.` : `Terima kasih, cikgu! ${nama} sudah aktif.`}</h2>
      <p className="redup">
        Resit dihantar ke e-mel anda.{saya.pelan?.pengasas && !pek ? ` Harga pengasas ${rm(saya.pelan.hargaSen)} kekal untuk anda.` : ''}
      </p>
      <div className="kad">
        <MeterSet baki={saya.baki} pelan={saya.pelan} />
      </div>
      <p className="kecil redup">{labelProduk(p)} · {jumlah}{b.resit && <> · <a href={`${URL_API}/v1/resit/${encodeURIComponent(b.resit)}`} target="_blank" rel="noopener">Lihat resit</a></>}</p>
      <div className="selesai-tindakan">
        <Link className="btn btn-utama btn-penuh" href="/jana/">Mula jana <Ikon n="kanan" /></Link>
        <Link className="btn-pautan" href="/pelan/">Lihat Pelan saya</Link>
      </div>
    </div>
  )
}

function Menunggu({ b, lama, semak, menyemak }: { b: ItemBayar; lama: boolean; semak: () => void; menyemak: boolean }) {
  return (
    <div className="selesai">
      <Maskot pose="berfikir" lebar={170} />
      <h2>{lama ? 'Bank anda sedang mengesahkan bayaran' : 'Sebentar ya cikgu, kami sedang menyemak bayaran'}</h2>
      <p className="redup">
        {lama
          ? 'FPX kadang-kadang ambil beberapa minit. Anda boleh tutup halaman ini, kami akan e-mel bila siap.'
          : 'Halaman ini akan dikemas kini sendiri. Anda juga boleh tutup, kami akan e-mel bila siap.'}
      </p>
      <div className="kad">
        <Langkah kini={0} />
        <p className="kecil redup" style={{ marginTop: 14 }}>{labelProduk(b.produk)} · {rm(b.amaunSen)} · No. rujukan {b.id}</p>
      </div>
      <div className="selesai-tindakan">
        <button className="btn btn-garis btn-penuh" onClick={semak} disabled={menyemak}>Semak semula sekarang</button>
        <Link className="btn-pautan" href="/">Kembali ke Utama</Link>
      </div>
    </div>
  )
}

function Gagal({ b }: { b: ItemBayar }) {
  // Pembayaran kemas kini kad tidak boleh dimulakan semula di /bayar (rantaian langganan sudah wujud): ke Pelan saya.
  const saya = useSesi()
  const adaPelan = saya.pelan !== null && saya.pelan.status !== 'tamat' && saya.pelan.cara === 'auto'
  return (
    <div className="selesai">
      <Maskot pose="avatar" lebar={130} />
      <h2>Bayaran tidak diteruskan</h2>
      <p className="redup">Tiada wang ditolak. Ini boleh berlaku jika halaman ditutup, masa tamat atau bank menolak. Cuba lagi, atau pilih cara bayar lain.</p>
      <p className="notis" style={{ width: '100%', background: '#EAF8F2', color: 'var(--hijau)' }}><Ikon n="tik" saiz={18} />Akaun dan bahan anda tidak terjejas.</p>
      <div className="selesai-tindakan">
        <Link className="btn btn-utama btn-penuh" href={adaPelan ? '/profil/#pelan' : `/bayar/?${keQueryProduk(b.produk)}`}>Cuba lagi <Ikon n="kanan" /></Link>
        <Link className="btn-pautan" href="/harga/">Pilih cara bayar lain</Link>
      </div>
    </div>
  )
}

function Selesai() {
  const id = useSearchParams().get('id')
  const qc = useQueryClient()
  const [mula] = useState(() => Date.now())
  const [lama, setLama] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setLama(true), HAD_MASA)
    return () => clearTimeout(t)
  }, [])
  const q = useQuery({
    queryKey: ['bayar', id],
    queryFn: () => api<ItemBayar>(`/v1/pembayaran/${encodeURIComponent(id!)}`),
    enabled: !!id && /^\d+$/.test(id),
    retry: (n, e) => !(e instanceof RalatApi) && n < 2,
    // CHIP "error" kekal menunggu. Hanya tinjau semasa menunggu dan dalam dua minit pertama.
    refetchInterval: (x) => (x.state.data?.status === 'menunggu' && Date.now() - mula < HAD_MASA ? SELANG : false),
    staleTime: 0,
  })
  const status = q.data?.status
  useEffect(() => {
    if (status === 'dibayar') void qc.invalidateQueries({ queryKey: ['saya'] })
  }, [status, qc])

  if (!id || !/^\d+$/.test(id)) return <div className="isi"><RalatAiman mesej="Pautan ini tidak lengkap." /></div>
  if (q.isPending) return <div className="isi"><div className="tulang" style={{ height: 380, maxWidth: 520, margin: '0 auto' }} /></div>
  if (!q.data) {
    const hilang = q.error instanceof RalatApi && q.error.status === 404
    return <div className="isi"><RalatAiman mesej={hilang ? 'Bayaran ini tidak dijumpai.' : mesejRalat(q.error)} cubaLagi={hilang ? undefined : () => q.refetch()} /></div>
  }
  const b = q.data
  return (
    <div className="isi" role="status" aria-live="polite">
      {b.status === 'dibayar' && <Berjaya b={b} />}
      {b.status === 'menunggu' && <Menunggu b={b} lama={lama} semak={() => void q.refetch()} menyemak={q.isFetching} />}
      {b.status === 'gagal' && <Gagal b={b} />}
      {b.status === 'dipulangkan' && (
        <div className="selesai"><h2>Bayaran ini telah dipulangkan</h2><Link className="btn btn-garis" href="/harga/">Lihat harga</Link></div>
      )}
    </div>
  )
}

export default function Halaman() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif={null} hero={<h1 style={{ marginTop: 36 }}>Pembayaran</h1>}><Selesai /></Rangka>
    </Suspense>
  )
}
