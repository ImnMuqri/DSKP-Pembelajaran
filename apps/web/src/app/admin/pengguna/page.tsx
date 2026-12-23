'use client'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useState } from 'react'
import { LABEL_JENIS, labelProduk, type Jenis, type Produk } from '@bahan/kongsi'
import { api, mesejRalat } from '../../../lib/api.ts'
import { rm, tarikhBM } from '../../../lib/bayar.ts'
import { BeriSet, namaPelan, type ItemPengguna } from '../../../komponen/AdminPengguna.tsx'
import { Ikon } from '../../../komponen/Ikon.tsx'
import { RalatAiman } from '../../../komponen/Maskot.tsx'
import { Rangka, RangkaTulang } from '../../../komponen/Rangka.tsx'

interface Butiran {
  pengguna: ItemPengguna
  langganan: { pelan: string; cara: string; status: string; tamatPada: string | null } | null
  blokBaki: number
  kantung: { id: number; unit: 'set' | 'blok'; sumber: string; diberi: number; baki: number; luputPada: string | null; nota: string | null; diciptaPada: string }[]
  dokumen: { id: string; tajuk: string; jenis: Jenis; tahun: number; status: string; diciptaPada: string }[]
  pembayaran: { id: number; produk: Produk; amaunSen: number; status: string; resit: string | null; kodPromo: string | null; dibayarPada: string | null; diciptaPada: string }[]
}

const SUMBER: Record<string, string> = { percuma: 'Percuma', elaun: 'Elaun pelan', pek: 'Pek dibeli', rujukan: 'Rujukan', pulang: 'Dipulangkan', admin: 'Diberi admin' }
const STATUS_DOKUMEN: Record<string, string> = { queued: 'menunggu', running: 'sedang dijana', done: 'siap', failed: 'gagal' }

