'use client'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** Dialog modal: Escape atau klik latar untuk tutup, fokus dipulangkan selepas ditutup. */
export function Dialog({ tajuk, tutup, children }: { tajuk: string; tutup: () => void; children: ReactNode }) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const sebelum = document.activeElement as HTMLElement | null
    const el = ref.current
    ;(el?.querySelector<HTMLElement>('input, textarea, select, button:not([data-tutup])') ?? el)?.focus()
    const kekunci = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tutup()
      if (e.key !== 'Tab' || !el) return
      const f = [...el.querySelectorAll<HTMLElement>('button, [href], input, textarea, select')].filter((x) => !x.hasAttribute('disabled'))
      if (!f.length) return
      if (e.shiftKey && document.activeElement === f[0]) e.preventDefault(), f[f.length - 1]!.focus()
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) e.preventDefault(), f[0]!.focus()
    }
    document.addEventListener('keydown', kekunci)
    return () => {
      document.removeEventListener('keydown', kekunci)
      sebelum?.focus()
    }
  }, [tutup])
  return createPortal(
    <div className="dialog-latar" onMouseDown={(e) => e.target === e.currentTarget && tutup()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby={id} ref={ref} tabIndex={-1}>
        <h2 id={id}>{tajuk}</h2>
        {children}
      </div>
    </div>,
    document.body,
  )
}
