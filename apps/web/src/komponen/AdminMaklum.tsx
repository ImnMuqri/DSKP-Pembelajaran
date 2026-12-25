'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { LABEL_JENIS, type Jenis } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { masaLalu } from '../lib/masa.ts'
import { Dialog } from './Dialog.tsx'
import { Ikon } from './Ikon.tsx'
import { RalatAiman, Tip } from './Maskot.tsx'

interface ItemMaklum {
  id: number; dokumenId: string; blokId: string | null; penilaian: 1 | -1 | null; komen: string | null
  tajuk: string; jenis: Jenis; emel: string; diciptaPada: string; selesaiPada: string | null; pembetulan: string | null
}
interface ItemPembetulan { id: number; teks: string; aktif: boolean; maklumBalasId: number | null; oleh: string | null; diciptaPada: string }

const SAIZ = 50
const Tulang = () => <div className="tulang" style={{ height: 220 }} />

/** Selesai: admin menyunting laporan guru menjadi satu pembetulan untuk AI, atau menutupnya tanpa mengajar AI. */
function DialogSelesai({ m, tutup }: { m: ItemMaklum; tutup: () => void }) {
  const qc = useQueryClient()
  const [teks, setTeks] = useState(m.komen ?? '')
  const simpan = useMutation({
    mutationFn: (pembetulan: string | null) => api(`/v1/admin/feedback/${m.id}/selesai`, { badan: pembetulan ? { pembetulan } : {} }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'maklum'] })
      void qc.invalidateQueries({ queryKey: ['admin', 'pembetulan'] })
      tutup()
    },
  })
  const sah = teks.trim().length >= 3 && teks.trim().length <= 300
  return (
    <Dialog tajuk="Selesaikan laporan" tutup={tutup}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); simpan.mutate(teks.trim()) }}>
        <p className="kecil redup" style={{ marginBottom: 12 }}>Laporan guru: “{m.komen ?? 'Kurang memuaskan'}”</p>
        <div className="medan">
          <label htmlFor="pembetulan">Pembetulan untuk AI</label>
          <textarea id="pembetulan" className="input" rows={3} maxLength={300} value={teks} onChange={(e) => setTeks(e.target.value)}
            placeholder={'cth. Eja “mempamerkan”, bukan “memamerkan”.'} />
          <span className="kecil redup">Tulis sebagai peraturan yang jelas. Ia akan dipatuhi dalam setiap bahan yang dijana selepas ini. Bahan sedia ada tidak berubah.</span>
        </div>
        {simpan.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(simpan.error)}</Tip></div>}
        <div className="dialog-tindakan" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-garis" disabled={simpan.isPending} onClick={() => simpan.mutate(null)}>Selesai tanpa ajar AI</button>
          <button className="btn btn-utama btn-kecil" disabled={!sah || simpan.isPending}>Simpan &amp; ajar AI</button>
        </div>
      </form>
    </Dialog>
  )
}

