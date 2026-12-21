'use client'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { TAHUN_TERSEDIA, type Pengguna } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { Ikon } from './Ikon.tsx'
import { Tip } from './Maskot.tsx'

export interface NilaiProfil { nama: string; sekolah: string; tahun: number[] }

export function useSimpanProfil() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: Partial<{ nama: string; sekolah: string | null; tahun: number[]; onboarding: true }>) => api<Pengguna>('/v1/me', { kaedah: 'PATCH', badan: b }),
    onSuccess: (p) => qc.setQueryData(['saya'], p),
  })
}

/** Nama, sekolah, subjek dan Tahun yang diajar. Digunakan oleh Onboarding dan Profil. */
export function BorangProfil({ awal, onHantar, ralat, children }: {
  awal: NilaiProfil; onHantar: (v: NilaiProfil) => void; ralat?: unknown; children: React.ReactNode
}) {
  const [v, setV] = useState(awal)
  const togolTahun = (t: number) => setV((x) => ({ ...x, tahun: x.tahun.includes(t) ? x.tahun.filter((y) => y !== t) : [...x.tahun, t].sort() }))
  return (
    <form onSubmit={(e) => { e.preventDefault(); onHantar(v) }} style={{ display: 'grid', gap: 26 }}>
      <div className="grid grid-2" style={{ gap: 24 }}>
        <div className="medan">
          <label htmlFor="nama">Nama</label>
          <input id="nama" className="input" value={v.nama} maxLength={120} required onChange={(e) => setV({ ...v, nama: e.target.value })} />
          <span className="kecil redup">Dari akaun Google anda.</span>
        </div>
        <div className="medan">
          <label htmlFor="sekolah">Nama sekolah <span className="redup">(pilihan)</span></label>
          <input id="sekolah" className="input" value={v.sekolah} maxLength={160} placeholder="cth. SK Taman Melati" onChange={(e) => setV({ ...v, sekolah: e.target.value })} />
          <span className="kecil redup">Dicetak di kepala lembaran kerja.</span>
        </div>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 10 }}>Subjek</legend>
        <div className="cip-baris">
          <button type="button" className="cip" aria-pressed="true"><span className="tik"><Ikon n="tik" saiz={16} /></span>Bahasa Melayu SK</button>
          <button type="button" className="cip" disabled>Bahasa Melayu SJK <span className="akan-datang">Akan datang</span></button>
          <button type="button" className="cip" disabled>Subjek lain <span className="akan-datang">Akan datang</span></button>
        </div>
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 10 }}>Tahun yang cikgu ajar <span className="redup">(boleh pilih lebih dari satu)</span></legend>
        <div className="cip-baris">
          {[1, 2, 3, 4, 5, 6].map((t) => (
            <button key={t} type="button" className="cip" aria-pressed={v.tahun.includes(t)} onClick={() => togolTahun(t)}>
              <span className="tik"><Ikon n="tik" saiz={16} /></span>Tahun {t}
            </button>
          ))}
        </div>
        <p className="kecil redup" style={{ marginTop: 10 }}>
          Bahan untuk Tahun {TAHUN_TERSEDIA[0]} hingga {TAHUN_TERSEDIA[TAHUN_TERSEDIA.length - 1]} tersedia sekarang. Tahun 4 hingga 6 akan menyusul.
        </p>
      </fieldset>
      {ralat ? <Tip ralat>{mesejRalat(ralat)}</Tip> : null}
      <div style={{ borderTop: '2px solid var(--garis)', paddingTop: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        {children}
      </div>
    </form>
  )
}