function Isi() {
  const id = useSearchParams().get('id')
  const [beri, setBeri] = useState(false)
  const tutup = useCallback(() => setBeri(false), [])
  const q = useQuery({
    queryKey: ['admin', 'pengguna', 'butiran', id],
    queryFn: () => api<Butiran>(`/v1/admin/pengguna/${encodeURIComponent(id!)}`),
    enabled: !!id,
  })
  const kembali = <Link className="btn btn-garis" href="/admin/?tab=pengguna" style={{ marginBottom: 20 }}><Ikon n="kiri" /> Semua pengguna</Link>
  if (!id) return <div className="isi">{kembali}<p>Tiada pengguna dipilih.</p></div>
  if (q.error) return <div className="isi">{kembali}<RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} /></div>
  if (!q.data) return <div className="isi">{kembali}<div className="tulang" style={{ height: 420 }} aria-busy="true" aria-label="Memuatkan" /></div>
  const { pengguna: p, langganan: l, kantung, dokumen, pembayaran } = q.data

  return (
    <div className="isi" style={{ display: 'grid', gap: 24 }}>
      <div>{kembali}</div>

      <section className="kad" aria-labelledby="profil">
        <div className="seksyen-kepala">
          <div>
            <h2 id="profil">{p.nama}</h2>
            <p className="redup">{p.emel} · ID {p.id} · <span className="lencana-status" style={p.peranan === 'admin' ? { background: 'var(--tint)', color: 'var(--biru)' } : undefined}>{p.peranan}</span></p>
          </div>
          <button className="btn btn-utama btn-kecil" onClick={() => setBeri(true)}><Ikon n="tambah" /> Beri set</button>
        </div>
        <div className="grid grid-4" style={{ gap: 16 }}>
          <div><div className="kecil redup">Pelan</div><strong>{namaPelan(l?.pelan ?? null)}</strong>{l && <div className="kecil redup">{l.cara === 'auto' ? 'Auto-baharu' : 'Prabayar'} · {l.status}{l.tamatPada && ` · hingga ${tarikhBM(l.tamatPada)}`}</div>}</div>
          <div><div className="kecil redup">Baki</div><strong>{p.bakiSet} set</strong><div className="kecil redup">{q.data.blokBaki} jana semula blok</div></div>
          <div><div className="kecil redup">Sekolah</div><strong>{p.sekolah ?? '–'}</strong>{p.tahun.length > 0 && <div className="kecil redup">Tahun {p.tahun.join(', ')}</div>}{!p.profilLengkap && <div className="kecil redup">Profil belum lengkap</div>}</div>
          <div><div className="kecil redup">Aktiviti</div><strong>{p.dokumen} bahan</strong><div className="kecil redup">Sertai {tarikhBM(p.diciptaPada)}{p.logMasukTerakhir && ` · log masuk ${tarikhBM(p.logMasukTerakhir)}`}</div></div>
        </div>
      </section>

      <section className="kad" aria-labelledby="kantung">
        <h2 id="kantung">Set dan kredit</h2>
        <p className="redup" style={{ margin: '8px 0 16px' }}>Kantung yang belum luput. Set digunakan daripada kantung yang paling awal luput.</p>
        {kantung.length === 0 ? <p className="redup">Tiada.</p> : (
          <div className="skrol-x">
            <table className="jadual-admin">
              <thead><tr><th>Sumber</th><th>Jenis</th><th>Baki</th><th>Luput</th><th>Diberi</th><th>Nota</th></tr></thead>
              <tbody>
                {kantung.map((k) => (
                  <tr key={k.id}>
                    <td>{SUMBER[k.sumber] ?? k.sumber}</td>
                    <td>{k.unit === 'set' ? 'Set' : 'Jana semula blok'}</td>
                    <td><strong>{k.baki}</strong> <span className="redup">/ {k.diberi}</span></td>
                    <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{k.luputPada ? tarikhBM(k.luputPada) : 'Kekal'}</td>
                    <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{tarikhBM(k.diciptaPada)}</td>
                    <td className="kecil">{k.nota ?? <span className="redup">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="kad" aria-labelledby="bahan">
        <h2 id="bahan">Bahan{p.dokumen > dokumen.length && <span className="redup" style={{ fontSize: 16, marginLeft: 10 }}>{dokumen.length} terkini daripada {p.dokumen}</span>}</h2>
        {dokumen.length === 0 ? <p className="redup" style={{ marginTop: 12 }}>Belum menjana bahan.</p> : (
          <div className="skrol-x" style={{ marginTop: 16 }}>
            <table className="jadual-admin">
              <thead><tr><th>Tajuk</th><th>Jenis</th><th>Tahun</th><th>Status</th><th>Tarikh</th></tr></thead>
              <tbody>
                {dokumen.map((d) => (
                  <tr key={d.id}>
                    <td><Link href={`/admin/dokumen/?id=${d.id}`}><strong>{d.tajuk}</strong></Link></td>
                    <td className="kecil">{LABEL_JENIS[d.jenis]}</td>
                    <td>{d.tahun}</td>
                    <td><span className={`lencana-status${d.status === 'failed' ? ' gagal' : ''}`}>{STATUS_DOKUMEN[d.status] ?? d.status}</span></td>
                    <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{tarikhBM(d.diciptaPada)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="kad" aria-labelledby="bayaran">
        <h2 id="bayaran">Pembayaran</h2>
        {pembayaran.length === 0 ? <p className="redup" style={{ marginTop: 12 }}>Tiada pembayaran.</p> : (
          <div className="skrol-x" style={{ marginTop: 16 }}>
            <table className="jadual-admin">
              <thead><tr><th>#</th><th>Tarikh</th><th>Produk</th><th>Jumlah</th><th>Status</th></tr></thead>
              <tbody>
                {pembayaran.map((b) => (
                  <tr key={b.id}>
                    <td>{b.id}</td>
                    <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{tarikhBM(b.dibayarPada ?? b.diciptaPada)}</td>
                    <td>{labelProduk(b.produk)}{b.kodPromo && <div className="kecil redup">Promo {b.kodPromo}</div>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{rm(b.amaunSen)}</td>
                    <td><span className={`lencana-status${b.status === 'gagal' ? ' gagal' : ''}`}>{b.status}</span>{b.resit && <div className="kecil redup">{b.resit}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {beri && <BeriSet p={p} tutup={tutup} />}
    </div>
  )
}

export default function ButiranPengguna() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="admin" admin hero={<h1 style={{ marginTop: 36 }}>Pengguna</h1>}><Isi /></Rangka>
    </Suspense>
  )
}
