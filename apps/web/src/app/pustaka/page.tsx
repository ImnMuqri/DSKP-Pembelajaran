'use client'
import { useQueries } from '@tanstack/react-query'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { JENIS, LABEL_JENIS, SUBJEK, TAHUN_TERSEDIA, type Jenis, type PokokKurikulum } from '@bahan/kongsi'
import { bolehJana } from '../../lib/bayar.ts'
import { api, mesejRalat } from '../../lib/api.ts'
import { useSenarai, type TapisPustaka } from '../../lib/kueri.ts'
import { Awan, Bintang } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { KadDokumen, TulangKad } from '../../komponen/KadDokumen.tsx'
import { Maskot, RalatAiman } from '../../komponen/Maskot.tsx'
import { Rangka, RangkaTulang, useSesi } from '../../komponen/Rangka.tsx'

const SAIZ = 23 // ditambah kad "Jana bahan baharu" menjadi 24, enam baris empat lajur.

function useTapis(): [TapisPustaka, (t: TapisPustaka) => void] {
  const q = useSearchParams()
  const router = useRouter()
  const t: TapisPustaka = {
    jenis: (JENIS as readonly string[]).includes(q.get('jenis') ?? '') ? (q.get('jenis') as Jenis) : undefined,
    tahun: Number(q.get('tahun')) || undefined,
    tema: q.get('tema') || undefined,
    cari: q.get('cari') || undefined,
    halaman: Math.max(1, Number(q.get('halaman')) || 1),
  }
  const set = (x: TapisPustaka) => {
    const u = new URLSearchParams()
    for (const [k, v] of Object.entries(x)) if (v !== undefined && v !== '' && !(k === 'halaman' && v === 1)) u.set(k, String(v))
    router.replace(`/pustaka/${u.size ? `?${u}` : ''}`, { scroll: false })
  }
  return [t, set]
}

function Carian() {
  const [t, set] = useTapis()
  const [teks, setTeks] = useState(t.cari ?? '')
  useEffect(() => {
    if ((t.cari ?? '') === teks.trim()) return
    const h = setTimeout(() => set({ ...t, cari: teks.trim() || undefined, halaman: 1 }), 300)
    return () => clearTimeout(h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teks])
  return (
    <div className="carian" style={{ flex: '0 1 420px', width: '100%' }}>
      <Ikon n="cari" saiz={18} />
      <input className="input" type="search" placeholder="Cari tajuk bahan" aria-label="Cari tajuk bahan" value={teks} onChange={(e) => setTeks(e.target.value)} maxLength={100} />
    </div>
  )
}

function Hero() {
  return (
    <>
      <Awan gaya={{ top: 76, right: '8%', opacity: 0.16 }} lebar={150} />
      <Bintang gaya={{ top: 190, right: '27%' }} saiz={22} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'center', justifyContent: 'space-between', marginTop: 36 }}>
        <div>
          <h1>Pustaka saya</h1>
          <p className="sub">Semua bahan yang pernah anda jana, tersimpan di sini.</p>
        </div>
        <Carian />
      </div>
    </>
  )
}

function useSemuaTema() {
  const q = useQueries({
    queries: TAHUN_TERSEDIA.map((t) => ({
      queryKey: ['kurikulum', t],
      queryFn: () => api<PokokKurikulum>(`/v1/kurikulum/${SUBJEK}/${t}`),
      staleTime: Infinity,
      gcTime: Infinity,
    })),
  })
  return useMemo(() => {
    const ikut = new Map<number, string[]>()
    q.forEach((x, i) => x.data && ikut.set(TAHUN_TERSEDIA[i]!, x.data.tema.map((t) => t.nama)))
    return ikut
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.map((x) => x.dataUpdatedAt).join()])
}

