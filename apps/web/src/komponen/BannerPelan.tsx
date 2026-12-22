'use client'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { PELAN, ELAUN_BULANAN, type RingkasanPelan } from '@bahan/kongsi'
import { tarikhBM } from '../lib/bayar.ts'
import { DialogKad } from './DialogKad.tsx'
import { Ikon } from './Ikon.tsx'

type Jenis = 'pas' | 'kad' | 'tamat'
const HARI = 86_400_000
const hariIni = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
const kunci = (j: Jenis) => `bannerPelan:${j}`

/** Satu banner pada satu masa, mengikut keutamaan. Null bila tiada yang berkaitan. */
export function jenisBanner(p: RingkasanPelan | null, kini = Date.now()): Jenis | null {
  if (!p) return null
  const baki = new Date(p.tamatPada).getTime() - kini
  if (p.status === 'gagal_bayar') return 'kad'
  if (p.status === 'tamat') return baki > -30 * HARI ? 'tamat' : null
  if (p.cara === 'prabayar' && p.status === 'aktif' && baki > 0 && baki <= 7 * HARI) return 'pas'
  return null
}

/** Banner pelan di atas Utama. Boleh ditutup, dan muncul semula esok jika masih berkaitan. */
export function BannerPelan({ pelan }: { pelan: RingkasanPelan | null }) {
  const jenis = jenisBanner(pelan)
  const [tutup, setTutup] = useState(true)
  const [kadBuka, setKadBuka] = useState(false)
  const tutupKad = useCallback(() => setKadBuka(false), [])
  useEffect(() => {
    setTutup(jenis ? localStorage.getItem(kunci(jenis)) === hariIni() : true)
  }, [jenis])
  if (!pelan || !jenis || tutup) return null

  const nama = PELAN[pelan.pelan].nama
  const tarikh = tarikhBM(pelan.tamatPada, true)
  const teks = {
    pas: { gaya: 'kuning', tajuk: `Pas ${nama} anda tamat pada ${tarikh}`, isi: `Sambung untuk terus dapat ${ELAUN_BULANAN} set sebulan. Bahan anda kekal walau apa pun.` },
    kad: {
      gaya: 'pic',
      tajuk: `Pembayaran kad${pelan.kadAkhir4 ? ` berakhir ${pelan.kadAkhir4}` : ''} tidak berjaya`,
      isi: `Kemas kini kad sebelum ${tarikh} supaya ${nama} tidak terhenti. Kami cuba semula secara automatik.`,
    },
    tamat: { gaya: 'pudina', tajuk: `${nama} sudah tamat`, isi: 'Anda kini di pelan Percuma. Semua bahan kekal di Pustaka dan masih boleh dicetak.' },
  }[jenis]

  return (
    <div className={`banner-pelan banner-${teks.gaya}`} role="region" aria-label="Pelan">
      <div className="banner-teks">
        <p><strong>{teks.tajuk}</strong></p>
        <p>{teks.isi}</p>
      </div>
      <div className="banner-tindakan">
        {jenis === 'pas' && <Link className="btn btn-gelap" href="/bayar/?produk=cikgu_plus&cara=prabayar&bulan=1">Sambung pas</Link>}
        {jenis === 'kad' && <button className="btn btn-gelap" onClick={() => setKadBuka(true)}>Kemas kini kad</button>}
        {jenis === 'tamat' && <Link className="btn btn-gelap" href="/harga/">Lihat pelan</Link>}
        <button className="btn btn-ikon banner-tutup" aria-label="Tutup" onClick={() => { localStorage.setItem(kunci(jenis), hariIni()); setTutup(true) }}><Ikon n="tutup" saiz={16} /></button>
      </div>
      {kadBuka && <DialogKad pelan={pelan} tutup={tutupKad} />}
    </div>
  )
}
