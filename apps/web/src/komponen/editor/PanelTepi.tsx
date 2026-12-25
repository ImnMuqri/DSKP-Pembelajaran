'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { BLOK_DISEMAK, KEMAHIRAN, semuaBlok, type Dokumen, type DokumenPenuh } from '@bahan/kongsi'
import { api, mesejRalat } from '../../lib/api.ts'
import { Dialog } from '../Dialog.tsx'
import { Ikon } from '../Ikon.tsx'
import { Maskot, Tip } from '../Maskot.tsx'

interface BadanMaklumBalas { penilaian?: 1 | -1; blokId?: string; komen?: string }
const useMaklumBalas = (id: string) =>
  useMutation({ mutationFn: (badan: BadanMaklumBalas) => api(`/v1/generations/${encodeURIComponent(id)}/feedback`, { badan }) })

type Penilaian = 1 | -1 | null
/** Penilaian keseluruhan yang tersimpan, dan cara menukarnya. Pilihan kekal selepas muat semula. */
function usePenilaian(id: string) {
  const qc = useQueryClient()
  const kunci = ['penilaian', id]
  const semasa = useQuery({
    queryKey: kunci,
    queryFn: () => api<{ penilaian: Penilaian }>(`/v1/generations/${encodeURIComponent(id)}/feedback`).then((r) => r.penilaian),
  })
  const tukar = useMutation({
    mutationFn: (penilaian: 1 | -1) => api(`/v1/generations/${encodeURIComponent(id)}/feedback`, { badan: { penilaian } }),
    onSuccess: (_, penilaian) => qc.setQueryData(kunci, penilaian),
  })
  return { semasa, tukar }
}

export function DialogLapor({ id, blokId, tutup }: { id: string; blokId: string | null; tutup: () => void }) {
  const [komen, setKomen] = useState('')
  const hantar = useMaklumBalas(id)
  return (
    <Dialog tajuk="Laporkan kesilapan" tutup={tutup}>
      {hantar.isSuccess ? (
        <>
          <p role="status">Terima kasih, cikgu. Laporan ini membantu saya menjana bahan yang lebih tepat.</p>
          <div className="dialog-tindakan"><button className="btn btn-garis" onClick={tutup}>Tutup</button></div>
        </>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); hantar.mutate({ komen: komen.trim(), ...(blokId ? { blokId } : {}) }) }}>
          <div className="medan">
            <label htmlFor="komen">Apa yang tidak betul?</label>
            <textarea id="komen" className="input" maxLength={1000} required value={komen} onChange={(e) => setKomen(e.target.value)} placeholder="cth. Jawapan soalan 3 sepatutnya “berlari”." />
            <span className="kecil redup">{blokId ? 'Laporan ini tentang soalan yang sedang dipilih.' : 'Pilih satu soalan dahulu jika laporan ini tentang soalan tertentu.'}</span>
          </div>
          {hantar.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(hantar.error)}</Tip></div>}
          <div className="dialog-tindakan">
            <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
            <button className="btn btn-utama btn-kecil" disabled={!komen.trim() || hantar.isPending}>Hantar</button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

export function KadButiran({ d }: { d: DokumenPenuh }) {
  return (
    <section className="kad" aria-labelledby="butiran">
      <h2 id="butiran" style={{ fontSize: 22 }}>Butiran</h2>
      <div className="cip-baris" style={{ gap: 8, margin: '12px 0 18px' }}>
        <span className="tag" style={{ background: '#FFF0BF' }}>Tahun {d.tahun}</span>
        {d.tema.map((t) => <span key={t} className="tag" style={{ background: '#CDEFE2' }}>{t}</span>)}
        <span className="tag" style={{ background: '#FDDCCB' }}>{KEMAHIRAN[d.permintaan.kemahiran]}</span>
      </div>
      <h3 className="redup" style={{ fontFamily: 'var(--badan)', fontSize: 13, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase' }}>SP diliputi</h3>
      <div className="sp-senarai">{d.sp.map((s) => <div key={s.kod}><span className="sp-kod">{s.kod}</span>{s.pernyataan}</div>)}</div>
    </section>
  )
}

export function PanelTepi({ d, dok, onLapor, onPilih }: { d: DokumenPenuh; dok: Dokumen; onLapor: () => void; onPilih: (id: string) => void }) {
  const { semasa, tukar: nilai } = usePenilaian(d.id)
  const blok = semuaBlok(dok)
  const disemak = blok.filter((b) => BLOK_DISEMAK.includes(b.jenis))
  const sah = new Set(d.semakan?.disahkan)
  const amaran = (d.semakan?.amaran ?? []).filter((a) => blok.some((b) => b.id === a.blokId))
  const semuaSah = disemak.length > 0 && disemak.every((b) => sah.has(b.id))
  return (
    <aside className="panel-tepi" aria-label="Maklumat bahan">
      <KadButiran d={d} />
      {semuaSah && (
        <section className="kad kad-semak">
          <h2 style={{ fontSize: 19 }}>Jawapan dah disemak!</h2>
          {/* Penyemak hanya melihat jawapan yang dijana, bukan suntingan guru selepas itu. */}
          <p style={{ fontSize: 15, marginTop: 8 }}>Saya dah semak setiap jawapan yang saya jana. Cikgu cuma perlu baca sekali lalu.</p>
          <Maskot pose="ibu-jari" lebar={100} hiasan />
        </section>
      )}
      {amaran.length > 0 && (
        <section className="kad kad-amaran">
          <h2 style={{ fontSize: 19 }}>Mohon cikgu semak</h2>
          <ul className="senarai-amaran">
            {amaran.map((a, i) => (
              <li key={i}><button className="btn-pautan" onClick={() => onPilih(a.blokId)}><Ikon n="amaran" saiz={16} /><span>{a.mesej}</span></button></li>
            ))}
          </ul>
        </section>
      )}
      <section className="kad" aria-labelledby="nilai">
        <h2 id="nilai" style={{ fontSize: 20 }}>Nilai bahan ini</h2>
        <div className="nilai">
          <button aria-label="Bagus" aria-pressed={semasa.data === 1} disabled={nilai.isPending || semasa.isPending} onClick={() => nilai.mutate(1)}><Ikon n="sukaAtas" saiz={22} /></button>
          <button aria-label="Kurang memuaskan" aria-pressed={semasa.data === -1} disabled={nilai.isPending || semasa.isPending} onClick={() => nilai.mutate(-1)}><Ikon n="sukaBawah" saiz={22} /></button>
        </div>
        <p className="kecil redup" role="status">{nilai.isSuccess ? 'Terima kasih, cikgu!' : nilai.error ? mesejRalat(nilai.error) : ''}</p>
        <button className="btn-pautan" style={{ paddingLeft: 0 }} onClick={onLapor}>Laporkan kesilapan</button>
      </section>
    </aside>
  )
}
