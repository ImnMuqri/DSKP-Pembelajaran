'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useCallback, useState, type FormEvent } from 'react'
import { PELAN, hargaSen, labelProduk, type IdPelan } from '@bahan/kongsi'
import { api, mesejRalat } from '../lib/api.ts'
import { rm, tarikhBM, type ItemBayarAdmin } from '../lib/bayar.ts'
import { Dialog } from './Dialog.tsx'
import { Ikon } from './Ikon.tsx'
import { RalatAiman, Tip } from './Maskot.tsx'

const SAIZ = 50
interface HasilPulang { id: number; status: 'dipulangkan'; kantungDisifar: number; setDisifar: number }

function Pulang({ b, tutup }: { b: ItemBayarAdmin; tutup: () => void }) {
  const qc = useQueryClient()
  const [nota, setNota] = useState('')
  const hantar = useMutation({
    mutationFn: () => api<HasilPulang>(`/v1/admin/pembayaran/${b.id}/pulang`, { badan: { nota: nota.trim() } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'bayar'] }),
  })
  const h = hantar.data
  return (
    <Dialog tajuk={`Catat pemulangan #${b.id}`} tutup={tutup}>
      {h ? (
        <div role="status" style={{ display: 'grid', gap: 10 }}>
          <p className="notis"><Ikon n="tik" saiz={18} />Pemulangan dicatat.</p>
          <p>{h.kantungDisifar} kantung disifarkan ({h.setDisifar} set ditarik balik). Masa yang dibayar oleh bayaran ini dibuang, auto-baharu dibatalkan dan status pengasas dibuang. Tempoh lain yang dibayar berasingan kekal. Set yang sudah digunakan tidak ditarik balik.</p>
          <div className="dialog-tindakan"><button className="btn btn-utama btn-kecil" onClick={tutup}>Tutup</button></div>
        </div>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); hantar.mutate() }}>
          <p className="redup" style={{ marginBottom: 12 }}>
            Catat pemulangan yang sudah dibuat di papan pemuka CHIP ({labelProduk(b.produk)}, {rm(b.amaunSen)}, {b.emel}). Tiada wang dipulangkan dari sini.
          </p>
          <div className="medan">
            <label htmlFor="nota-pulang">Nota</label>
            <input id="nota-pulang" className="input" required maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
          </div>
          {hantar.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(hantar.error)}</Tip></div>}
          <div className="dialog-tindakan">
            <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
            <button type="submit" className="btn btn-bahaya" disabled={hantar.isPending || !nota.trim()}>Catat pemulangan</button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

function Beri() {
  const [emel, setEmel] = useState('')
  const [jumlah, setJumlah] = useState('')
  const [nota, setNota] = useState('')
  const beri = useMutation({
    mutationFn: () => api<{ kantungId: number }>('/v1/admin/kantung', { badan: { emel: emel.trim(), jumlah: Number(jumlah), nota: nota.trim() } }),
    onSuccess: () => { setJumlah(''); setNota('') },
  })
  const sah = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emel.trim()) && Number.isInteger(Number(jumlah)) && Number(jumlah) >= 1 && Number(jumlah) <= 1000 && nota.trim()
  return (
    <section className="kad" aria-labelledby="beri">
      <h2 id="beri">Beri set</h2>
      <p className="redup" style={{ margin: '8px 0 16px' }}>Set kekal (tidak luput) untuk satu pengguna, dengan nota untuk rekod.</p>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); beri.mutate() }} style={{ display: 'grid', gap: 12, maxWidth: 480 }}>
        <div className="medan"><label htmlFor="beri-emel">Emel pengguna</label><input id="beri-emel" className="input" type="email" autoComplete="off" required maxLength={254} placeholder="cikgu@contoh.com" value={emel} onChange={(e) => setEmel(e.target.value)} /></div>
        <div className="medan"><label htmlFor="beri-jumlah">Jumlah set (1 hingga 1000)</label><input id="beri-jumlah" className="input" inputMode="numeric" required value={jumlah} onChange={(e) => setJumlah(e.target.value)} /></div>
        <div className="medan"><label htmlFor="beri-nota">Nota</label><input id="beri-nota" className="input" required maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} /></div>
        <div role="status">
          {beri.error && <Tip ralat>{mesejRalat(beri.error)}</Tip>}
          {beri.isSuccess && <p className="notis"><Ikon n="tik" saiz={18} />Set diberi (kantung #{beri.data.kantungId}).</p>}
        </div>
        <div><button className="btn btn-utama btn-kecil" type="submit" disabled={!sah || beri.isPending}>Beri set</button></div>
      </form>
    </section>
  )
}

