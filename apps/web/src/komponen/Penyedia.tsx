'use client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'

/** Sepanduk luar talian. Suntingan terus beratur dan disimpan apabila sambungan kembali. */
function SepandukLuarTalian() {
  const [luar, setLuar] = useState(false)
  useEffect(() => {
    const kemas = () => setLuar(!navigator.onLine)
    kemas()
    window.addEventListener('online', kemas)
    window.addEventListener('offline', kemas)
    return () => {
      window.removeEventListener('online', kemas)
      window.removeEventListener('offline', kemas)
    }
  }, [])
  if (!luar) return null
  return <div className="sepanduk" role="status">Cikgu sedang luar talian. Suntingan disimpan dalam peranti dan akan dihantar apabila sambungan kembali.</div>
}

export function Penyedia({ children }: { children: ReactNode }) {
  const [klien] = useState(() => new QueryClient({
    defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 10_000 } },
  }))
  return (
    <QueryClientProvider client={klien}>
      <SepandukLuarTalian />
      {children}
    </QueryClientProvider>
  )
}
