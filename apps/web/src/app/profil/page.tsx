'use client'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { PELAN, labelProduk } from '@bahan/kongsi'
import { URL_API, api, mesejRalat } from '../../lib/api.ts'
import { rm, tarikhBM } from '../../lib/bayar.ts'
import { useBatalLangganan, useSejarahBayar } from '../../lib/kueri.ts'
import { BorangProfil, useSimpanProfil } from '../../komponen/BorangProfil.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { DialogKad } from '../../komponen/DialogKad.tsx'
import { Tip } from '../../komponen/Maskot.tsx'
import { MeterSet } from '../../komponen/MeterSet.tsx'
import { Rangka, panggilan, useSesi } from '../../komponen/Rangka.tsx'

function Sejarah() {
  const q = useSejarahBayar()
  if (q.isPending || q.error || !q.data?.length) return null
  return (
    <section className="kad" aria-labelledby="sejarah">
      <h2 id="sejarah" style={{ fontSize: 22 }}>Sejarah bayaran</h2>
      <ul className="sejarah">
        {q.data.map((b) => (
          <li key={b.id}>
            <div>
              <strong>{tarikhBM(b.dibayarPada ?? b.dicipta)}</strong>
              <div className="kecil redup">{labelProduk(b.produk)} · {rm(b.amaunSen)}</div>
            </div>
            {b.resit && (b.status === 'dibayar' || b.status === 'dipulangkan')
              ? <a className="btn btn-resit" href={`${URL_API}/v1/resit/${encodeURIComponent(b.resit)}`} target="_blank" rel="noopener"><Ikon n="muatTurun" saiz={16} /> Resit</a>
              : <span className={`lencana-status${b.status === 'gagal' ? ' gagal' : ''}`}>{b.status === 'gagal' ? 'Tidak berjaya' : b.status === 'dipulangkan' ? 'Dipulangkan' : 'Menunggu'}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

function PelanSaya() {
  const p = useSesi()
  const l = p.pelan && p.pelan.status !== 'tamat' ? p.pelan : null
  const [kadBuka, setKadBuka] = useState(false)
  const tutupKad = useCallback(() => setKadBuka(false), [])
  const batal = useBatalLangganan()
  const [sahkan, setSahkan] = useState(false)
  const auto = l?.cara === 'auto'
  const tamat = l ? tarikhBM(l.tamatPada) : ''

  return (
    <>
      <section className="kad" id="pelan" aria-labelledby="pelan-tajuk" style={{ scrollMarginTop: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div>
            <h2 id="pelan-tajuk" style={{ fontSize: 24 }}>{l ? PELAN[l.pelan].nama : 'Pelan saya'}</h2>
            <p className="redup">{l ? `${auto ? 'Bulanan' : 'Pas prabayar'} · ${rm(l.hargaSen)}${auto ? '/bln' : ''}` : 'Percuma'}</p>
          </div>
          {l?.pengasas && <span className="lencana" style={{ background: 'var(--dakwat)', color: '#fff' }}>★ Pengasas</span>}
        </div>

        {l && (
          <div className="pelan-kotak" style={{ margin: '14px 0' }}>
            {l.status === 'gagal_bayar' ? (
              <strong>Pembayaran kad{l.kadAkhir4 ? ` berakhir ${l.kadAkhir4}` : ''} tidak berjaya.</strong>
            ) : l.status === 'batal' ? (
              <strong>Auto-baharu dibatalkan. {PELAN[l.pelan].nama} kekal aktif hingga {tamat}.</strong>
            ) : auto ? (
              <strong>Caj seterusnya: {rm(l.hargaSen)} pada {tamat}</strong>
            ) : (
              <strong>Pas anda tamat pada {tamat}</strong>
            )}
            <span className="kecil redup">
              {l.status === 'gagal_bayar'
                ? 'Kemas kini kad supaya pelan tidak terhenti. Kami cuba semula secara automatik.'
                : l.pengasas && auto && l.status === 'aktif' ? 'Harga pengasas kekal untuk anda selagi pelan aktif.' : ''}
            </span>
          </div>
        )}

        <div style={{ marginTop: l ? 0 : 14 }}><MeterSet baki={p.baki} pelan={p.pelan} /></div>
        <p className="kecil redup" style={{ marginTop: 8 }}>{p.hadHarian.guna} daripada {p.hadHarian.had} janaan digunakan hari ini. Had harian bermula semula setiap tengah malam.</p>

        {l?.kadAkhir4 && (
          <p style={{ margin: '16px 0 0' }}><strong>Kad berakhir {l.kadAkhir4}</strong></p>
        )}

        <div className="pelan-tindakan" style={{ marginTop: 16 }}>
          {!l && <Link className="btn btn-utama btn-kecil" href="/harga/">Lihat pelan</Link>}
          {!l && <Link className="btn btn-garis" href="/bayar/?produk=pek">Beli pek kredit</Link>}
          {l && <Link className="btn btn-garis" href="/harga/">Tukar pelan</Link>}
          {l && auto && l.status !== 'batal' && <button className="btn btn-garis" onClick={() => setKadBuka(true)}>Kemas kini kad</button>}
          {l && auto && l.status !== 'batal' && !sahkan && <button className="btn btn-garis" onClick={() => setSahkan(true)}>Batal auto-baharu</button>}
          {l && auto && l.status === 'batal' && <Link className="btn btn-garis" href="/bayar/?produk=cikgu_plus&cara=auto">Mulakan semula</Link>}
          {l && !auto && <Link className="btn btn-garis" href="/bayar/?produk=cikgu_plus&cara=prabayar&bulan=1">Sambung pas</Link>}
        </div>

        {kadBuka && l && <DialogKad pelan={l} tutup={tutupKad} />}
        {sahkan && l && (
          <div className="pelan-batal" style={{ marginTop: 14 }} role="alertdialog" aria-labelledby="batal-tajuk">
            <h3 id="batal-tajuk">Batal auto-baharu?</h3>
            <p>Tiada caj lagi. {PELAN[l.pelan].nama} kekal aktif hingga <strong>{tamat}</strong>. Selepas itu akaun kembali ke Percuma, dan semua bahan kekal di Pustaka.</p>
            {batal.error && <Tip ralat>{mesejRalat(batal.error)}</Tip>}
            <button className="btn btn-gelap btn-penuh" disabled={batal.isPending} onClick={() => batal.mutate(undefined, { onSuccess: () => setSahkan(false) })}>Ya, batal auto-baharu</button>
            <button className="btn btn-garis btn-penuh" onClick={() => setSahkan(false)}>Kekalkan pelan</button>
          </div>
        )}
      </section>

      <Link href="/ajak/" className="kad" style={{ background: '#FFF0BF', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, textDecoration: 'none', color: 'var(--dakwat)', padding: '16px 22px' }}>
        <span><strong>Ajak rakan</strong>: anda dan rakan dapat +1 set percuma</span>
        <Ikon n="kanan" />
      </Link>
      <Sejarah />
    </>
  )
}

function IsiProfil() {
  const p = useSesi()
  const simpan = useSimpanProfil()
  const qc = useQueryClient()
  const [keluar, setKeluar] = useState(false)
  // Pautan /pelan menuju ke #pelan, tetapi bahagian itu hanya wujud selepas sesi dimuatkan.
  useEffect(() => {
    if (window.location.hash === '#pelan') document.getElementById('pelan')?.scrollIntoView()
  }, [])

  async function logKeluar() {
    setKeluar(true)
    await api('/v1/auth/logout', { kaedah: 'POST', tanpaAlih: true }).catch(() => {})
    qc.clear()
    window.location.assign('/log-masuk/')
  }

  return (
    <div className="isi isi-sempit tindanan">
      <PelanSaya />
      <section className="kad" aria-labelledby="butiran">
        <h2 id="butiran" style={{ fontSize: 22, marginBottom: 20 }}>Butiran cikgu</h2>
        <p className="redup" style={{ marginTop: -12, marginBottom: 20 }}>{p.emel}</p>
        <BorangProfil awal={{ nama: p.nama, sekolah: p.sekolah ?? '', tahun: p.tahun }} ralat={simpan.error}
          onHantar={(v) => simpan.mutate({ nama: v.nama, sekolah: v.sekolah.trim() || null, tahun: v.tahun })}>
          <span role="status" className="kecil redup">{simpan.isSuccess ? 'Disimpan.' : ''}</span>
          <button type="submit" className="btn btn-utama" disabled={simpan.isPending}>Simpan</button>
        </BorangProfil>
      </section>
      <section className="kad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <p>Log masuk sebagai <strong>{p.emel}</strong></p>
        <button className="btn btn-bahaya" onClick={logKeluar} disabled={keluar}><Ikon n="keluar" /> Log keluar</button>
      </section>
    </div>
  )
}

function Hero() {
  const p = useSesi()
  return (
    <div style={{ marginTop: 36 }}>
      <h1>Profil {panggilan(p.nama)}</h1>
      <p className="sub">Tahun yang diajar diisi terus ke dalam wizard Jana.</p>
    </div>
  )
}

export default function Profil() {
  return <Rangka aktif="profil" hero={<Hero />}><IsiProfil /></Rangka>
}
