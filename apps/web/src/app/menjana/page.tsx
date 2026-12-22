'use client'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useState } from 'react'
import { KEMAHIRAN, LABEL_JENIS, LABEL_PERINGKAT, PERINGKAT, type DokumenPenuh } from '@bahan/kongsi'
import { RalatApi, api, mesejRalat } from '../../lib/api.ts'
import { kodKuota } from '../../lib/bayar.ts'
import { useDokumen } from '../../lib/kueri.ts'
import { Awan } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { Maskot, RalatAiman } from '../../komponen/Maskot.tsx'
import { Rangka, RangkaTulang } from '../../komponen/Rangka.tsx'
import { SetHabis } from '../../komponen/SetHabis.tsx'

const useId = () => useSearchParams().get('id')

const KEMAJUAN = { queued: 6, rangka: 22, bahagian: 55, semakan: 85 } as const

function cipPermintaan(d: DokumenPenuh): string[] {
  const p = d.permintaan
  const c = [LABEL_JENIS[p.jenis], `Tahun ${p.tahun}`, ...p.tema, KEMAHIRAN[p.kemahiran], `${p.sp.length} SP`]
  if (p.jenis === 'lembaran_kerja' || p.jenis === 'soalan_pentaksiran') c.push(`${p.pilihan.bilSoalan} soalan`)
  return c
}

function HeroMenjana() {
  const d = useDokumen(useId()).data
  return (
    <>
      <Awan gaya={{ top: 70, right: '5%', opacity: 0.14 }} lebar={150} />
      <div style={{ marginTop: 36 }}>
        <h1>{d ? `${d.status === 'done' ? 'Siap' : d.status === 'failed' ? 'Tidak dapat menjana' : 'Menjana'} ${LABEL_JENIS[d.jenis].toLowerCase()}` : 'Menjana bahan'}</h1>
        {d && <p className="sub" style={{ marginTop: 6 }}>{d.tajuk}</p>}
        {d && (
          <div className="jalur">
            {cipPermintaan(d).map((c) => <span key={c} className="jalur-cip siap"><Ikon n="tik" saiz={14} tebal={3} />{c}</span>)}
          </div>
        )}
      </div>
    </>
  )
}

