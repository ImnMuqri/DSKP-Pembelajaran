'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { PELAN, type IdPelan } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { tarikhBM } from '../lib/bayar.ts'
import { Dialog } from './Dialog.tsx'
import { Ikon } from './Ikon.tsx'
import { RalatAiman, Tip } from './Maskot.tsx'
import { useSesi } from './Rangka.tsx'

const SAIZ = 50

export interface ItemPengguna {
  id: number
  nama: string
  emel: string
  sekolah: string | null
  tahun: number[]
  peranan: 'guru' | 'admin'
  profilLengkap: boolean
  pelan: string | null
  bakiSet: number
  dokumen: number
  dokumenTerakhir: string | null
  logMasukTerakhir: string | null
  diciptaPada: string
}

export const namaPelan = (p: string | null) => (p ? (PELAN[p as IdPelan]?.nama ?? p) : 'Percuma')

function TukarPeranan({ p, tutup }: { p: ItemPengguna; tutup: () => void }) {
  const qc = useQueryClient()
  const baharu = p.peranan === 'admin' ? 'guru' : 'admin'
  const tukar = useMutation({
    mutationFn: () => api(`/v1/admin/pengguna/${p.id}/peranan`, { badan: { peranan: baharu } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'pengguna'] })
      tutup()
    },
  })
  return (
    <Dialog tajuk={baharu === 'admin' ? 'Jadikan admin?' : 'Buang peranan admin?'} tutup={tutup}>
      <p>
        {baharu === 'admin'
          ? <><strong>{p.nama}</strong> ({p.emel}) akan dapat membuka halaman Admin: semua pengguna, pembayaran, pemulangan dan kod promo.</>
          : <><strong>{p.nama}</strong> ({p.emel}) tidak lagi dapat membuka halaman Admin. Akaun dan bahan mereka kekal.</>}
      </p>
      {tukar.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(tukar.error)}</Tip></div>}
      <div className="dialog-tindakan">
        <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
        <button type="button" className={`btn ${baharu === 'admin' ? 'btn-utama' : 'btn-bahaya'}`} disabled={tukar.isPending} onClick={() => tukar.mutate()}>
          {baharu === 'admin' ? 'Jadikan admin' : 'Buang admin'}
        </button>
      </div>
    </Dialog>
  )
}

/** Beri set kekal (tidak luput) kepada seorang pengguna, dengan nota untuk rekod. */
export function BeriSet({ p, tutup }: { p: { id: number; nama: string; emel: string }; tutup: () => void }) {
  const qc = useQueryClient()
  const [jumlah, setJumlah] = useState('')
  const [nota, setNota] = useState('')
  const beri = useMutation({
    mutationFn: () => api<{ kantungId: number }>('/v1/admin/kantung', { badan: { penggunaId: p.id, jumlah: Number(jumlah), nota: nota.trim() } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'pengguna'] }),
  })
  const n = Number(jumlah)
  const sah = Number.isInteger(n) && n >= 1 && n <= 1000 && nota.trim() !== ''
  return (
    <Dialog tajuk="Beri set" tutup={tutup}>
      {beri.isSuccess ? (
        <div role="status" style={{ display: 'grid', gap: 10 }}>
          <p className="notis"><Ikon n="tik" saiz={18} />{n} set diberi kepada {p.nama}.</p>
          <div className="dialog-tindakan"><button className="btn btn-utama btn-kecil" onClick={tutup}>Tutup</button></div>
        </div>
      ) : (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); beri.mutate() }} style={{ display: 'grid', gap: 12 }}>
          <p className="redup">Set kekal (tidak luput) untuk <strong>{p.nama}</strong> ({p.emel}).</p>
          <div className="medan"><label htmlFor="beri-jumlah">Bilangan set (1 hingga 1000)</label><input id="beri-jumlah" className="input" inputMode="numeric" required value={jumlah} onChange={(e) => setJumlah(e.target.value)} /></div>
          <div className="medan"><label htmlFor="beri-nota">Nota (sebab, untuk rekod)</label><input id="beri-nota" className="input" required maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} /></div>
          {beri.error && <Tip ralat>{mesejRalat(beri.error)}</Tip>}
          <div className="dialog-tindakan">
            <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
            <button type="submit" className="btn btn-utama" disabled={!sah || beri.isPending}>Beri set</button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

const btnBaris = { boxShadow: 'none', fontSize: 14, padding: '6px 14px', whiteSpace: 'nowrap' } as const

