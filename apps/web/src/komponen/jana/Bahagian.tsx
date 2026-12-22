'use client'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { HAD_SP, KEMAHIRAN, LABEL_ARAS, LABEL_JENIS, kosKuota, type Pengguna } from '@bahan/kongsi'
import { bolehJana } from '../../lib/bayar.ts'
import { binaPermintaan, type Langkah, type Wizard } from '../../lib/wizard.ts'
import { Ikon } from '../Ikon.tsx'

export const WARNA_TEMA = ['#FFC94A', '#9ED9C3', '#F7A47C', '#B7A8EE', '#F2A98A', '#7FCBA9', '#F5B8D0', '#A9C8F5']

const NO_LANGKAH: Record<Langkah, string> = { jenis: '1', asas: '2 hingga 4', sp: '5', pilihan: '6' }
export const teksLangkah = (l: Langkah) => `Langkah ${NO_LANGKAH[l]} daripada 6`

/** Jalur kemajuan: langkah siap sebagai cip bertanda; ketik untuk kembali dengan pilihan dikekalkan. */
export function Jalur({ w, langkah, pergi, sampai }: { w: Wizard; langkah: Langkah; pergi: (l: Langkah) => void; sampai: Langkah }) {
  const susunan: Langkah[] = ['jenis', 'asas', 'sp', 'pilihan']
  const i = susunan.indexOf(langkah)
  const bolehBuka = (l: Langkah) => susunan.indexOf(l) <= susunan.indexOf(sampai)
  const cip = (l: Langkah, label: string, siapLabel: string | null, kunci = l as string) => {
    const keadaan = susunan.indexOf(l) < i ? 'siap' : l === langkah ? 'semasa' : 'akan'
    if (keadaan === 'siap' && siapLabel) {
      return <button key={kunci} type="button" className="jalur-cip siap" onClick={() => pergi(l)} aria-label={`${siapLabel}, ubah`}><Ikon n="tik" saiz={14} tebal={3} />{siapLabel}</button>
    }
    return (
      <button key={kunci} type="button" className={`jalur-cip ${keadaan}`} disabled={keadaan === 'semasa' || !bolehBuka(l)}
        aria-current={keadaan === 'semasa' ? 'step' : undefined} onClick={() => pergi(l)}>{label}</button>
    )
  }
  return (
    <nav className="jalur" aria-label="Langkah">
      {cip('jenis', '1 · Jenis', w.jenis && LABEL_JENIS[w.jenis])}
      {cip('asas', '2 · Tahun', w.tahun ? `Tahun ${w.tahun}` : null, 'tahun')}
      {cip('asas', '3 · Tema', w.tema.length ? (w.tema.length > 1 ? `${w.tema.length} tema` : w.tema[0]!) : null, 'tema')}
      {cip('asas', '4 · Kemahiran', w.kemahiran ? KEMAHIRAN[w.kemahiran] : null, 'kemahiran')}
      {cip('sp', langkah === 'sp' ? '5 · Pilih SP' : '5 · SP', w.sp.length ? `${w.sp.length} SP` : null)}
      {cip('pilihan', '6 · Pilihan', null)}
    </nav>
  )
}

export function Ringkasan({ w, langkah, saya, children }: { w: Wizard; langkah: Langkah; saya: Pengguna; children: ReactNode }) {
  const r = binaPermintaan(w)
  const baris: [string, ReactNode][] = [
    ['Jenis', w.jenis ? LABEL_JENIS[w.jenis] : '—'],
    ['Tahun', w.tahun ? `Tahun ${w.tahun}` : '—'],
    ['Tema', w.tema.length ? w.tema.join(', ') : '—'],
    ['Kemahiran', w.kemahiran ? KEMAHIRAN[w.kemahiran] : '—'],
  ]
  if (langkah === 'sp') baris.push(['SP dipilih', <span key="sp" className="lencana">{w.sp.length} / {w.jenis ? HAD_SP[w.jenis].maks : 0}</span>])
  else if (w.sp.length) baris.push(['SP', w.sp.join(', ')])
  if (langkah === 'pilihan') {
    if (w.jenis === 'lembaran_kerja') baris.push(['Soalan', `${w.bilSoalan} · ${LABEL_ARAS[w.aras].label}`])
    if (w.jenis === 'soalan_pentaksiran') baris.push(['Soalan', `${w.bilSoalan} · TP${w.tp.join(', ')}`])
    if (w.jenis === 'modul_latihan') baris.push(['Latihan', `${w.latihanSetema} setiap tema`])
  }
  return (
    <aside className="kad ringkasan lekat" aria-labelledby="ringkasan">
      <h2 id="ringkasan" style={{ fontSize: 26 }}>Ringkasan</h2>
      <dl>{baris.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {children}
      {langkah === 'pilihan' && r.success && (
        <p className="kecil redup" style={{ textAlign: 'center', fontWeight: 700, marginTop: 12 }}>
          {!bolehJana(saya, kosKuota(r.data))
            ? saya.baki.jumlah >= kosKuota(r.data)
              ? 'Had harian dicapai. Cuba lagi esok.'
              : saya.baki.jumlah === 0 ? 'Set anda sudah habis.' : `Permintaan ini memerlukan ${kosKuota(r.data)} set, tetapi hanya ${saya.baki.jumlah} berbaki.`
            : `Guna ${kosKuota(r.data)} daripada ${saya.baki.jumlah} set berbaki`}
          {saya.baki.jumlah < kosKuota(r.data) && <> <Link href="/harga/">Lihat pelan</Link></>}
        </p>
      )}
    </aside>
  )
}

export function Pelangkah({ nilai, min, maks, ubah, label }: { nilai: number; min: number; maks: number; ubah: (n: number) => void; label: string }) {
  return (
    <div className="pelangkah" role="group" aria-label={label}>
      <button type="button" aria-label="Kurangkan" disabled={nilai <= min} onClick={() => ubah(nilai - 1)}><span aria-hidden="true" style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>−</span></button>
      <output aria-live="polite">{nilai}</output>
      <button type="button" aria-label="Tambah" disabled={nilai >= maks} onClick={() => ubah(nilai + 1)}><Ikon n="tambah" tebal={2.8} /></button>
    </div>
  )
}

export function Suis({ aktif, ubah, label, huraian }: { aktif: boolean; ubah: (b: boolean) => void; label: string; huraian: string }) {
  const id = `suis-${label.replace(/\W+/g, '-')}`
  return (
    <div className="baris-suis">
      <div><p id={id} style={{ fontWeight: 800 }}>{label}</p><p className="kecil redup">{huraian}</p></div>
      <button type="button" role="switch" className="suis" aria-checked={aktif} aria-labelledby={id} onClick={() => ubah(!aktif)} />
    </div>
  )
}