function Pustaka() {
  const saya = useSesi()
  const [t, set] = useTapis()
  const senarai = useSenarai({ ...t, saiz: SAIZ })
  const tema = useSemuaTema()
  const pilihanTema = t.tahun ? (tema.get(t.tahun) ?? []) : [...new Set([...tema.values()].flat())].sort((a, b) => a.localeCompare(b, 'ms'))
  const bertapis = Boolean(t.jenis || t.tahun || t.tema || t.cari)
  const d = senarai.data
  const halamanAkhir = d ? Math.max(1, Math.ceil(d.jumlah / SAIZ)) : 1

  return (
    <div className="isi">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 28 }}>
        <div className="cip-baris" role="group" aria-label="Tapis ikut jenis">
          <button className="cip cip-gelap" aria-pressed={!t.jenis} onClick={() => set({ ...t, jenis: undefined, halaman: 1 })}>Semua</button>
          {JENIS.map((j) => (
            <button key={j} className="cip cip-gelap" aria-pressed={t.jenis === j} onClick={() => set({ ...t, jenis: t.jenis === j ? undefined : j, halaman: 1 })}>{LABEL_JENIS[j]}</button>
          ))}
        </div>
        <span aria-hidden="true" style={{ width: 2, height: 32, background: 'var(--garis-kuat)', margin: '0 4px' }} />
        <select className="cip" aria-label="Tapis ikut Tahun" value={t.tahun ?? ''} onChange={(e) => set({ ...t, tahun: Number(e.target.value) || undefined, tema: undefined, halaman: 1 })}>
          <option value="">Tahun</option>
          {TAHUN_TERSEDIA.map((x) => <option key={x} value={x}>Tahun {x}</option>)}
        </select>
        <select className="cip" aria-label="Tapis ikut tema" value={t.tema ?? ''} onChange={(e) => set({ ...t, tema: e.target.value || undefined, halaman: 1 })} style={{ maxWidth: 260 }}>
          <option value="">Tema</option>
          {pilihanTema.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>

      {senarai.error ? (
        <RalatAiman mesej={mesejRalat(senarai.error)} cubaLagi={() => senarai.refetch()} />
      ) : !d ? (
        <div className="grid grid-4"><TulangKad n={8} tinggi={280} /></div>
      ) : d.jumlah === 0 && !bertapis ? (
        <div className="kad" style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap', justifyContent: 'center', textAlign: 'center', padding: 48 }}>
          <Maskot pose="membentang" lebar={170} />
          <div style={{ flex: '0 1 380px' }}>
            <h2 style={{ fontSize: 28 }}>Pustaka cikgu masih kosong. Jom jana bahan pertama!</h2>
            {bolehJana(saya, 1) && <Link className="btn btn-utama" href="/jana/" style={{ marginTop: 22 }}><Ikon n="tambah" /> Jana bahan baharu</Link>}
          </div>
        </div>
      ) : (
        <>
          <p className="sr" role="status">{d.jumlah} bahan dijumpai</p>
          <div className="grid grid-4" style={{ opacity: senarai.isPlaceholderData ? 0.6 : 1 }}>
            {t.halaman === 1 && (
              <Link href="/jana/" className="kad-dok kad-baharu" aria-disabled={!bolehJana(saya, 1)}>
                <Maskot pose="membentang" lebar={130} hiasan />
                Jana bahan baharu
              </Link>
            )}
            {d.item.map((x) => <KadDokumen key={x.id} d={x} />)}
          </div>
          {d.jumlah === 0 && (
            <div className="notis" style={{ marginTop: 20, justifyContent: 'space-between', flexWrap: 'wrap' }}>
              Tiada bahan sepadan dengan tapisan ini.
              <button className="btn-pautan" onClick={() => set({ halaman: 1 })}>Buang tapisan</button>
            </div>
          )}
          {halamanAkhir > 1 && (
            <nav aria-label="Halaman" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 28 }}>
              <button className="btn btn-garis" disabled={t.halaman === 1} onClick={() => set({ ...t, halaman: (t.halaman ?? 1) - 1 })}><Ikon n="kiri" /> Sebelumnya</button>
              <span className="redup">{t.halaman} / {halamanAkhir}</span>
              <button className="btn btn-garis" disabled={(t.halaman ?? 1) >= halamanAkhir} onClick={() => set({ ...t, halaman: (t.halaman ?? 1) + 1 })}>Seterusnya <Ikon n="kanan" /></button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}

export default function Halaman() {
  return (
    <Suspense fallback={<RangkaTulang />}>
      <Rangka aktif="pustaka" hero={<Hero />}><Pustaka /></Rangka>
    </Suspense>
  )
}
