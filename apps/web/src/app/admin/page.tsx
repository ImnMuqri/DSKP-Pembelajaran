'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { JENIS, LABEL_JENIS, type Jenis, type PerbezaanKurikulum } from '@bahan/kongsi'
import { api, mesejRalat } from '../../lib/api.ts'
import { masaLalu } from '../../lib/masa.ts'
import { Pembayaran } from '../../komponen/AdminBayar.tsx'
import { SenaraiPengguna } from '../../komponen/AdminPengguna.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { RalatAiman, Tip } from '../../komponen/Maskot.tsx'
import { Rangka, RangkaTulang } from '../../komponen/Rangka.tsx'

interface HariGuna { tarikh: string; jumlah: number; gagal: number; ikutJenis: Partial<Record<Jenis, number>>; purataSaat: number | null }
interface Penggunaan { hari: HariGuna[]; pengguna: { jumlah: number; onboarding: number } }
interface ItemMaklum {
  id: number; dokumenId: string; blokId: string | null; penilaian: 1 | -1 | null; komen: string | null
  tajuk: string; jenis: Jenis; emel: string; diciptaPada: string
}
const SAIZ_MAKLUM = 50

const Tulang = () => <div className="tulang" style={{ height: 260 }} aria-busy="true" aria-label="Memuatkan" />
const peratus = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '0%')

