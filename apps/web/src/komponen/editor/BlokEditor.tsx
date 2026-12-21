'use client'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LABEL_BLOK, type Blok } from '@bahan/kongsi'
import { Ikon } from '../Ikon.tsx'

const TELEFON = '(max-width: 720px)'
const langganTelefon = (f: () => void) => {
  const m = window.matchMedia(TELEFON)
  m.addEventListener('change', f)
  return () => m.removeEventListener('change', f)
}
const useTelefon = () => useSyncExternalStore(langganTelefon, () => window.matchMedia(TELEFON).matches, () => false)

const NOTA_PANTAS = ['Lebih mudah', 'Lebih mencabar', 'Tukar perkataan']

export interface TindakanBlok {
  pilih: (id: string | null) => void
  sunting: (ya: boolean) => void
  alih: (id: string, arah: -1 | 1) => void
  padam: () => void
  janaSemula: (id: string, nota?: string) => void
}
interface Boleh { naik: boolean; turun: boolean }

function BarBlok({ b, sunting, boleh, t }: { b: Blok; sunting: boolean; boleh: Boleh; t: TindakanBlok }) {
  const [jana, setJana] = useState(false)
  const [nota, setNota] = useState('')
  const telefon = useTelefon()
  const isi = (
    // Klik dalam bar tidak sampai kepada blok, walaupun melalui portal.
    <div onClick={(e) => e.stopPropagation()}>
      {/* Semasa menyunting, latar tiada supaya teks pada muka surat boleh disentuh. */}
      {!sunting && <div className="lembar-latar" onClick={() => t.pilih(null)} />}
      {jana && (
        <form className="panel-jana" onSubmit={(e) => { e.preventDefault(); t.janaSemula(b.id, nota.trim() || undefined) }}>
          <strong>Jana semula</strong>
          <div className="cip-baris" style={{ margin: '10px 0' }}>
            {NOTA_PANTAS.map((n) => <button key={n} type="button" className="cip" onClick={() => t.janaSemula(b.id, n)}>{n}</button>)}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="input" aria-label="Nota untuk Cikgu Aiman" placeholder="Atau tulis nota sendiri" maxLength={500} value={nota}
              onChange={(e) => setNota(e.target.value)} />
            <button className="btn btn-garis" type="submit">Jana</button>
          </div>
        </form>
      )}
      <div className="bar-blok" role="toolbar" aria-label={`Tindakan untuk ${LABEL_BLOK[b.jenis]}`}>
        <button type="button" aria-label={sunting ? 'Selesai menyunting' : 'Sunting'} title={sunting ? 'Selesai' : 'Sunting'} aria-pressed={sunting}
          onClick={() => { setJana(false); t.sunting(!sunting) }}><Ikon n={sunting ? 'tik' : 'pensel'} /></button>
        <button type="button" aria-label="Jana semula" title="Jana semula" aria-expanded={jana} className={jana ? 'aktif' : undefined}
          onClick={() => { t.sunting(false); setJana(!jana) }}><Ikon n="ulang" /></button>
        <button type="button" aria-label="Alih ke atas" title="Alih ke atas" disabled={!boleh.naik} onClick={() => t.alih(b.id, -1)}><Ikon n="atas" /></button>
        <button type="button" aria-label="Alih ke bawah" title="Alih ke bawah" disabled={!boleh.turun} onClick={() => t.alih(b.id, 1)}><Ikon n="bawah" /></button>
        <button type="button" aria-label="Padam" title="Padam" onClick={() => t.padam()}><Ikon n="padam" /></button>
      </div>
    </div>
  )
  // Pada telefon bar menjadi lembaran bawah, di luar kertas yang dizum.
  return telefon ? createPortal(isi, document.body) : isi
}

/** Pembungkus blok dalam pratonton: pilih, bar tindakan, tanda amaran dan keadaan menunggu. */
export function BungkusBlok({ b, nod, dipilih, sunting, menunggu, amaran, boleh, t }: {
  b: Blok; nod: ReactNode; dipilih: boolean; sunting: boolean; menunggu: boolean; amaran: string[]; boleh: Boleh; t: TindakanBlok
}) {
  return (
    <div
      className={`blok-bungkus${dipilih ? ' dipilih' : ''}${menunggu ? ' menunggu' : ''}`}
      role="group" tabIndex={0} data-blok={b.id}
      aria-label={`${LABEL_BLOK[b.jenis]}${dipilih ? ', dipilih' : ''}`} aria-busy={menunggu || undefined}
      onClick={() => !menunggu && !dipilih && t.pilih(b.id)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') return t.pilih(null)
        if (e.target !== e.currentTarget || menunggu || (e.key !== 'Enter' && e.key !== ' ')) return
        e.preventDefault()
        t.pilih(b.id)
      }}
    >
      {nod}
      {amaran.length > 0 && !dipilih && <span className="blok-amaran" title={amaran.join(' ')} role="img" aria-label={`Perlu disemak: ${amaran.join(' ')}`}>!</span>}
      {dipilih && !menunggu && <BarBlok b={b} sunting={sunting} boleh={boleh} t={t} />}
    </div>
  )
}
