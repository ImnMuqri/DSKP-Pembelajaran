'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { mesejRalat } from '../../lib/api.ts'
import { useSaya } from '../../lib/kueri.ts'
import { BorangProfil, useSimpanProfil } from '../../komponen/BorangProfil.tsx'
import { Awan, Gelombang } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { Maskot, RalatAiman } from '../../komponen/Maskot.tsx'
import { Logo, RangkaTulang } from '../../komponen/Rangka.tsx'

export default function Onboarding() {
  const saya = useSaya()
  const simpan = useSimpanProfil()
  const router = useRouter()
  useEffect(() => {
    if (saya.data?.sudahOnboarding && !simpan.isPending && !simpan.isSuccess) router.replace('/')
  }, [saya.data, simpan.isPending, simpan.isSuccess, router])

  if (saya.isPending) return <RangkaTulang />
  if (!saya.data) return <main className="isi" style={{ paddingTop: 40 }}><RalatAiman mesej={mesejRalat(saya.error)} cubaLagi={() => saya.refetch()} /></main>
  const p = saya.data
  const selesai = () => router.replace('/')

  return (
    <>
      <header className="hero" style={{ paddingBottom: 120 }}>
        <Awan gaya={{ top: 40, right: '30%', opacity: 0.16 }} lebar={150} />
        <div className="hero-dalam" style={{ maxWidth: 920, display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 520px' }}>
            <Logo putih />
            <p className="eyebrow" style={{ marginTop: 36 }}>Kenali cikgu</p>
            <h1>Sikit tentang kelas cikgu</h1>
            <p className="sub">Supaya saya boleh isi pilihan dan kepala dokumen secara automatik. Semua boleh diubah kemudian di Profil.</p>
          </div>
          <Maskot pose="membentang" lebar={190} gaya={{ marginBottom: -70, flex: 'none' }} />
        </div>
        <Gelombang />
      </header>
      <main className="isi isi-sempit">
        <div className="kad" style={{ padding: 36 }}>
          <BorangProfil
            awal={{ nama: p.nama, sekolah: p.sekolah ?? '', tahun: p.tahun }}
            ralat={simpan.error}
            onHantar={(v) => simpan.mutate({ nama: v.nama, sekolah: v.sekolah.trim() || null, tahun: v.tahun, onboarding: true }, { onSuccess: selesai })}
          >
            <button type="button" className="btn-pautan" disabled={simpan.isPending} onClick={() => simpan.mutate({ onboarding: true }, { onSuccess: selesai })}>Langkau dulu</button>
            <button type="submit" className="btn btn-utama" disabled={simpan.isPending}>Mula guna <Ikon n="kanan" /></button>
          </BorangProfil>
        </div>
      </main>
    </>
  )
}