function Menjana() {
  const id = useId()
  const dok = useDokumen(id)
  const router = useRouter()
  const qc = useQueryClient()
  const d = dok.data

  useEffect(() => {
    if (d?.status !== 'done') return
    void qc.invalidateQueries({ queryKey: ['senarai'] })
    const t = setTimeout(() => router.replace(`/dokumen/?id=${encodeURIComponent(d.id)}`), 1500)
    return () => clearTimeout(t)
  }, [d?.status, d?.id, router, qc])

  const [habis, setHabis] = useState(false)
  const tutupHabis = useCallback(() => setHabis(false), [])
  const cubaLagi = useMutation({
    mutationFn: () => api<{ id: string }>('/v1/generations', { badan: d!.permintaan }),
    onSuccess: ({ id: baru }) => {
      void qc.invalidateQueries({ queryKey: ['saya'] })
      router.replace(`/menjana/?id=${encodeURIComponent(baru)}`)
    },
    onError: (e) => {
      if (kodKuota(e) === 'set_habis') {
        setHabis(true)
        void qc.invalidateQueries({ queryKey: ['saya'] })
      }
    },
  })

  if (!id) return <div className="isi"><RalatAiman mesej="Pautan ini tidak lengkap." /></div>
  if (dok.isPending) return <div className="isi"><div className="tulang" style={{ height: 420, maxWidth: 900, margin: '0 auto' }} /></div>
  if (!d) {
    const hilang = dok.error instanceof RalatApi && dok.error.status === 404
    return <div className="isi"><RalatAiman mesej={hilang ? 'Bahan ini tidak dijumpai. Mungkin ia telah dipadam.' : mesejRalat(dok.error)} cubaLagi={hilang ? undefined : () => dok.refetch()} /></div>
  }

  const gagal = d.status === 'failed'
  const siap = d.status === 'done'
  const semasa = d.status === 'queued' ? -1 : siap ? PERINGKAT.length : PERINGKAT.indexOf(d.peringkat ?? 'rangka')
  const peratus = siap ? 100 : d.status === 'queued' || !d.peringkat ? KEMAJUAN.queued : KEMAJUAN[d.peringkat]

  return (
    <div className="isi" style={{ maxWidth: 948 }}>
      {habis && <SetHabis kod="set_habis" tutup={tutupHabis} />}
      <div className="kad" style={{ display: 'flex', flexWrap: 'wrap', gap: 36, alignItems: 'center', padding: 40 }}>
        <div style={{ flex: '0 0 220px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, margin: '0 auto' }}>
          <p className="gelembung gelembung-lilac" style={{ textAlign: 'center', fontSize: 17 }}>
            {gagal ? 'Maaf cikgu, kali ini tak menjadi.' : siap ? 'Siap! Saya dah semak setiap jawapan dalam skema.' : 'Sekejap ya cikgu, saya sedang susun soalan.'}
          </p>
          <Maskot pose={siap ? 'ibu-jari' : gagal ? 'avatar' : 'berfikir'} lebar={gagal ? 140 : 170} />
        </div>
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          {gagal ? (
            <>
              <h2 style={{ fontSize: 30 }}>Bahan tidak dapat disiapkan</h2>
              <p style={{ margin: '14px 0' }}>{d.ralat ?? 'Maaf, bahan ini tidak dapat disiapkan.'}</p>
              <p className="notis">Kuota cikgu tidak digunakan untuk percubaan ini.</p>
              {cubaLagi.error && <div style={{ marginTop: 14 }}><RalatAiman mesej={cubaLagi.error instanceof RalatApi && cubaLagi.error.status === 429 ? 'Had harian dicapai. Cuba lagi esok.' : mesejRalat(cubaLagi.error)} /></div>}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 22 }}>
                <button className="btn btn-utama" onClick={() => cubaLagi.mutate()} disabled={cubaLagi.isPending}><Ikon n="ulang" /> Cuba lagi</button>
                <Link className="btn btn-garis" href="/pustaka/">Ke Pustaka</Link>
              </div>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 30 }} aria-live="polite">{siap ? 'Siap!' : 'Sedang menjana…'}</h2>
              <div className="kemajuan" style={{ marginTop: 18 }} role="progressbar" aria-label="Kemajuan" aria-valuemin={0} aria-valuemax={100} aria-valuenow={peratus}>
                <div style={{ width: `${peratus}%` }} />
              </div>
              <ol className="peringkat" aria-label="Peringkat">
                {PERINGKAT.map((p, i) => {
                  const k = i < semasa ? 'siap' : i === semasa ? 'semasa' : 'akan'
                  const label = k === 'semasa' && d.butiranPeringkat ? d.butiranPeringkat : LABEL_PERINGKAT[p]
                  return (
                    <li key={p} className={k} aria-current={k === 'semasa' ? 'step' : undefined}>
                      <span className="bulat" aria-hidden="true">{k === 'siap' && <Ikon n="tik" saiz={16} tebal={3} />}</span>
                      {label}<span className="sr">{k === 'siap' ? ', selesai' : k === 'semasa' ? ', sedang berjalan' : ''}</span>
                    </li>
                  )
                })}
              </ol>
              {d.status === 'queued' && <p className="kecil redup" style={{ marginTop: -8, marginBottom: 14 }}>Dalam giliran. Kerja akan bermula sebentar lagi.</p>}
              <p style={{ background: 'var(--lavender)', borderRadius: 16, padding: '12px 16px' }} className="redup">
                Biasanya 30 saat hingga seminit. Cikgu boleh tinggalkan halaman ini, bahan akan muncul di Pustaka.
              </p>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 22 }}>
                {siap
                  ? <Link className="btn btn-utama" href={`/dokumen/?id=${encodeURIComponent(d.id)}`}>Buka bahan <Ikon n="kanan" /></Link>
                  : <Link className="btn btn-garis" href="/pustaka/">Ke Pustaka</Link>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function Halaman() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="jana" hero={<HeroMenjana />}><Menjana /></Rangka>
    </Suspense>
  )
}
