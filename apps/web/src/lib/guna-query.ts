'use client'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

/**
 * Query string sebagai keadaan. useSearchParams dikemas kini secara tidak segerak, jadi dua ketikan pantas akan bermula
 * daripada nilai lama dan ketikan pertama hilang. Di sini nilai baharu dipakai serta-merta, dan URL menyusul.
 */
let tempatan: string | null = null
const pendengar = new Set<() => void>()
const set = (x: string | null) => {
  if (x === tempatan) return
  tempatan = x
  for (const f of pendengar) f()
}
const langgan = (f: () => void) => {
  pendengar.add(f)
  return () => {
    pendengar.delete(f)
    if (!pendengar.size) tempatan = null
  }
}

export function useQueryKeadaan(laluan: string): [URLSearchParams, (q: URLSearchParams, tolak?: boolean) => void] {
  const url = useSearchParams().toString()
  const t = useSyncExternalStore(langgan, () => tempatan, () => null)
  // URL sudah mengejar, atau ditukar dari luar (butang undur, pautan nav): URL menjadi sumber semula.
  useEffect(() => {
    if (url === new URLSearchParams(window.location.search).toString()) set(null)
  }, [url])
  const q = useMemo(() => new URLSearchParams(t ?? url), [t, url])
  const tukar = (baru: URLSearchParams, tolak = false) => {
    const s = baru.toString()
    // Next menyelaraskan useSearchParams dengan history. Tiada muat naik halaman diperlukan.
    window.history[tolak ? 'pushState' : 'replaceState'](null, '', `${laluan}?${s}`)
    set(s)
  }
  return [q, tukar]
}
