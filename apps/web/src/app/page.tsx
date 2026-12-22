'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { JENIS, type DokumenPenuh } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { bolehJana } from '../lib/bayar.ts'
import { useSenarai } from '../lib/kueri.ts'
import { sapaan } from '../lib/masa.ts'
import { dariPermintaan, keQuery, ubah, wizardAwal } from '../lib/wizard.ts'
import { BannerPelan } from '../komponen/BannerPelan.tsx'
import { Awan } from '../komponen/Hiasan.tsx'
import { Ikon } from '../komponen/Ikon.tsx'
import { KadDokumen, KadJenisCepat, TulangKad } from '../komponen/KadDokumen.tsx'
import { Maskot, RalatAiman, Tip } from '../komponen/Maskot.tsx'
import { MeterSet } from '../komponen/MeterSet.tsx'
import { Rangka, panggilan, useSesi } from '../komponen/Rangka.tsx'

function ButangJana({ besar = true }: { besar?: boolean }) {
  const p = useSesi()
  const boleh = bolehJana(p, 1)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 12, maxWidth: 380, width: '100%' }}>
      {boleh ? (
        <Link href="/jana/" className="btn btn-utama" style={besar ? undefined : { fontSize: 18 }}><Ikon n="tambah" tebal={2.6} /> Jana bahan baharu</Link>
      ) : (
        <button className="btn btn-utama" disabled style={besar ? undefined : { fontSize: 18 }}><Ikon n="tambah" tebal={2.6} /> Jana bahan baharu</button>
      )}
      {p.baki.jumlah > 0 && !boleh && <span style={{ fontWeight: 700, fontSize: 14, color: '#D9D5FA' }}>Had harian dicapai. Cuba lagi esok.</span>}
      <div style={{ width: '100%', color: 'var(--dakwat)' }}><MeterSet baki={p.baki} pelan={p.pelan} padat /></div>
    </div>
  )
}

function Hero() {
  const p = useSesi()
  return (
    <>
      <Awan gaya={{ top: 50, left: '2%', opacity: 0.18 }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, alignItems: 'center', justifyContent: 'space-between', marginTop: 40 }}>
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>
          <p className="eyebrow">{sapaan(new Date().getHours())}</p>
          <h1>{panggilan(p.nama)}, nak sediakan bahan apa hari ini?</h1>
          <p className="sub" style={{ maxWidth: 560, marginBottom: 28 }}>
            Pilih SP dari DSKP, dan kami sediakan lembaran kerja, bahan mengajar, modul atau soalan pentaksiran untuk kelas anda.
          </p>
          <ButangJana />
        </div>
        <div style={{ flex: '0 0 280px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, marginBottom: -60 }} className="no-print">
          <p className="gelembung">Hai cikgu! Jom siapkan bahan hari ini.</p>
          <Maskot pose="melambai" lebar={220} />
        </div>
      </div>
    </>
  )
}

function Terkini() {
  const p = useSesi()
  const senarai = useSenarai({ saiz: 3 })
  const router = useRouter()
  const [buka, setBuka] = useState<string | null>(null)
  const terkini = senarai.data?.item ?? []

  async function janaLagi() {
    const d = terkini[0]
    if (!d) return
    setBuka(null)
    try {
      const penuh = await api<DokumenPenuh>(`/v1/generations/${encodeURIComponent(d.id)}`)
      router.push(`/jana/?${keQuery(dariPermintaan(penuh.permintaan))}`)
    } catch (e) {
      setBuka(mesejRalat(e))
    }
  }

  return (
    <section className="seksyen" aria-labelledby="terkini">
      <div className="seksyen-kepala">
        <h2 id="terkini">Terkini</h2>
        {terkini.length > 0 && <Link href="/pustaka/" style={{ fontWeight: 800 }}>Lihat semua di Pustaka</Link>}
      </div>
      {senarai.isPending ? (
        <div className="grid grid-3"><TulangKad n={3} tinggi={140} /></div>
      ) : senarai.error ? (
        <RalatAiman mesej={mesejRalat(senarai.error)} cubaLagi={() => senarai.refetch()} />
      ) : terkini.length === 0 ? (
        <div className="kad" style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <Maskot pose="membentang" lebar={130} />
          <div style={{ flex: '1 1 260px' }}>
            <h3 style={{ fontSize: 24 }}>Pustaka cikgu masih kosong. Jom jana bahan pertama!</h3>
            <p className="redup" style={{ margin: '8px 0 16px' }}>Pilih jenis bahan di atas, atau mula dari awal.</p>
            {bolehJana(p, 1) && <Link href="/jana/" className="btn btn-utama" style={{ fontSize: 18 }}><Ikon n="tambah" /> Jana bahan baharu</Link>}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-3">{terkini.map((d) => <KadDokumen key={d.id} d={d} baris />)}</div>
          {bolehJana(p, 1) && (
            <button className="btn-pautan" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 14 }} onClick={janaLagi}>
              <Ikon n="ulang" /> Jana lagi dengan tetapan sama
            </button>
          )}
          {buka && <div style={{ marginTop: 12 }}><Tip ralat>{buka}</Tip></div>}
        </>
      )}
    </section>
  )
}

function Utama() {
  const p = useSesi()
  return (
    <div className="isi">
      <BannerPelan pelan={p.pelan} />
      <section className="seksyen" aria-labelledby="cepat">
        <div className="seksyen-kepala"><h2 id="cepat">Jana cepat</h2></div>
        <div className="grid grid-4">
          {JENIS.map((j) => {
            const w = ubah({ ...wizardAwal(p.tahun), langkah: 'asas' }, { jenis: j }).w
            return <KadJenisCepat key={j} jenis={j} href={`/jana/?${keQuery(w)}`} />
          })}
        </div>
      </section>
      <Terkini />
    </div>
  )
}

export default function Halaman() {
  return <Rangka aktif="utama" hero={<Hero />}><Utama /></Rangka>
}
