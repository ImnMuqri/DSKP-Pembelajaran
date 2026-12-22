'use client'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { LABEL_JENIS, kosKuota } from '@bahan/kongsi'
import { RalatApi, api, mesejRalat } from '../../lib/api.ts'
import { useQueryKeadaan } from '../../lib/guna-query.ts'
import { bolehJana, kodKuota, type KodKuota } from '../../lib/bayar.ts'
import { useKurikulum } from '../../lib/kueri.ts'
import {
  LANGKAH, binaPermintaan, bolehTerus, dariQuery, keQuery, langkahTerjauh, selaras, ubah as ubahWizard, wizardAwal,
  type Langkah, type Wizard,
} from '../../lib/wizard.ts'
import { Awan } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { RalatAiman, Tip } from '../../komponen/Maskot.tsx'
import { SetHabis } from '../../komponen/SetHabis.tsx'
import { Rangka, RangkaTulang, useSesi } from '../../komponen/Rangka.tsx'
import { Jalur, Ringkasan, teksLangkah } from '../../komponen/jana/Bahagian.tsx'
import { LangkahAsas, LangkahJenis, LangkahPilihan, LangkahSp } from '../../komponen/jana/Langkah.tsx'

const SETERUSNYA: Record<Langkah, string> = { jenis: 'Seterusnya: Tahun', asas: 'Seterusnya: Pilih SP', sp: 'Seterusnya: Pilihan', pilihan: '' }
const sebelum = (l: Langkah) => LANGKAH[Math.max(0, LANGKAH.indexOf(l) - 1)]!
const selepas = (l: Langkah) => LANGKAH[Math.min(LANGKAH.length - 1, LANGKAH.indexOf(l) + 1)]!

function useWizard() {
  const saya = useSesi()
  const [q, tukarQuery] = useQueryKeadaan('/jana/')
  const baharu = !q.has('langkah')
  const w = useMemo<Wizard>(() => (baharu ? wizardAwal(saya.tahun) : dariQuery(q)), [q, baharu, saya.tahun])
  const tukar = (x: Wizard, tolak = false) => tukarQuery(keQuery(x), tolak)
  const sampai = langkahTerjauh(w)
  // Langkah dalam URL mungkin melangkau pilihan yang belum dibuat.
  const langkah: Langkah = LANGKAH.indexOf(w.langkah) <= LANGKAH.indexOf(sampai) ? w.langkah : sampai
  const pergi = (l: Langkah) => {
    tukar({ ...w, langkah: l }, true)
    window.scrollTo({ top: 0 })
  }
  return { w, tukar, baharu, sampai, langkah, pergi }
}

function HeroJana() {
  const { w, langkah, pergi, sampai } = useWizard()
  return (
    <>
      <Awan gaya={{ top: 70, right: '5%', opacity: 0.14 }} lebar={150} />
      <div style={{ marginTop: 36 }}>
        <h1>Jana bahan baharu</h1>
        <p className="sub" style={{ marginTop: 6 }}>{teksLangkah(langkah)}</p>
        <Jalur w={w} langkah={langkah} pergi={pergi} sampai={sampai} />
      </div>
    </>
  )
}

