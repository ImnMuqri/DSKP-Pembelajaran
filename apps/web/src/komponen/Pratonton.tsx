'use client'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AliranUkur, Halaman, TINGGI_KANDUNGAN_MM, binaAliran, type MetaCetak } from '@bahan/blok'
import { bahagiHalaman, type Blok, type Dokumen, type Salinan } from '@bahan/kongsi'

const LEBAR_A4_PX = (210 * 96) / 25.4
const PX_KE_MM = 25.4 / 96

/**
 * Pratonton A4: ukur setiap item dalam lajur tersembunyi, bahagi kepada muka surat dengan fungsi yang sama seperti
 * pemapar PDF, kemudian lukis komponen Halaman yang sama. Jadi pemisah muka surat sepadan dengan cetakan.
 */
export function Pratonton({ dok, meta, salinan, bungkus, onUbah, beku }: {
  dok: Dokumen
  meta: MetaCetak
  salinan: Salinan
  bungkus?: (b: Blok, nod: ReactNode) => ReactNode
  onUbah?: (b: Blok) => ((x: Blok) => void) | undefined
  /** Semasa blok disunting, susun atur dibekukan supaya blok tidak berpindah muka surat dan kursor kekal. */
  beku?: boolean
}) {
  const item = binaAliran(dok, meta, salinan, { bungkus, onUbah })
  const ukur = binaAliran(dok, meta, salinan)
  const refUkur = useRef<HTMLDivElement>(null)
  const refLajur = useRef<HTMLDivElement>(null)
  const [halaman, setHalaman] = useState<number[][] | null>(null)
  const [fon, setFon] = useState(0)
  const [skala, setSkala] = useState(1)

  useEffect(() => {
    let hidup = true
    void document.fonts?.ready.then(() => hidup && setFon((n) => n + 1))
    return () => { hidup = false }
  }, [])

  useLayoutEffect(() => {
    if (beku && halaman) return
    const el = refUkur.current?.querySelectorAll('.ck-ukur > .ck-item')
    if (!el || el.length !== ukur.length) return
    const baru = bahagiHalaman(ukur.map((x, i) => ({
      tinggi: el[i]!.getBoundingClientRect().height * PX_KE_MM, ikutSeterusnya: x.ikutSeterusnya, mulaHalaman: x.mulaHalaman,
    })), TINGGI_KANDUNGAN_MM)
    if (JSON.stringify(baru) !== JSON.stringify(halaman)) setHalaman(baru)
  })
  void fon

  useEffect(() => {
    const el = refLajur.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSkala(Math.min(1, (e!.contentRect.width - 4) / LEBAR_A4_PX)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Sebelum ukuran pertama, semua item dalam satu muka surat (tiada lompatan kerana ia diganti serta-merta).
  const hal = halaman && halaman.flat().length === item.length && Math.max(...halaman.flat()) < item.length ? halaman : [item.map((_, i) => i)]
  return (
    <div ref={refLajur} className="pratonton">
      <div className="pengukur" aria-hidden="true" ref={refUkur}>
        <AliranUkur item={ukur} tahun={meta.permintaan.tahun} />
      </div>
      {hal.map((indeks, n) => (
        <div key={n} className="kertas" style={{ zoom: skala }}>
          <Halaman meta={meta} no={n + 1} jumlah={hal.length}>
            {indeks.map((i) => <div key={item[i]!.kunci} className="ck-item">{item[i]!.nod}</div>)}
          </Halaman>
        </div>
      ))}
    </div>
  )
}
