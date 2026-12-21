'use client'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import type { DokumenPenuh } from '@bahan/kongsi'
import { api, mesejRalat } from '../../../lib/api.ts'
import { Ikon } from '../../../komponen/Ikon.tsx'
import { RalatAiman } from '../../../komponen/Maskot.tsx'
import { Pratonton } from '../../../komponen/Pratonton.tsx'
import { Rangka, RangkaTulang } from '../../../komponen/Rangka.tsx'
import { KadButiran } from '../../../komponen/editor/PanelTepi.tsx'

/** Paparan baca sahaja bagi bahan yang dilaporkan, dengan soalan berkenaan ditanda. */
function Lihat() {
  const s = useSearchParams()
  const id = s.get('id')
  const blok = s.get('blok')
  const q = useQuery({
    queryKey: ['admin', 'dokumen', id],
    queryFn: () => api<DokumenPenuh>(`/v1/admin/generations/${encodeURIComponent(id!)}`),
    enabled: !!id,
  })
  const d = q.data
  useEffect(() => {
    if (!d || !blok) return
    const h = setTimeout(() => document.querySelector(`.kertas [data-blok="${CSS.escape(blok)}"]`)?.scrollIntoView({ block: 'center' }), 300)
    return () => clearTimeout(h)
  }, [d, blok])

  return (
    <div className="isi">
      <Link className="btn btn-garis" href="/admin/?tab=maklum" style={{ marginBottom: 20 }}><Ikon n="kiri" /> Maklum balas</Link>
      {!id ? <RalatAiman mesej="Pautan ini tidak lengkap." />
        : q.error ? <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
        : !d ? <div className="tulang" style={{ height: 600 }} aria-busy="true" aria-label="Memuatkan" />
        : (
          <>
            <h2 style={{ fontSize: 26, marginBottom: 6 }}>{d.tajuk}</h2>
            <p className="redup kecil">Model: {d.model ?? '–'} · Status: {d.status}</p>
            <div className="ruang-editor" style={{ padding: '24px 0' }}>
              {d.kandungan ? (
                <Pratonton dok={d.kandungan} meta={d} salinan="guru"
                  bungkus={(b, nod) => <div data-blok={b.id} className={b.id === blok ? 'blok-dilapor' : undefined}>{nod}</div>} />
              ) : <p>Bahan ini tiada kandungan.</p>}
              <aside className="panel-tepi"><KadButiran d={d} /></aside>
            </div>
          </>
        )}
    </div>
  )
}

export default function AdminDokumen() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="admin" admin hero={<h1 style={{ marginTop: 36 }}>Bahan dilaporkan</h1>}><Lihat /></Rangka>
    </Suspense>
  )
}