function Jana() {
  const saya = useSesi()
  const { w, tukar, baharu, langkah, pergi: pergiUrl } = useWizard()
  const [notis, setNotis] = useState<string | undefined>()
  const [habis, setHabis] = useState<'set_habis' | 'blok_habis' | null>(null)
  const tutupHabis = useCallback(() => setHabis(null), [])
  const pokok = useKurikulum(w.tahun)
  const router = useRouter()
  const qc = useQueryClient()

  // Wizard baharu bermula dengan Tahun daripada profil, dan URL menyimpannya.
  useEffect(() => {
    if (baharu) tukar(w)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baharu])

  // Kurikulum dimuat: buang tema dan SP lama yang tiada lagi (contohnya pautan lama).
  useEffect(() => {
    if (!pokok.data || pokok.data.tahun !== w.tahun) return
    const r = selaras(w, pokok.data)
    if (keQuery(r.w).toString() !== keQuery(w).toString()) {
      setNotis(r.notis)
      tukar(r.w)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pokok.data, w])

  const ubah = (p: Parameters<typeof ubahWizard>[1]) => {
    const r = ubahWizard({ ...w, langkah }, p)
    setNotis(r.notis)
    tukar(r.w)
  }
  const pergi = (l: Langkah) => {
    setNotis(undefined)
    pergiUrl(l)
  }

  const jana = useMutation({
    mutationFn: () => {
      const r = binaPermintaan(w)
      if (!r.success) throw new Error(r.error.issues[0]?.message ?? 'Permintaan belum lengkap.')
      return api<{ id: string }>('/v1/generations', { badan: r.data })
    },
    onSuccess: ({ id }) => {
      void qc.invalidateQueries({ queryKey: ['saya'] })
      void qc.invalidateQueries({ queryKey: ['senarai'] })
      router.push(`/menjana/?id=${encodeURIComponent(id)}`)
    },
    onError: (e) => {
      // Set habis membuka dialog dengan jalan keluar. Had harian (429) kekal sebagai mesej biasa.
      const k: KodKuota | null = kodKuota(e)
      if (k === 'set_habis' || k === 'blok_habis') {
        setHabis(k)
        void qc.invalidateQueries({ queryKey: ['saya'] })
      }
    },
  })

  const permintaan = binaPermintaan(w)
  const kos = permintaan.success ? kosKuota(permintaan.data) : 1
  const kuotaCukup = bolehJana(saya, kos)
  const boleh = bolehTerus(w, langkah)

  const butang = langkah === 'pilihan' ? (
    <button type="button" className="btn btn-utama btn-penuh" style={{ justifyContent: 'space-between' }}
      disabled={!permintaan.success || !kuotaCukup || jana.isPending} onClick={() => jana.mutate()}>
      {jana.isPending ? 'Menghantar…' : `Jana ${w.jenis ? LABEL_JENIS[w.jenis].toLowerCase() : ''}`} <Ikon n="kanan" />
    </button>
  ) : (
    <button type="button" className="btn btn-utama btn-penuh" style={{ justifyContent: 'space-between' }} disabled={!boleh} onClick={() => pergi(selepas(langkah))}>
      {SETERUSNYA[langkah]} <Ikon n="kanan" />
    </button>
  )
  const kembali = langkah === 'jenis'
    ? <Link href="/" className="btn-pautan" style={{ display: 'block', textAlign: 'center' }}>Batal</Link>
    : <button type="button" className="btn-pautan" style={{ display: 'block', margin: '6px auto 0' }} onClick={() => pergi(sebelum(langkah))}>Kembali</button>

  const ralatJana = jana.error && (
    <div style={{ marginTop: 16 }}>
      {jana.error instanceof RalatApi && jana.error.status === 429
        ? <Tip ralat>Had harian dicapai. Cuba lagi esok.</Tip>
        : kodKuota(jana.error) === 'set_habis' || kodKuota(jana.error) === 'blok_habis'
          ? <Tip ralat>Set anda sudah habis.</Tip>
          : <RalatAiman mesej={mesejRalat(jana.error)} cubaLagi={() => jana.mutate()} />}
    </div>
  )

  return (
      <div className="isi">
        {habis && <SetHabis kod={habis} tutup={tutupHabis} />}
        {notis && <p className="notis" role="status" style={{ marginBottom: 16 }}>{notis}</p>}
        {pokok.error && <div style={{ marginBottom: 16 }}><RalatAiman mesej={mesejRalat(pokok.error)} cubaLagi={() => pokok.refetch()} /></div>}
        {langkah === 'jenis' ? (
          <>
            <LangkahJenis w={w} ubah={ubah} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 16, marginTop: 24, flexWrap: 'wrap' }}>
              <Link href="/" className="btn-pautan">Batal</Link>
              <button type="button" className="btn btn-utama" disabled={!boleh} onClick={() => pergi('asas')}>{SETERUSNYA.jenis} <Ikon n="kanan" /></button>
            </div>
          </>
        ) : (
          <div className="dua-lajur">
            <div style={{ minWidth: 0 }}>
              {langkah === 'asas' && <LangkahAsas w={w} ubah={ubah} pokok={pokok.data} dariProfil={baharu || (w.tahun !== null && saya.tahun.includes(w.tahun))} />}
              {langkah === 'sp' && <LangkahSp w={w} ubah={ubah} pokok={pokok.data} />}
              {langkah === 'pilihan' && <LangkahPilihan w={w} ubah={ubah} />}
              {langkah === 'pilihan' && !permintaan.success && (
                <p className="notis" role="status" style={{ marginTop: 16 }}>{permintaan.error.issues[0]?.message}</p>
              )}
            </div>
            <Ringkasan w={w} langkah={langkah} saya={saya}>
              {butang}
              {ralatJana}
              {kembali}
            </Ringkasan>
          </div>
        )}
      </div>
  )
}

export default function Halaman() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="jana" hero={<HeroJana />}><Jana /></Rangka>
    </Suspense>
  )
}