function SenaraiLaporan() {
  const [status, setStatus] = useState<'baru' | 'selesai'>('baru')
  const [halaman, setHalaman] = useState(1)
  const [buka, setBuka] = useState<ItemMaklum | null>(null)
  const q = useQuery({
    queryKey: ['admin', 'maklum', status, halaman],
    queryFn: () => api<{ item: ItemMaklum[] }>(`/v1/admin/feedback?status=${status}&halaman=${halaman}`),
    placeholderData: (lama) => lama,
  })
  const tukar = (s: 'baru' | 'selesai') => { setStatus(s); setHalaman(1) }
  const item = q.data?.item ?? []
  return (
    <section className="kad" aria-labelledby="maklum">
      <div className="seksyen-kepala" style={{ marginBottom: 0 }}>
        <h2 id="maklum">Maklum balas</h2>
        <div className="cip-baris" role="group" aria-label="Status laporan">
          <button className="cip cip-gelap" aria-pressed={status === 'baru'} onClick={() => tukar('baru')}>Baru</button>
          <button className="cip cip-gelap" aria-pressed={status === 'selesai'} onClick={() => tukar('selesai')}>Selesai</button>
        </div>
      </div>
      {q.error ? <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} /> : !q.data ? <Tulang /> : item.length === 0 ? (
        <p className="redup" style={{ marginTop: 12 }}>{status === 'baru' ? 'Tiada laporan baru. Semua sudah diselesaikan.' : 'Belum ada laporan yang diselesaikan.'}</p>
      ) : (
        <div className="skrol-x" style={{ marginTop: 16 }}>
          <table className="jadual-admin">
            <thead><tr><th>Bila</th><th>Bahan</th><th>Laporan</th><th>Guru</th><th>{status === 'baru' ? '' : 'Pembetulan AI'}</th></tr></thead>
            <tbody>
              {item.map((m) => (
                <tr key={m.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{masaLalu(m.diciptaPada)}</td>
                  <td>
                    <Link href={`/admin/dokumen/?${new URLSearchParams({ id: m.dokumenId, ...(m.blokId ? { blok: m.blokId } : {}) })}`}><strong>{m.tajuk}</strong></Link>
                    <div className="kecil redup">{LABEL_JENIS[m.jenis]}{m.blokId ? ' · soalan tertentu' : ''}</div>
                  </td>
                  <td>{m.penilaian === -1 && <span className="lencana-status gagal">Kurang memuaskan</span>} {m.komen}</td>
                  <td className="kecil">{m.emel}</td>
                  <td>
                    {status === 'baru'
                      ? <button className="btn btn-utama btn-kecil" style={{ boxShadow: 'none', fontSize: 14, padding: '6px 14px' }} onClick={() => setBuka(m)}><Ikon n="tik" saiz={16} />Selesai</button>
                      : <span className="kecil">{m.pembetulan ?? <span className="redup">Tidak diajar</span>}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(halaman > 1 || item.length === SAIZ) && (
        <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
          <button className="btn btn-garis" disabled={halaman === 1} onClick={() => setHalaman(halaman - 1)}><Ikon n="kiri" /> Lebih baharu</button>
          <button className="btn btn-garis" disabled={item.length < SAIZ} onClick={() => setHalaman(halaman + 1)}>Lebih lama <Ikon n="kanan" /></button>
        </div>
      )}
      {buka && <DialogSelesai m={buka} tutup={() => setBuka(null)} />}
    </section>
  )
}

/** Pembetulan yang dihantar kepada AI dalam setiap jana. Boleh dimatikan jika ternyata salah, atau ditambah terus. */
function SenaraiPembetulan() {
  const qc = useQueryClient()
  const [teks, setTeks] = useState('')
  const q = useQuery({ queryKey: ['admin', 'pembetulan'], queryFn: () => api<{ item: ItemPembetulan[]; had: number }>('/v1/admin/pembetulan') })
  const segar = () => qc.invalidateQueries({ queryKey: ['admin', 'pembetulan'] })
  const togol = useMutation({
    mutationFn: (b: ItemPembetulan) => api(`/v1/admin/pembetulan/${b.id}`, { badan: { aktif: !b.aktif } }),
    onSuccess: segar,
  })
  const tambah = useMutation({
    mutationFn: () => api('/v1/admin/pembetulan', { badan: { teks: teks.trim() } }),
    onSuccess: () => { setTeks(''); void segar() },
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <Tulang />
  const aktif = q.data.item.filter((b) => b.aktif).length
  return (
    <section className="kad" aria-labelledby="pembetulan-ai">
      <h2 id="pembetulan-ai">Pembetulan AI</h2>
      <p className="redup" style={{ margin: '8px 0 16px' }}>
        Peraturan aktif dihantar kepada AI dalam setiap jana dan jana semula. {aktif} aktif
        {aktif > q.data.had ? `; hanya ${q.data.had} yang terbaharu digunakan` : ''}.
      </p>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); tambah.mutate() }} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <label htmlFor="pembetulan-baru" className="sr-only">Pembetulan baharu</label>
        <input id="pembetulan-baru" className="input" style={{ flex: '1 1 280px' }} maxLength={300} value={teks} onChange={(e) => setTeks(e.target.value)} placeholder={'Tambah terus, cth. Guna “di sini”, bukan “disini”.'} />
        <button className="btn btn-utama btn-kecil" disabled={teks.trim().length < 3 || tambah.isPending}>Tambah</button>
      </form>
      {(tambah.error || togol.error) && <div style={{ marginBottom: 12 }}><Tip ralat>{mesejRalat(tambah.error ?? togol.error)}</Tip></div>}
      {q.data.item.length === 0 ? <p className="redup">Belum ada pembetulan. Klik “Selesai” pada laporan guru untuk menambah yang pertama.</p> : (
        <div className="skrol-x">
          <table className="jadual-admin">
            <thead><tr><th>Peraturan</th><th>Ditambah</th><th>Status</th></tr></thead>
            <tbody>
              {q.data.item.map((b) => (
                <tr key={b.id} style={b.aktif ? undefined : { opacity: 0.55 }}>
                  <td>{b.teks}<div className="kecil redup">{b.maklumBalasId ? 'Daripada laporan guru' : 'Ditambah terus'}</div></td>
                  <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{masaLalu(b.diciptaPada)}{b.oleh && <div className="redup">{b.oleh}</div>}</td>
                  <td>
                    <button className="btn btn-garis btn-kecil" style={{ boxShadow: 'none', fontSize: 14, padding: '6px 14px' }} disabled={togol.isPending} onClick={() => togol.mutate(b)}>
                      {b.aktif ? 'Matikan' : 'Hidupkan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function MaklumBalas() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <SenaraiLaporan />
      <SenaraiPembetulan />
    </div>
  )
}
