'use client'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import type { DokumenPenuh } from '@bahan/kongsi'
import { api, mesejRalat } from '../../lib/api.ts'
import type { Penyimpan } from '../../lib/simpan.ts'
import { Dialog } from '../Dialog.tsx'
import { Tip } from '../Maskot.tsx'

export function DialogNama({ d, tutup, siap }: { d: DokumenPenuh; tutup: () => void; siap: (tajuk: string) => void }) {
  const [tajuk, setTajuk] = useState(d.tajuk)
  const simpan = useMutation({
    mutationFn: (t: string) => api(`/v1/generations/${encodeURIComponent(d.id)}`, { kaedah: 'PATCH', badan: { tajuk: t } }),
    onSuccess: (_r, t) => siap(t),
  })
  return (
    <Dialog tajuk="Namakan semula" tutup={tutup}>
      <form onSubmit={(e) => { e.preventDefault(); simpan.mutate(tajuk.trim()) }}>
        <div className="medan">
          <label htmlFor="tajuk">Tajuk bahan</label>
          <input id="tajuk" className="input" value={tajuk} maxLength={160} required onChange={(e) => setTajuk(e.target.value)} />
        </div>
        {simpan.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(simpan.error)}</Tip></div>}
        <div className="dialog-tindakan">
          <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
          <button className="btn btn-utama btn-kecil" disabled={!tajuk.trim() || simpan.isPending}>Simpan</button>
        </div>
      </form>
    </Dialog>
  )
}

/** Soalan yang sama berubah di dua tempat: guru yang memutuskan, tiada apa ditulis ganti secara senyap. */
export function DialogKonflik({ p }: { p: Penyimpan }) {
  const [buka, setBuka] = useState(true)
  const tutup = useCallback(() => setBuka(false), [])
  const pilih = useMutation({ mutationFn: (versi: 'saya' | 'terkini') => (versi === 'saya' ? p.kekalTempatan() : p.buangTempatan()) })
  if (!buka) {
    return (
      <Tip ralat tindakan={<button className="btn btn-garis" onClick={() => setBuka(true)}>Pilih versi</button>}>
        Bahan ini berubah di tempat lain. Suntingan cikgu belum disimpan.
      </Tip>
    )
  }
  return (
    <Dialog tajuk="Bahan ini berubah di tempat lain" tutup={tutup}>
      <p>Soalan yang sama telah diubah di tab atau peranti lain. Versi mana yang cikgu mahu simpan?</p>
      {pilih.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(pilih.error)}</Tip></div>}
      <div className="dialog-tindakan">
        <button className="btn btn-garis" disabled={pilih.isPending} onClick={() => pilih.mutate('terkini')}>Guna versi terkini</button>
        <button className="btn btn-utama btn-kecil" disabled={pilih.isPending} onClick={() => pilih.mutate('saya')}>Simpan suntingan saya</button>
      </div>
    </Dialog>
  )
}

export function DialogPadam({ tajuk, mesej, ralat, sibuk, tutup, padam }: {
  tajuk: string; mesej: string; ralat?: unknown; sibuk?: boolean; tutup: () => void; padam: () => void
}) {
  return (
    <Dialog tajuk={tajuk} tutup={tutup}>
      <p>{mesej}</p>
      {ralat ? <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(ralat)}</Tip></div> : null}
      <div className="dialog-tindakan">
        <button className="btn btn-garis" onClick={tutup}>Batal</button>
        <button className="btn btn-bahaya" disabled={sibuk} onClick={padam}>Padam</button>
      </div>
    </Dialog>
  )
}
