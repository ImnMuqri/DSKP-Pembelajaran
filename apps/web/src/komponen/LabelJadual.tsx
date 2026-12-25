'use client'
import { useEffect } from 'react'

/**
 * Gives each admin table cell a data-label taken from its column header, so CSS can stack rows as
 * labelled cards on phones. Watches the page because tables load and page asynchronously.
 */
export function LabelJadual() {
  useEffect(() => {
    let rangka = 0
    const label = () => {
      rangka = 0
      for (const t of document.querySelectorAll<HTMLTableElement>('table.jadual-admin')) {
        const tajuk = [...t.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
        for (const tr of t.querySelectorAll('tbody tr')) {
          ;[...tr.children].forEach((td, i) => {
            const l = tajuk[i]
            if (l && td.getAttribute('data-label') !== l) td.setAttribute('data-label', l)
          })
        }
      }
    }
    label()
    const o = new MutationObserver(() => { if (!rangka) rangka = requestAnimationFrame(label) })
    o.observe(document.body, { childList: true, subtree: true })
    return () => { o.disconnect(); cancelAnimationFrame(rangka) }
  }, [])
  return null
}