interface ItemPromo { id: number; kod: string; pelan: IdPelan; hargaSen: number; tamatPada: string | null; hadGuna: number | null; kiraanGuna: number; aktif: boolean }

function SenaraiPromo() {
  const q = useQuery({ queryKey: ['admin', 'promo'], queryFn: () => api<{ item: ItemPromo[] }>('/v1/admin/kod-promo') })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <div className="tulang" style={{ height: 120 }} aria-busy="true" aria-label="Memuatkan" />
  if (q.data.item.length === 0) return <p className="redup" style={{ marginBottom: 20 }}>Belum ada kod promo.</p>
  return (
    <div className="skrol-x" style={{ marginBottom: 28 }}>
      <table className="jadual-admin">
        <thead><tr><th>Kod</th><th>Pelan</th><th>Bulan pertama</th><th>Digunakan</th><th>Tamat</th><th>Status</th></tr></thead>
        <tbody>
          {q.data.item.map((k) => (
            <tr key={k.id}>
              <td><strong>{k.kod}</strong></td>
              <td className="kecil">{PELAN[k.pelan]?.nama ?? k.pelan}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{rm(k.hargaSen)}</td>
              <td>{k.kiraanGuna}{k.hadGuna !== null && <span className="redup"> / {k.hadGuna}</span>}</td>
              <td className="kecil" style={{ whiteSpace: 'nowrap' }}>{k.tamatPada ? tarikhBM(k.tamatPada) : '–'}</td>
              <td><span className={`lencana-status${k.aktif ? '' : ' gagal'}`} style={k.aktif ? { background: 'var(--tint)', color: 'var(--biru)' } : undefined}>{k.aktif ? 'aktif' : k.hadGuna !== null && k.kiraanGuna >= k.hadGuna ? 'habis' : 'tamat'}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function KodPromo() {
  const qc = useQueryClient()
  const [kod, setKod] = useState('')
  const [pelan, setPelan] = useState<IdPelan>('cikgu_plus')
  const [harga, setHarga] = useState('')
  const [tamat, setTamat] = useState('')
  const [had, setHad] = useState('')
  const sen = Math.round(Number(harga) * 100)
  const cipta = useMutation({
    mutationFn: () => api<{ id: number; kod: string }>('/v1/admin/kod-promo', {
      badan: {
        kod: kod.trim(), pelan, hargaSen: sen,
        // Hari terakhir hingga tengah malam waktu Malaysia.
        tamatPada: new Date(`${tamat}T23:59:59+08:00`).toISOString(),
        hadGuna: Number(had),
      },
    }),
    onSuccess: () => { setKod(''); setHarga(''); setTamat(''); setHad(''); void qc.invalidateQueries({ queryKey: ['admin', 'promo'] }) },
  })
  const sah = /^[A-Za-z0-9_-]+$/.test(kod.trim()) && Number.isInteger(sen) && sen > 0 && sen <= hargaSen({ jenis: 'pelan', pelan, cara: 'auto' })
    && tamat !== '' && Number.isInteger(Number(had)) && Number(had) > 0
  return (
    <section className="kad" aria-labelledby="promo">
      <h2 id="promo">Kod promo</h2>
      <p className="redup" style={{ margin: '8px 0 16px' }}>Harga bulan pertama bagi pelan bulanan sahaja. Satu pelan bagi satu kod, dan satu guna bagi satu akaun.</p>
      <SenaraiPromo />
      <h3 style={{ marginBottom: 12 }}>Cipta kod baharu</h3>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); cipta.mutate() }} style={{ display: 'grid', gap: 12, maxWidth: 480 }}>
        <div className="medan"><label htmlFor="p-kod">Kod</label><input id="p-kod" className="input" required maxLength={40} value={kod} onChange={(e) => setKod(e.target.value)} /></div>
        <div className="medan">
          <label htmlFor="p-pelan">Pelan</label>
          <select id="p-pelan" className="input" value={pelan} onChange={(e) => setPelan(e.target.value as IdPelan)}>
            {(Object.keys(PELAN) as IdPelan[]).filter((id) => PELAN[id].tersedia).map((id) => <option key={id} value={id}>{PELAN[id].nama}</option>)}
          </select>
        </div>
        <div className="medan"><label htmlFor="p-harga">Harga bulan pertama (RM, hingga {rm(hargaSen({ jenis: 'pelan', pelan, cara: 'auto' }))})</label><input id="p-harga" className="input" inputMode="decimal" required placeholder="1.00" value={harga} onChange={(e) => setHarga(e.target.value)} /></div>
        <div className="medan"><label htmlFor="p-tamat">Tarikh tamat</label><input id="p-tamat" className="input" type="date" required value={tamat} onChange={(e) => setTamat(e.target.value)} /></div>
        <div className="medan"><label htmlFor="p-had">Had guna</label><input id="p-had" className="input" inputMode="numeric" required value={had} onChange={(e) => setHad(e.target.value)} /></div>
        <div role="status">
          {cipta.error && <Tip ralat>{mesejRalat(cipta.error)}</Tip>}
          {cipta.isSuccess && <p className="notis"><Ikon n="tik" saiz={18} />Kod {cipta.data.kod} dicipta.</p>}
        </div>
        <div><button className="btn btn-utama btn-kecil" type="submit" disabled={!sah || cipta.isPending}>Cipta kod</button></div>
      </form>
    </section>
  )
}

/** Panggilan balik CHIP tidak tiba: API menyemak semula belian dengan CHIP dan menunaikannya jika sudah dibayar. */
function SemakChip({ id }: { id: number }) {
  const qc = useQueryClient()
  const semak = useMutation({
    mutationFn: () => api<{ id: number; status: string }>(`/v1/admin/pembayaran/${id}/semak`, { badan: {} }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'bayar'] }),
  })
  return (
    <div>
      <button className="btn btn-garis btn-kecil" style={{ boxShadow: 'none', fontSize: 14, padding: '6px 14px' }} disabled={semak.isPending} onClick={() => semak.mutate()}>
        {semak.isPending ? 'Menyemak…' : 'Semak CHIP'}
      </button>
      <div role="status" className="kecil redup">
        {semak.data?.status === 'menunggu' && 'Belum dibayar di CHIP.'}
        {semak.error && mesejRalat(semak.error)}
      </div>
    </div>
  )
}