function Kurikulum() {
  const qc = useQueryClient()
  const [fail, setFail] = useState<{ nama: string; isi: unknown } | null>(null)
  const [ralatFail, setRalatFail] = useState<string | null>(null)
  const hantar = useMutation({
    mutationFn: ({ isi, sahkan }: { isi: unknown; sahkan: boolean }) => api<PerbezaanKurikulum>('/v1/admin/kurikulum/import', { badan: { fail: isi, sahkan } }),
    onSuccess: (_b, { sahkan }) => { if (sahkan) void qc.invalidateQueries({ queryKey: ['kurikulum'] }) },
  })
  async function pilihFail(f: File | undefined) {
    hantar.reset()
    setFail(null)
    setRalatFail(null)
    if (!f) return
    try {
      const isi: unknown = JSON.parse(await f.text())
      setFail({ nama: f.name, isi })
      hantar.mutate({ isi, sahkan: false })
    } catch {
      setRalatFail('Fail ini bukan JSON yang sah.')
    }
  }
  const b = hantar.data
  const siap = hantar.isSuccess && hantar.variables.sahkan
  return (
    <section className="kad" aria-labelledby="kurikulum">
      <h2 id="kurikulum">Kurikulum</h2>
      <p className="redup" style={{ margin: '8px 0 18px' }}>Muat naik satu fail JSON kurikulum. Perbezaan ditunjukkan dahulu, dan tiada apa berubah sehingga disahkan.</p>
      <div className="medan" style={{ maxWidth: 480 }}>
        <label htmlFor="fail">Fail kurikulum (.json)</label>
        <input id="fail" className="input" type="file" accept="application/json,.json" onChange={(e) => void pilihFail(e.target.files?.[0])} />
      </div>
      <div role="status" style={{ marginTop: 18 }}>
        {ralatFail && <Tip ralat>{ralatFail}</Tip>}
        {hantar.error && <Tip ralat>{mesejRalat(hantar.error)}</Tip>}
        {hantar.isPending && <p className="redup">{hantar.variables.sahkan ? 'Mengimport…' : 'Membandingkan…'}</p>}
        {siap && b && <div className="notis"><Ikon n="tik" saiz={18} />Kurikulum Tahun {b.tahun} ({b.versi}) telah diimport.</div>}
      </div>
      {b && !siap && fail && (
        <div style={{ marginTop: 18 }}>
          <h3>{fail.nama}: Tahun {b.tahun}, {b.versi}</h3>
          <p style={{ margin: '8px 0' }}>{b.tambah.length} SP baharu, {b.ubah.length} berubah, {b.sama} sama, {b.tiadaDalamFail.length} tiada dalam fail.</p>
          {b.tambah.length > 0 && <p className="kecil"><strong>Baharu:</strong> {b.tambah.join(', ')}</p>}
          {b.tiadaDalamFail.length > 0 && <p className="kecil"><strong>Tiada dalam fail (dikekalkan):</strong> {b.tiadaDalamFail.join(', ')}</p>}
          {b.ubah.length > 0 && (
            <div className="skrol-x" style={{ marginTop: 12 }}>
              <table className="jadual-admin">
                <thead><tr><th>SP</th><th>Sekarang</th><th>Dalam fail</th></tr></thead>
                <tbody>{b.ubah.map((u) => <tr key={u.kod}><td><strong>{u.kod}</strong></td><td>{u.lama}</td><td>{u.baharu}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <button className="btn btn-utama btn-kecil" style={{ marginTop: 18 }} disabled={hantar.isPending} onClick={() => hantar.mutate({ isi: fail.isi, sahkan: true })}>Sahkan import</button>
        </div>
      )}
    </section>
  )
}

function MaklumBalas() {
  const [halaman, setHalaman] = useState(1)
  const q = useQuery({
    queryKey: ['admin', 'maklum', halaman],
    queryFn: () => api<{ item: ItemMaklum[] }>(`/v1/admin/feedback?halaman=${halaman}`),
    placeholderData: (lama) => lama,
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <Tulang />
  const item = q.data.item
  return (
    <section className="kad" aria-labelledby="maklum">
      <h2 id="maklum">Maklum balas</h2>
      {item.length === 0 ? <p className="redup" style={{ marginTop: 12 }}>Tiada laporan{halaman > 1 ? ' lagi' : ' buat masa ini'}.</p> : (
        <div className="skrol-x" style={{ marginTop: 16 }}>
          <table className="jadual-admin">
            <thead><tr><th>Bila</th><th>Bahan</th><th>Laporan</th><th>Guru</th></tr></thead>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(halaman > 1 || item.length === SAIZ_MAKLUM) && (
        <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
          <button className="btn btn-garis" disabled={halaman === 1} onClick={() => setHalaman(halaman - 1)}><Ikon n="kiri" /> Lebih baharu</button>
          <button className="btn btn-garis" disabled={item.length < SAIZ_MAKLUM} onClick={() => setHalaman(halaman + 1)}>Lebih lama <Ikon n="kanan" /></button>
        </div>
      )}
    </section>
  )
}

function PenggunaanHarian() {
  const [hari, setHari] = useState(30)
  const q = useQuery({
    queryKey: ['admin', 'guna', hari],
    queryFn: () => api<Penggunaan>(`/v1/admin/usage?hari=${hari}`),
    placeholderData: (lama) => lama,
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <Tulang />
  const h = q.data.hari
  const jumlah = h.reduce((n, x) => n + x.jumlah, 0)
  const gagal = h.reduce((n, x) => n + x.gagal, 0)
  const maks = Math.max(1, ...h.map((x) => x.jumlah))
  return (
    <section className="kad" aria-labelledby="guna">
      <div className="seksyen-kepala">
        <h2 id="guna">Penggunaan</h2>
        <select className="cip" aria-label="Tempoh" value={hari} onChange={(e) => setHari(Number(e.target.value))}>
          {[7, 30, 90].map((n) => <option key={n} value={n}>{n} hari lepas</option>)}
        </select>
      </div>
      <p><strong>{jumlah}</strong> janaan, <strong>{peratus(gagal, jumlah)}</strong> gagal. {q.data.pengguna.jumlah} pengguna, {q.data.pengguna.onboarding} sudah lengkapkan profil.</p>
      {h.length > 0 && (
        <div className="skrol-x" style={{ marginTop: 16 }}>
          <table className="jadual-admin">
            <thead><tr><th>Tarikh</th><th>Janaan</th>{JENIS.map((j) => <th key={j}>{LABEL_JENIS[j]}</th>)}<th>Gagal</th><th>Purata masa</th></tr></thead>
            <tbody>
              {h.map((x) => (
                <tr key={x.tarikh}>
                  <td style={{ whiteSpace: 'nowrap' }}>{x.tarikh}</td>
                  <td style={{ minWidth: 140 }}>{x.jumlah}<div className="bar-mini" aria-hidden="true" style={{ width: `${(x.jumlah / maks) * 100}%` }} /></td>
                  {JENIS.map((j) => <td key={j}>{x.ikutJenis[j] ?? 0}</td>)}
                  <td>{x.gagal} ({peratus(x.gagal, x.jumlah)})</td>
                  <td>{x.purataSaat === null ? '–' : `${x.purataSaat} s`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

interface KerjaGagal { id: number; jenis: 'jana' | 'jana_blok' | 'eksport'; ralat: string | null; cubaan: number; pada: string; dokumenId: string; tajuk: string; jenisDokumen: Jenis; penggunaId: number; emel: string }
const LABEL_KERJA: Record<KerjaGagal['jenis'], string> = { jana: 'Jana', jana_blok: 'Jana semula blok', eksport: 'Eksport PDF/Word' }

/** Kerja yang gagal dengan sebab teknikal. Guru hanya melihat mesej mesra dan kuota mereka dipulangkan. */
function SenaraiGagal() {
  const [halaman, setHalaman] = useState(1)
  const q = useQuery({
    queryKey: ['admin', 'gagal', halaman],
    queryFn: () => api<{ item: KerjaGagal[] }>(`/v1/admin/gagal?halaman=${halaman}`),
    placeholderData: (lama) => lama,
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <Tulang />
  const item = q.data.item
  return (
    <section className="kad" aria-labelledby="gagal">
      <h2 id="gagal">Kerja gagal</h2>
      <p className="redup" style={{ margin: '8px 0 16px' }}>Sebab teknikal setiap kegagalan. Guru hanya melihat mesej mesra, dan set mereka dipulangkan.</p>
      {item.length === 0 ? <p className="redup">{halaman > 1 ? 'Tiada lagi.' : 'Tiada kerja gagal.'}</p> : (
        <div className="skrol-x">
          <table className="jadual-admin">
            <thead><tr><th>Masa</th><th>Kerja</th><th>Bahan</th><th>Pengguna</th><th>Sebab</th></tr></thead>
            <tbody>
              {item.map((k) => (
                <tr key={k.id}>
                  <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{masaLalu(k.pada)}</td>
                  <td className="kecil">{LABEL_KERJA[k.jenis]}<div className="redup">{k.cubaan} cubaan</div></td>
                  <td><Link href={`/admin/dokumen/?id=${k.dokumenId}`}><strong>{k.tajuk}</strong></Link><div className="kecil redup">{LABEL_JENIS[k.jenisDokumen]}</div></td>
                  <td className="kecil"><Link href={`/admin/pengguna/?id=${k.penggunaId}`}>{k.emel}</Link></td>
                  <td className="kecil" style={{ maxWidth: 420, overflowWrap: 'anywhere' }}>{k.ralat ?? <span className="redup">Tiada sebab direkod</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(halaman > 1 || item.length === 50) && (
        <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
          <button className="btn btn-garis" disabled={halaman === 1} onClick={() => setHalaman(halaman - 1)}><Ikon n="kiri" /> Lebih baharu</button>
          <button className="btn btn-garis" disabled={item.length < 50} onClick={() => setHalaman(halaman + 1)}>Lebih lama <Ikon n="kanan" /></button>
        </div>
      )}
    </section>
  )
}

const Penggunaan = () => <div style={{ display: 'grid', gap: 24 }}><PenggunaanHarian /><SenaraiGagal /></div>

const TAB = { pengguna: ['Pengguna', SenaraiPengguna], kurikulum: ['Kurikulum', Kurikulum], maklum: ['Maklum balas', MaklumBalas], guna: ['Penggunaan', Penggunaan], bayar: ['Pembayaran', Pembayaran] } as const
type Tab = keyof typeof TAB

function IsiAdmin() {
  const q = useSearchParams().get('tab') ?? ''
  const router = useRouter()
  const tab: Tab = q in TAB ? (q as Tab) : 'pengguna'
  const Isi = TAB[tab][1]
  return (
    <div className="isi">
      <div className="cip-baris" role="group" aria-label="Bahagian admin" style={{ marginBottom: 24 }}>
        {(Object.keys(TAB) as Tab[]).map((k) => (
          <button key={k} className="cip cip-gelap" aria-pressed={k === tab} onClick={() => router.replace(`/admin/?tab=${k}`, { scroll: false })}>{TAB[k][0]}</button>
        ))}
      </div>
      <Isi />
    </div>
  )
}

export default function Admin() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="admin" admin hero={<h1 style={{ marginTop: 36 }}>Admin</h1>}><IsiAdmin /></Rangka>
    </Suspense>
  )
}
