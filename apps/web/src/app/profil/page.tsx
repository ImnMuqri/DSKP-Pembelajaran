'use client'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../../lib/api.ts'
import { BorangProfil, useSimpanProfil } from '../../komponen/BorangProfil.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { Rangka, panggilan, useSesi } from '../../komponen/Rangka.tsx'

function IsiProfil() {
  const p = useSesi()
  const simpan = useSimpanProfil()
  const qc = useQueryClient()
  const [keluar, setKeluar] = useState(false)
  const peratus = Math.min(100, Math.round((p.hadHarian.guna / Math.max(1, p.hadHarian.had)) * 100))

  async function logKeluar() {
    setKeluar(true)
    await api('/v1/auth/logout', { kaedah: 'POST', tanpaAlih: true }).catch(() => {})
    qc.clear()
    window.location.assign('/log-masuk/')
  }

  return (
    <div className="isi isi-sempit tindanan">
      <section className="kad" aria-labelledby="kuota">
        <h2 id="kuota" style={{ fontSize: 22 }}>Kuota hari ini</h2>
        <p style={{ margin: '10px 0' }}><strong>{p.baki.jumlah}</strong> set berbaki · {p.hadHarian.guna} daripada {p.hadHarian.had} janaan digunakan hari ini</p>
        <div className="kemajuan" role="progressbar" aria-valuemin={0} aria-valuemax={p.hadHarian.had} aria-valuenow={p.hadHarian.guna} aria-label="Kuota digunakan">
          <div style={{ width: `${peratus}%` }} />
        </div>
        <p className="kecil redup" style={{ marginTop: 8 }}>Kuota bermula semula setiap tengah malam.</p>
      </section>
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