export function SenaraiPengguna() {
  const saya = useSesi()
  const [halaman, setHalaman] = useState(1)
  const [teks, setTeks] = useState('')
  const [cari, setCari] = useState('')
  const [pilih, setPilih] = useState<ItemPengguna | null>(null)
  const [beri, setBeri] = useState<ItemPengguna | null>(null)
  const tutup = useCallback(() => setPilih(null), [])
  const tutupBeri = useCallback(() => setBeri(null), [])
  useEffect(() => {
    const h = setTimeout(() => {
      setCari(teks.trim())
      setHalaman(1)
    }, 300)
    return () => clearTimeout(h)
  }, [teks])
  const q = useQuery({
    queryKey: ['admin', 'pengguna', halaman, cari],
    queryFn: () => api<{ item: ItemPengguna[]; jumlah: number }>(`/v1/admin/pengguna?${new URLSearchParams({ halaman: String(halaman), cari })}`),
    placeholderData: (lama) => lama,
  })

  return (
    <section className="kad" aria-labelledby="pengguna">
      <div className="seksyen-kepala">
        <h2 id="pengguna">Pengguna{q.data && <span className="redup" style={{ fontSize: 18, marginLeft: 10 }}>{q.data.jumlah}</span>}</h2>
        <div className="carian" style={{ flex: '0 1 340px', width: '100%' }}>
          <Ikon n="cari" saiz={18} />
          <input className="input" type="search" placeholder="Cari nama, e-mel atau sekolah" aria-label="Cari pengguna" value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={100} />
        </div>
      </div>
      {q.error ? (
        <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
      ) : !q.data ? (
        <div className="tulang" style={{ height: 260 }} aria-busy="true" aria-label="Memuatkan" />
      ) : q.data.item.length === 0 ? (
        <p className="redup">{cari ? `Tiada pengguna sepadan dengan "${cari}".` : 'Belum ada pengguna.'}</p>
      ) : (
        <div className="skrol-x">
          <table className="jadual-admin">
            <thead>
              <tr><th>Pengguna</th><th>Sekolah</th><th>Pelan</th><th>Baki set</th><th>Bahan</th><th>Log masuk</th><th>Sertai</th><th>Peranan</th><th><span className="sr">Tindakan</span></th></tr>
            </thead>
            <tbody>
              {q.data.item.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/admin/pengguna/?id=${p.id}`}><strong>{p.nama}</strong></Link>
                    <div className="kecil">{p.emel}</div>
                    <div className="kecil redup">ID {p.id}{!p.profilLengkap && ' · profil belum lengkap'}</div>
                  </td>
                  <td className="kecil">
                    {p.sekolah ?? <span className="redup">–</span>}
                    {p.tahun.length > 0 && <div className="redup">Tahun {p.tahun.join(', ')}</div>}
                  </td>
                  <td>{p.pelan ? <span className="lencana">{namaPelan(p.pelan)}</span> : <span className="redup">Percuma</span>}</td>
                  <td>{p.bakiSet}</td>
                  <td>{p.dokumen}{p.dokumenTerakhir && <div className="kecil redup">{tarikhBM(p.dokumenTerakhir)}</div>}</td>
                  <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{p.logMasukTerakhir ? tarikhBM(p.logMasukTerakhir) : <span className="redup">–</span>}</td>
                  <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{tarikhBM(p.diciptaPada)}</td>
                  <td>
                    <span className="lencana-status" style={p.peranan === 'admin' ? { background: 'var(--tint)', color: 'var(--biru)' } : undefined}>{p.peranan}</span>
                    <div style={{ marginTop: 6 }}>
                      {p.id === saya.id ? (
                        <span className="kecil redup">Anda</span>
                      ) : (
                        <button className="btn btn-garis btn-kecil" style={btnBaris} onClick={() => setPilih(p)}>
                          {p.peranan === 'admin' ? 'Buang admin' : 'Jadikan admin'}
                        </button>
                      )}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'grid', gap: 6 }}>
                      <button className="btn btn-garis btn-kecil" style={btnBaris} onClick={() => setBeri(p)}><Ikon n="tambah" saiz={14} /> Beri set</button>
                      <Link className="btn btn-garis btn-kecil" style={btnBaris} href={`/admin/pengguna/?id=${p.id}`}>Butiran <Ikon n="kanan" saiz={14} /></Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.data && (halaman > 1 || q.data.item.length === SAIZ) && (
        <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
          <button className="btn btn-garis" disabled={halaman === 1} onClick={() => setHalaman(halaman - 1)}><Ikon n="kiri" /> Lebih baharu</button>
          <button className="btn btn-garis" disabled={q.data.item.length < SAIZ} onClick={() => setHalaman(halaman + 1)}>Lebih lama <Ikon n="kanan" /></button>
        </div>
      )}
      {pilih && <TukarPeranan p={pilih} tutup={tutup} />}
      {beri && <BeriSet p={beri} tutup={tutupBeri} />}
    </section>
  )
}
