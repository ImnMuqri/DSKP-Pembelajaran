'use client'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { LABEL_JENIS, type Jenis } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { rmHalus } from '../lib/bayar.ts'
import { masaLalu } from '../lib/masa.ts'
import { RalatAiman } from './Maskot.tsx'

type Langkah = 'rangka' | 'bahagian' | 'blok' | 'jawab'
interface Kos {
  kadarMyr: number
  jumlahSen: number
  tanpaHarga: number
  jenis: { jenis: Jenis; siap: number; gagal: number; set: number; kosSen: number; seSetSen: number | null }[]
  seSetSen: number | null
  janaSemula: { bil: number; kosSen: number; purataSen: number | null }
  langkah: { langkah: Langkah; model: string; panggilan: number; input: number; cache: number; output: number; pemikiran: number; kosSen: number }[]
  dokumen: { id: string; tajuk: string | null; jenis: Jenis; set: number; panggilan: number; kosSen: number; pada: string }[]
}

const LABEL_LANGKAH: Record<Langkah, string> = { rangka: 'Rangka', bahagian: 'Tulis bahagian', blok: 'Tulis semula blok', jawab: 'Semak jawapan' }
const bil = (n: number) => n.toLocaleString('en-MY')
const atauSengkang = (sen: number | null) => (sen === null ? '–' : rmHalus(sen))

/** Kos AI sebenar daripada token yang dilaporkan oleh Claude bagi setiap panggilan. */
export function KosAi() {
  const [hari, setHari] = useState(30)
  const q = useQuery({
    queryKey: ['admin', 'kos', hari],
    queryFn: () => api<Kos>(`/v1/admin/kos?hari=${hari}`),
    placeholderData: (lama) => lama,
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <div className="tulang" style={{ height: 260 }} aria-busy="true" aria-label="Memuatkan" />
  const k = q.data
  return (
    <section className="kad" aria-labelledby="kos">
      <div className="seksyen-kepala">
        <h2 id="kos">Kos AI</h2>
        <select className="cip" aria-label="Tempoh kos" value={hari} onChange={(e) => setHari(Number(e.target.value))}>
          {[7, 30, 90].map((n) => <option key={n} value={n}>{n} hari lepas</option>)}
        </select>
      </div>
      {k.langkah.length === 0 ? <p className="redup">Belum ada panggilan AI direkod dalam tempoh ini.</p> : (
        <>
          <p><strong>{atauSengkang(k.seSetSen)}</strong> bagi setiap set yang siap. Jumlah {rmHalus(k.jumlahSen)}, termasuk percubaan yang gagal.</p>
          <p className="kecil redup" style={{ margin: '6px 0 0' }}>
            Jana semula soalan: {k.janaSemula.bil} kali, purata {atauSengkang(k.janaSemula.purataSen)}. Kadar USD 1 = RM{k.kadarMyr.toFixed(2)}.
          </p>
          {k.tanpaHarga > 0 && <p className="kecil" style={{ marginTop: 6 }}><strong>{k.tanpaHarga} panggilan</strong> guna model tanpa harga dalam senarai, jadi kos sebenar lebih tinggi.</p>}

          {k.jenis.length > 0 && (
            <div className="skrol-x" style={{ marginTop: 16 }}>
              <table className="jadual-admin">
                <thead><tr><th>Jenis bahan</th><th>Siap</th><th>Gagal</th><th>Set</th><th>Kos</th><th>Kos seset</th></tr></thead>
                <tbody>{k.jenis.map((j) => (
                  <tr key={j.jenis}><td>{LABEL_JENIS[j.jenis]}</td><td>{j.siap}</td><td>{j.gagal}</td><td>{j.set}</td><td>{rmHalus(j.kosSen)}</td><td><strong>{atauSengkang(j.seSetSen)}</strong></td></tr>
                ))}</tbody>
              </table>
            </div>
          )}

          <h3 style={{ margin: '24px 0 10px' }}>Ikut langkah</h3>
          <div className="skrol-x">
            <table className="jadual-admin">
              <thead><tr><th>Langkah</th><th>Model</th><th>Panggilan</th><th>Token masuk</th><th>Token cache</th><th>Token keluar</th><th>Pemikiran</th><th>Kos</th></tr></thead>
              <tbody>{k.langkah.map((l) => (
                <tr key={`${l.langkah}-${l.model}`}>
                  <td>{LABEL_LANGKAH[l.langkah]}</td><td className="kecil">{l.model}</td><td>{bil(l.panggilan)}</td><td>{bil(l.input)}</td><td>{bil(l.cache)}</td>
                  <td>{bil(l.output)}</td><td>{l.output ? `${Math.round((l.pemikiran / l.output) * 100)}%` : '–'}</td><td>{rmHalus(l.kosSen)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>

          {k.dokumen.length > 0 && (
            <>
              <h3 style={{ margin: '24px 0 10px' }}>Bahan terkini</h3>
              <div className="skrol-x">
                <table className="jadual-admin">
                  <thead><tr><th>Masa</th><th>Bahan</th><th>Set</th><th>Panggilan</th><th>Kos</th></tr></thead>
                  <tbody>{k.dokumen.map((d) => (
                    <tr key={d.id}>
                      <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{masaLalu(d.pada)}</td>
                      <td>{d.tajuk === null ? <span className="redup">Bahan dipadam</span> : <Link href={`/admin/dokumen/?id=${d.id}`}><strong>{d.tajuk}</strong></Link>}<div className="kecil redup">{LABEL_JENIS[d.jenis]}</div></td>
                      <td>{d.set}</td><td>{d.panggilan}</td><td><strong>{rmHalus(d.kosSen)}</strong></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
