'use client'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { LABEL_BLOK, type DokumenPenuh, type FormatFail, type Salinan } from '@bahan/kongsi'
import { RalatApi, api, mesejRalat } from '../../lib/api.ts'
import { PILIHAN_EKSPORT, RalatMesra, tungguEksport, type JawapanEksport } from '../../lib/eksport.ts'
import { usePenyimpan } from '../../lib/guna-penyimpan.ts'
import { kodKuota } from '../../lib/bayar.ts'
import { useDokumen } from '../../lib/kueri.ts'
import { tetap, type Penyimpan, type StatusSimpan } from '../../lib/simpan.ts'
import { alihBlok, bolehAlih, cariBlok, gantiBlok, padamBlok } from '../../lib/sunting.ts'
import { Ikon } from '../../komponen/Ikon.tsx'
import { RalatAiman, Tip } from '../../komponen/Maskot.tsx'
import { Menu } from '../../komponen/Menu.tsx'
import { Pratonton } from '../../komponen/Pratonton.tsx'
import { BungkusBlok, type TindakanBlok } from '../../komponen/editor/BlokEditor.tsx'
import { DialogKonflik, DialogNama, DialogPadam } from '../../komponen/editor/DialogDokumen.tsx'
import { DialogLapor, PanelTepi } from '../../komponen/editor/PanelTepi.tsx'
import { SetHabis } from '../../komponen/SetHabis.tsx'

const LABEL_STATUS: Record<StatusSimpan, string> = {
  disimpan: 'Disimpan',
  menunggu: 'Menyimpan…',
  menyimpan: 'Menyimpan…',
  luar_talian: 'Luar talian. Suntingan disimpan dalam peranti',
  konflik: 'Belum disimpan: berubah di tempat lain',
  ralat: 'Tidak dapat disimpan',
}

const mesej = (e: unknown) => (e instanceof RalatMesra ? e.message : mesejRalat(e))

/** Eksport, salinan dan jana semula menggunakan kandungan pada pelayan, jadi suntingan mesti sampai dahulu. */
async function pastikanDisimpan(p: Penyimpan) {
  await p.flush()
  if (p.status !== 'disimpan') throw new RalatMesra('Suntingan cikgu belum dapat disimpan. Semak sambungan dan cuba lagi.')
}

function mulaMuatTurun(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
}

interface Notis { teks: string; ralat?: boolean }

/** Permintaan ke pelayan daripada editor. Hasil dan ralat ditunjukkan sebagai notis di atas pratonton. */
function useTindakan(d: DokumenPenuh, p: Penyimpan) {
  const qc = useQueryClient()
  const router = useRouter()
  const [notis, setNotis] = useState<Notis | null>(null)
  const [habis, setHabis] = useState<'set_habis' | 'blok_habis' | null>(null)
  const tutupHabis = useCallback(() => setHabis(null), [])
  const laluan = `/v1/generations/${encodeURIComponent(d.id)}`
  const onError = (e: unknown) => {
    // 402: set atau jana semula percuma sudah habis, jadi tawarkan jalan keluar. Had harian (429) kekal sebagai notis.
    const k = kodKuota(e)
    if (k === 'set_habis' || k === 'blok_habis') {
      setHabis(k)
      void qc.invalidateQueries({ queryKey: ['saya'] })
    } else setNotis({ teks: mesej(e), ralat: true })
  }
  const onMutate = () => setNotis(null)

  // Blok yang diminta dijana semula bersama kandungan asalnya, untuk mengetahui sama ada ia berjaya.
  const diminta = useRef(new Map<string, string>())
  useEffect(() => {
    for (const [id, asal] of diminta.current) {
      if (d.blokMenunggu.includes(id)) continue
      diminta.current.delete(id)
      const baru = d.kandungan && cariBlok(d.kandungan, id)
      setNotis(baru && tetap(baru) !== asal
        ? { teks: 'Siap! Bahagian ini sudah dijana semula.' }
        : { teks: 'Bahagian ini tidak dapat dijana semula, jadi versi asal dikekalkan. Cuba lagi dengan nota lain.', ralat: true })
    }
  }, [d.blokMenunggu, d.kandungan])

  const jana = useMutation({
    mutationFn: async ({ id, nota }: { id: string; nota?: string }) => {
      await pastikanDisimpan(p)
      const asal = tetap(cariBlok(p.kandungan, id))
      await api(`${laluan}/blocks/${encodeURIComponent(id)}/regenerate`, { badan: nota ? { nota } : {} })
      // Batalkan tinjauan yang bermula sebelum permintaan ini, supaya ia tidak disangka sudah selesai.
      await qc.cancelQueries({ queryKey: ['dokumen', d.id] })
      diminta.current.set(id, asal)
      qc.setQueryData<DokumenPenuh>(['dokumen', d.id], (x) => x && { ...x, blokMenunggu: [...x.blokMenunggu, id] })
      void qc.invalidateQueries({ queryKey: ['dokumen', d.id] })
    },
    onMutate, onError,
  })

  const muatTurun = useMutation({
    mutationFn: async ({ format, salinan }: { format: FormatFail; salinan: Salinan }) => {
      await pastikanDisimpan(p)
      mulaMuatTurun(await tungguEksport({
        minta: () => api<JawapanEksport>(`${laluan}/export`, { badan: { format, salinan } }),
        semak: () => api<JawapanEksport>(`${laluan}/export?format=${format}&salinan=${salinan}`),
      }))
    },
    onMutate, onError,
  })

  const gandakan = useMutation({
    mutationFn: async () => {
      await pastikanDisimpan(p)
      return api<{ id: string }>(`${laluan}/duplicate`, { kaedah: 'POST' })
    },
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['senarai'] })
      router.push(`/dokumen/?id=${encodeURIComponent(id)}`)
    },
    onMutate, onError,
  })

  const padam = useMutation({
    mutationFn: () => api(laluan, { kaedah: 'DELETE' }),
    onSuccess: () => {
      p.lupakan()
      void qc.invalidateQueries({ queryKey: ['senarai'] })
      router.replace('/pustaka/')
    },
  })

  const namakan = (tajuk: string) => {
    qc.setQueryData<DokumenPenuh>(['dokumen', d.id], (x) => x && { ...x, tajuk })
    void qc.invalidateQueries({ queryKey: ['senarai'] })
  }
  return { notis, jana, muatTurun, gandakan, padam, namakan, habis, tutupHabis }
}

