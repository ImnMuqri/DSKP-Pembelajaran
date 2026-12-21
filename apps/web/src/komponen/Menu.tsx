'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Menu lungsur: Escape atau klik di luar untuk tutup. `children` menerima fungsi tutup. */
export function Menu({ butang, kelas, label, children }: {
  butang: ReactNode; kelas: string; label?: string; children: (tutup: () => void) => ReactNode
}) {
  const [buka, setBuka] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const refButang = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!buka) return
    const luar = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setBuka(false) }
    const kekunci = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setBuka(false)
      refButang.current?.focus()
    }
    document.addEventListener('mousedown', luar)
    document.addEventListener('keydown', kekunci)
    return () => {
      document.removeEventListener('mousedown', luar)
      document.removeEventListener('keydown', kekunci)
    }
  }, [buka])
  return (
    <div className="menu-bungkus" ref={ref}>
      <button ref={refButang} type="button" className={kelas} aria-label={label} aria-expanded={buka} onClick={() => setBuka(!buka)}>{butang}</button>
      {buka && <div className="menu">{children(() => setBuka(false))}</div>}
    </div>
  )
}
