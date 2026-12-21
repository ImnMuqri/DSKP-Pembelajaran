'use client'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { SkemaDokumen, type Dokumen, type DokumenPenuh } from '@bahan/kongsi'
import { RalatApi, api } from './api.ts'
import { Penyimpan, RalatKonflik } from './simpan.ts'

/** Penyimpan bagi satu dokumen, disambungkan kepada API dan kepada peristiwa rangkaian pelayar. */
export function usePenyimpan(d: DokumenPenuh | undefined) {
  const ref = useRef<Penyimpan | null>(null)
  if (!ref.current && d?.kandungan) {
    const id = d.id
    ref.current = new Penyimpan({
      id,
      versi: d.versi,
      kandungan: d.kandungan,
      pelayan: {
        async simpan(versi, kandungan) {
          try {
            return await api<{ versi: number }>(`/v1/generations/${encodeURIComponent(id)}`, { kaedah: 'PATCH', badan: { versi, kandungan } })
          } catch (e) {
            if (e instanceof RalatApi && e.status === 409 && typeof e.data.versi === 'number') throw new RalatKonflik(e.data.versi)
            throw e
          }
        },
        async muat() {
          const x = await api<DokumenPenuh>(`/v1/generations/${encodeURIComponent(id)}`)
          return { versi: x.versi, kandungan: SkemaDokumen.parse(x.kandungan) as Dokumen }
        },
      },
    })
  }
  const p = ref.current
  const langgan = (f: () => void) => (p ? p.dengar(f) : () => {})
  // Nombor yang naik setiap kali penyimpan berubah, supaya React melukis semula.
  const kiraan = useRef(0)
  useSyncExternalStore(
    (f) => langgan(() => { kiraan.current++; f() }),
    () => kiraan.current,
    () => 0,
  )

  useEffect(() => {
    if (!p) return
    const hantar = () => void p.flush()
    const sembunyi = () => document.visibilityState === 'hidden' && hantar()
    window.addEventListener('online', hantar)
    document.addEventListener('visibilitychange', sembunyi)
    // Suntingan tertunda daripada sesi lepas dihantar segera.
    if (p.adaTertunda && navigator.onLine) hantar()
    return () => {
      window.removeEventListener('online', hantar)
      document.removeEventListener('visibilitychange', sembunyi)
    }
  }, [p])

  // Versi pelayan yang lebih baharu (blok dijana semula, tab lain) digabungkan ke dalam suntingan tempatan.
  useEffect(() => {
    if (p && d?.kandungan) p.terimaPelayan(d.versi, d.kandungan)
    // Juga dicuba semula selepas setiap simpanan, kerana versi baharu diabaikan semasa simpanan sedang berjalan.
  }, [p, d?.versi, d?.kandungan, p?.status])

  // Keluar dari editor: hantar apa yang belum dihantar (ia juga kekal dalam localStorage jika gagal).
  useEffect(() => () => { void p?.flush() }, [p])
  return p
}