type DialogBuka = 'nama' | 'lapor' | 'padam' | 'padamBlok' | null

function Editor({ d }: { d: DokumenPenuh }) {
  const p = usePenyimpan(d)!
  const dok = p.kandungan
  const { notis, jana, muatTurun, gandakan, padam, namakan, habis, tutupHabis: tutupHabisKuota } = useTindakan(d, p)
  const [salinan, setSalinan] = useState<Salinan>('murid')
  const [pilihan, setPilihan] = useState<string | null>(null)
  const [sunting, setSunting] = useState(false)
  const [dialog, setDialog] = useState<DialogBuka>(null)
  const tutupDialog = useCallback(() => setDialog(null), [])

  const pilih = (id: string | null) => { setPilihan(id); setSunting(false) }
  const tukarSalinan = (s: Salinan) => {
    setSalinan(s)
    // Skrip guru tiada dalam salinan murid, jadi pilihannya dilepaskan.
    if (s === 'murid' && pilihan && cariBlok(dok, pilihan)?.jenis === 'skrip_guru') pilih(null)
  }
  const kePilihan = (id: string) => {
    if (cariBlok(dok, id)?.jenis === 'skrip_guru') setSalinan('guru')
    pilih(id)
    requestAnimationFrame(() => document.querySelector(`.kertas [data-blok="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
  }
  const t: TindakanBlok = {
    pilih,
    sunting: setSunting,
    alih: (id, arah) => p.ubah(alihBlok(p.kandungan, id, arah)),
    padam: () => setDialog('padamBlok'),
    janaSemula: (id, nota) => { pilih(null); jana.mutate({ id, nota }) },
  }
  const amaran = d.semakan?.amaran ?? []
  const blokPilihan = pilihan ? cariBlok(dok, pilihan) : undefined

  return (
    <>
      <header className="bar-atas">
        <Link href="/pustaka/" className="btn-bulat-gelap" aria-label="Kembali ke Pustaka"><Ikon n="kiri" /></Link>
        <div className="tajuk-dok">
          <h1>{d.tajuk}</h1>
          <span className="status-simpan" role="status">{LABEL_STATUS[p.status]}</span>
        </div>
        <div className="togol" role="group" aria-label="Salinan">
          {(['murid', 'guru'] as const).map((s) => (
            <button key={s} aria-pressed={salinan === s} onClick={() => tukarSalinan(s)}>{s === 'murid' ? 'Murid' : 'Guru'}</button>
          ))}
        </div>
        <Menu kelas="btn btn-utama btn-kecil" label="Muat turun" butang={<><Ikon n="muatTurun" saiz={18} /><span className="label-panjang">{muatTurun.isPending ? 'Menyediakan…' : 'Muat turun'}</span></>}>
          {(tutup) => PILIHAN_EKSPORT.map((x) => (
            <button key={x.label} disabled={muatTurun.isPending} onClick={() => { tutup(); muatTurun.mutate(x) }}><Ikon n="muatTurun" saiz={18} />{x.label}</button>
          ))}
        </Menu>
        <Menu kelas="btn-bulat-gelap" label="Lagi" butang={<Ikon n="lagi" />}>
          {(tutup) => (
            <>
              <button disabled={gandakan.isPending} onClick={() => { tutup(); gandakan.mutate() }}><Ikon n="salin" saiz={18} />Gandakan</button>
              <button onClick={() => { tutup(); setDialog('nama') }}><Ikon n="pensel" saiz={18} />Namakan semula</button>
              <button onClick={() => { tutup(); setDialog('lapor') }}><Ikon n="bendera" saiz={18} />Laporkan kesilapan</button>
              <hr />
              <button className="bahaya" onClick={() => { tutup(); setDialog('padam') }}><Ikon n="padam" saiz={18} />Padam</button>
            </>
          )}
        </Menu>
      </header>

      <main className="ruang-editor">
        <div style={{ minWidth: 0 }} onClick={(e) => { if (!(e.target as HTMLElement).closest('.blok-bungkus, button')) pilih(null) }}>
          <div className="notis-editor" role="status">
            {muatTurun.isPending && <div className="notis">Sekejap ya cikgu, saya sedang sediakan fail.</div>}
            {notis && (notis.ralat ? <Tip ralat>{notis.teks}</Tip> : <div className="notis"><Ikon n="tik" saiz={18} />{notis.teks}</div>)}
            {(p.status === 'ralat' || p.status === 'luar_talian') && (
              <Tip ralat tindakan={<button className="btn btn-garis" onClick={() => void p.flush()}>Cuba simpan</button>}>
                Suntingan belum sampai ke pelayan, tetapi selamat dalam peranti ini.
              </Tip>
            )}
            {p.status === 'konflik' && <DialogKonflik p={p} />}
            {d.model === 'contoh' && <div className="notis">Kandungan contoh untuk pembangunan, bukan hasil AI.</div>}
            {sunting && salinan === 'murid' && <div className="notis">Untuk menyunting jawapan juga, tukar ke salinan Guru.</div>}
          </div>
          <Pratonton
            dok={dok}
            meta={d}
            salinan={salinan}
            beku={sunting}
            onUbah={(b) => (sunting && b.id === pilihan ? (x) => p.ubah(gantiBlok(p.kandungan, x)) : undefined)}
            bungkus={(b, nod) => (
              <BungkusBlok
                b={b} nod={nod} t={t}
                dipilih={b.id === pilihan} sunting={sunting && b.id === pilihan}
                menunggu={d.blokMenunggu.includes(b.id) || (jana.isPending && jana.variables.id === b.id)}
                amaran={amaran.filter((a) => a.blokId === b.id).map((a) => a.mesej)}
                boleh={bolehAlih(dok, b.id)}
              />
            )}
          />
        </div>
        <PanelTepi d={d} dok={dok} onLapor={() => setDialog('lapor')} onPilih={kePilihan} />
      </main>

      {habis && <SetHabis kod={habis} tutup={tutupHabisKuota} />}
      {dialog === 'nama' && <DialogNama d={d} tutup={tutupDialog} siap={(x) => { namakan(x); setDialog(null) }} />}
      {dialog === 'lapor' && <DialogLapor id={d.id} blokId={blokPilihan?.id ?? null} tutup={tutupDialog} />}
      {dialog === 'padamBlok' && blokPilihan && (
        <DialogPadam tajuk="Padam bahagian ini?" mesej={`"${LABEL_BLOK[blokPilihan.jenis]}" yang dipilih akan dibuang daripada bahan.`} tutup={tutupDialog}
          padam={() => { p.ubah(padamBlok(p.kandungan, blokPilihan.id)); pilih(null); setDialog(null) }} />
      )}
      {dialog === 'padam' && (
        <DialogPadam tajuk="Padam bahan ini?" mesej={`"${d.tajuk}" akan dipadam daripada Pustaka dan tidak boleh dikembalikan.`}
          ralat={padam.error} sibuk={padam.isPending} tutup={tutupDialog} padam={() => padam.mutate()} />
      )}
    </>
  )
}

function TulangEditor() {
  return (
    <div aria-busy="true" aria-label="Memuatkan">
      <div className="bar-atas" style={{ minHeight: 68 }} />
      <div className="ruang-editor">
        <div className="tulang" style={{ height: 900, maxWidth: 794, width: '100%', margin: '0 auto' }} />
        <div className="tulang" style={{ height: 260 }} />
      </div>
    </div>
  )
}

function Muat() {
  const id = useSearchParams().get('id')
  const q = useDokumen(id)
  const router = useRouter()
  const d = q.data
  const belumSiap = d && (d.status !== 'done' || !d.kandungan)
  useEffect(() => {
    if (belumSiap) router.replace(`/menjana/?id=${encodeURIComponent(d.id)}`)
  }, [belumSiap, d?.id, router])

  const tamatSesi = q.error instanceof RalatApi && q.error.status === 401
  if (id && (q.isPending || belumSiap || (!d && tamatSesi))) return <TulangEditor />
  if (!d) {
    const hilang = !id || (q.error instanceof RalatApi && q.error.status === 404)
    return (
      <main className="isi" style={{ paddingTop: 40, display: 'grid', gap: 16, justifyItems: 'start' }}>
        <RalatAiman mesej={hilang ? 'Bahan ini tidak dijumpai. Mungkin ia telah dipadam.' : mesejRalat(q.error)} cubaLagi={hilang ? undefined : () => q.refetch()} />
        <Link className="btn btn-garis" href="/pustaka/">Ke Pustaka</Link>
      </main>
    )
  }
  return <Editor key={d.id} d={d} />
}

export default function HalamanDokumen() {
  return <Suspense fallback={<TulangEditor />}><Muat /></Suspense>
}