function Senarai() {
  const [halaman, setHalaman] = useState(1)
  const [pulang, setPulang] = useState<ItemBayarAdmin | null>(null)
  const tutup = useCallback(() => setPulang(null), [])
  const q = useQuery({
    queryKey: ['admin', 'bayar', halaman],
    queryFn: () => api<{ item: ItemBayarAdmin[] }>(`/v1/admin/pembayaran?halaman=${halaman}`),
    placeholderData: (lama) => lama,
  })
  if (q.error) return <RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} />
  if (!q.data) return <div className="tulang" style={{ height: 260 }} aria-busy="true" aria-label="Memuatkan" />
  const item = q.data.item
  return (
    <section className="kad" aria-labelledby="senarai-bayar">
      <h2 id="senarai-bayar">Pembayaran</h2>
      {item.length === 0 ? <p className="redup" style={{ marginTop: 12 }}>Tiada pembayaran{halaman > 1 ? ' lagi' : ' buat masa ini'}.</p> : (
        <div className="skrol-x" style={{ marginTop: 16 }}>
          <table className="jadual-admin">
            <thead><tr><th>#</th><th>Tarikh</th><th>Pengguna</th><th>Produk</th><th>Jumlah</th><th>Status</th><th><span className="sr">Tindakan</span></th></tr></thead>
            <tbody>
              {item.map((b) => (
                <tr key={b.id}>
                  <td>{b.id}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{tarikhBM(b.dibayarPada ?? b.diciptaPada)}</td>
                  <td className="kecil"><Link href={`/admin/pengguna/?id=${b.penggunaId}`}>{b.emel}</Link><div className="redup">ID {b.penggunaId}</div></td>
                  <td>{labelProduk(b.produk)}{b.kodPromo && <div className="kecil redup">Promo {b.kodPromo}</div>}{b.nota && <div className="kecil redup">{b.nota}</div>}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{rm(b.amaunSen)}</td>
                  <td><span className={`lencana-status${b.status === 'gagal' ? ' gagal' : ''}`}>{b.status}</span>{b.resit && <div className="kecil redup">{b.resit}</div>}</td>
                  <td>{b.status === 'menunggu' && <SemakChip id={b.id} />}{b.status === 'dibayar' && <button className="btn btn-bahaya btn-kecil" style={{ boxShadow: 'none', fontSize: 14, padding: '6px 14px' }} onClick={() => setPulang(b)}>Catat pemulangan</button>}</td>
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
      {pulang && <Pulang b={pulang} tutup={tutup} />}
    </section>
  )
}

export function Pembayaran() {
  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <Senarai />
      <Beri />
      <KodPromo />
    </div>
  )
}
