/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { HURUF, TANDA_KOSONG, pecahSukuKata, ralatBlok, type Blok, type BlokIkut, type JenisBlok, type Salinan } from '@bahan/kongsi'
import { gabungSusun } from './jawapan.ts'

type Tampal = (p: Partial<Blok>) => void
/** Diisi hanya apabila blok sedang disunting. Setiap komponen melukis pandangan murid, guru dan sunting. */
const KonteksSunting = createContext<Tampal | null>(null)

/** Teks yang boleh disunting terus. Di luar mod sunting ia hanya teks biasa. */
function T({ v, u, label }: { v: string; u: (s: string) => object; label: string }) {
  const ubah = useContext(KonteksSunting)
  const ref = useRef<HTMLSpanElement>(null)
  // Teks diletak sekali sahaja supaya kursor tidak melompat semasa menaip.
  useEffect(() => {
    if (ubah && ref.current && ref.current.textContent !== v) ref.current.textContent = v
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!ubah])
  if (!ubah) return <>{v}</>
  return (
    <span
      ref={ref}
      className="bk-sunting"
      role="textbox"
      tabIndex={0}
      aria-label={label}
      contentEditable
      suppressContentEditableWarning
      onKeyDown={(e) => e.stopPropagation()}
      onPaste={(e) => {
        e.preventDefault()
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
      }}
      onInput={(e) => {
        const s = (e.currentTarget.innerText ?? '').replace(/\u00a0/g, ' ').trim()
        if (s) ubah(u(s) as Partial<Blok>)
      }}
      onBlur={(e) => {
        if (!e.currentTarget.innerText.trim()) e.currentTarget.textContent = v
      }}
    />
  )
}

const ganti = <X,>(a: X[], i: number, x: X) => a.map((y, j) => (j === i ? x : y))
const Jwb = ({ children }: { children: ReactNode }) => <span className="bk-jawapan">{children}</span>
const Garisan = ({ n }: { n: number }) => <>{Array.from({ length: n }, (_, i) => <span key={i} className="bk-garisan" />)}</>

interface Props<K extends JenisBlok> { b: BlokIkut<K>; guru: boolean; baris: number }

const Petikan = ({ b }: Props<'petikan'>) => (
  <div className="bk-petikan">
    <p className="bk-tajuk"><T v={b.tajuk} u={(tajuk) => ({ tajuk })} label="Tajuk petikan" /></p>
    <div className="bk-prosa"><T v={b.teks} u={(teks) => ({ teks })} label="Teks petikan" /></div>
  </div>
)

const Dialog = ({ b }: Props<'dialog'>) => (
  <div className="bk-dialog">
    {b.baris.map((x, i) => (
      <p key={i}>
        <strong><T v={x.watak} u={(watak) => ({ baris: ganti(b.baris, i, { ...x, watak }) })} label="Watak" /></strong>
        <span>: </span>
        <span><T v={x.ucapan} u={(ucapan) => ({ baris: ganti(b.baris, i, { ...x, ucapan }) })} label="Ucapan" /></span>
      </p>
    ))}
  </div>
)

const Puisi = ({ b, guru }: Props<'puisi'>) => (
  <div className="bk-puisi">
    {b.baris.map((x, i) => (
      <p key={i} className={b.bentuk !== 'lagu' && b.bentuk !== 'sajak' && i % 4 === 0 && i > 0 ? 'bk-rangkap' : undefined}>
        <T v={x} u={(s) => ({ baris: ganti(b.baris, i, s) })} label={`Baris ${i + 1}`} />
      </p>
    ))}
    {guru && <p className="bk-nota-guru">Maksud: <T v={b.maksud} u={(maksud) => ({ maksud })} label="Maksud" /></p>}
  </div>
)

const KadImbasan = ({ b }: Props<'kad_imbasan'>) => (
  <div className="bk-kad">
    {b.kad.map((k, i) => (
      <div key={i}>
        <span className="bk-kad-kata"><T v={k.perkataan} u={(perkataan) => ({ kad: ganti(b.kad, i, { perkataan, sukuKata: pecahSukuKata(perkataan) }) })} label="Perkataan" /></span>
        <span className="bk-kad-suku">{k.sukuKata.join(' · ')}</span>
      </div>
    ))}
  </div>
)

const Nota = ({ b }: Props<'nota'>) => (
  <div className="bk-nota">
    <p className="bk-tajuk"><T v={b.tajuk} u={(tajuk) => ({ tajuk })} label="Tajuk nota" /></p>
    <div className="bk-prosa"><T v={b.penerangan} u={(penerangan) => ({ penerangan })} label="Penerangan" /></div>
    {b.contoh.length > 0 && <ul>{b.contoh.map((c, i) => <li key={i}><T v={c} u={(s) => ({ contoh: ganti(b.contoh, i, s) })} label={`Contoh ${i + 1}`} /></li>)}</ul>}
  </div>
)

const Jadual = ({ b }: Props<'jadual'>) => (
  <table className="bk-jadual">
    <thead><tr>{b.kepala.map((k, i) => <th key={i}><T v={k} u={(s) => ({ kepala: ganti(b.kepala, i, s) })} label={`Kepala ${i + 1}`} /></th>)}</tr></thead>
    <tbody>{b.baris.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><T v={c} u={(s) => ({ baris: ganti(b.baris, i, ganti(r, j, s)) })} label={`Baris ${i + 1}, lajur ${j + 1}`} /></td>)}</tr>)}</tbody>
  </table>
)

const SkripGuru = ({ b }: Props<'skrip_guru'>) => (
  <div className="bk-skrip">
    <p className="bk-tajuk">Skrip guru (baca dengan kuat)</p>
    <div className="bk-prosa"><T v={b.teks} u={(teks) => ({ teks })} label="Skrip guru" /></div>
  </div>
)

function Objektif({ b, guru }: Props<'objektif'>) {
  const ubah = useContext(KonteksSunting)
  return (
    <>
      <p><T v={b.soalan} u={(soalan) => ({ soalan })} label="Soalan" /></p>
      <ol className="bk-pilihan">
        {b.pilihan.map((p, i) => {
          const h = HURUF[i]!
          const betul = guru && b.jawapan === h
          return (
            <li key={h} className={betul ? 'bk-betul' : undefined}>
              {ubah && guru
                ? <button type="button" className="bk-huruf" aria-pressed={betul} aria-label={`Jadikan ${h} jawapan`} onClick={() => ubah({ jawapan: h } as Partial<Blok>)}>{h}</button>
                : <span className="bk-huruf">{h}</span>}
              <span><T v={p} u={(s) => ({ pilihan: ganti([...b.pilihan], i, s) })} label={`Pilihan ${h}`} /></span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function IsiKosong({ b, guru }: Props<'isi_kosong'>) {
  const ubah = useContext(KonteksSunting)
  const cebis = b.ayat.split(TANDA_KOSONG)
  return (
    <>
      {b.bankPerkataan.length > 0 && <p className="bk-bank">{b.bankPerkataan.map((w, i) => <span key={i}><T v={w} u={(s) => ({ bankPerkataan: ganti(b.bankPerkataan, i, s) })} label={`Bank perkataan ${i + 1}`} /></span>)}</p>}
      {ubah
        ? <>
            <p><T v={b.ayat} u={(ayat) => ({ ayat })} label="Ayat dengan ruang kosong ___" /></p>
            {guru && <p>Jawapan: {b.jawapan.map((j, i) => <span key={i}>{i > 0 && ', '}<Jwb><T v={j} u={(s) => ({ jawapan: ganti(b.jawapan, i, s) })} label={`Jawapan ${i + 1}`} /></Jwb></span>)}</p>}
          </>
        : <p className="bk-ayat-kosong">{cebis.map((c, i) => <span key={i}>{c}{i < cebis.length - 1 && <span className="bk-kosong">{guru ? <Jwb>{b.jawapan[i] ?? ''}</Jwb> : '\u00a0'}</span>}</span>)}</p>}
    </>
  )
}

function Padanan({ b, guru }: Props<'padanan'>) {
  const ubah = useContext(KonteksSunting)
  const n = Math.max(b.kiri.length, b.kanan.length)
  return (
    <table className="bk-padanan">
      <tbody>
        {Array.from({ length: n }, (_, i) => (
          <tr key={i}>
            <td className="bk-petak-isi">{b.kiri[i] && <T v={b.kiri[i]!} u={(s) => ({ kiri: ganti(b.kiri, i, s) })} label={`Kiri ${i + 1}`} />}</td>
            <td className="bk-titik">
              {b.kiri[i] && (guru
                ? ubah
                  ? <select aria-label={`Pasangan bagi item ${i + 1}`} value={b.jawapan[i]} onChange={(e) => ubah({ jawapan: ganti(b.jawapan, i, Number(e.target.value)) } as Partial<Blok>)}>{b.kanan.map((_, k) => <option key={k} value={k + 1}>{HURUF[k] ?? String.fromCharCode(65 + k)}</option>)}</select>
                  : <Jwb>{String.fromCharCode(64 + (b.jawapan[i] ?? 0))}</Jwb>
                : '•')}
            </td>
            <td className="bk-jarak" />
            <td className="bk-titik">{b.kanan[i] && (guru ? String.fromCharCode(65 + i) : '•')}</td>
            <td className="bk-petak-isi">{b.kanan[i] && <T v={b.kanan[i]!} u={(s) => ({ kanan: ganti(b.kanan, i, s) })} label={`Kanan ${i + 1}`} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function BetulSalah({ b, guru }: Props<'betul_salah'>) {
  const ubah = useContext(KonteksSunting)
  return (
    <div className="bk-betul-salah">
      <span><T v={b.pernyataan} u={(pernyataan) => ({ pernyataan })} label="Pernyataan" /></span>
      {ubah && guru
        ? <button type="button" className="bk-tukar" onClick={() => ubah({ jawapan: !b.jawapan } as Partial<Blok>)}>{b.jawapan ? 'Betul' : 'Salah'}</button>
        : <span className="bk-kurungan">( {guru ? <Jwb>{b.jawapan ? 'Betul' : 'Salah'}</Jwb> : <span className="bk-ruang" />} )</span>}
    </div>
  )
}

/** Susunan soalan dibina semula daripada jawapan supaya kedua-duanya sentiasa sepadan. */
const kocokDaripada = (jawapan: string[]) => (jawapan.length === 2 ? [jawapan[1]!, jawapan[0]!] : [...jawapan.slice(1).filter((_, i) => i % 2 === 0), jawapan[0]!, ...jawapan.slice(1).filter((_, i) => i % 2 === 1)])

function Susun({ b, guru }: Props<'susun'>) {
  const ubah = useContext(KonteksSunting)
  const pemisah = b.unit === 'suku_kata' ? '-' : b.unit === 'perkataan' ? ' ' : '\n'
  const jawapan = ubah
    ? <T
        v={b.jawapan.join(pemisah)}
        u={(s) => {
          const x = s.split(b.unit === 'suku_kata' ? /-+/ : b.unit === 'perkataan' ? /\s+/ : /\n+/).map((y) => y.trim()).filter(Boolean)
          return x.length >= 2 ? { jawapan: x, item: kocokDaripada(x) } : {}
        }}
        label="Susunan yang betul"
      />
    : gabungSusun(b.unit, b.jawapan)
  if (b.unit === 'ayat') {
    return (
      <ul className="bk-susun-ayat">
        {b.item.map((x, i) => <li key={i}><span className="bk-petak-kecil">{guru ? <Jwb>{b.jawapan.indexOf(x) + 1}</Jwb> : ''}</span><span>{x}</span></li>)}
        {guru && ubah && <li>{jawapan}</li>}
      </ul>
    )
  }
  return (
    <div className={`bk-susun bk-susun-${b.unit}`}>
      {b.item.map((x, i) => <span key={i} className="bk-petak-teks">{x}</span>)}
      <span className="bk-anak-panah" aria-hidden="true">→</span>
      <span className="bk-jawab-baris">{guru && <Jwb>{jawapan}</Jwb>}</span>
    </div>
  )
}

const PecahSukuKata = ({ b, guru }: Props<'pecah_suku_kata'>) => (
  <div className="bk-pecah">
    <span className="bk-pecah-kata"><T v={b.perkataan} u={(perkataan) => ({ perkataan, jawapan: pecahSukuKata(perkataan) })} label="Perkataan" /></span>
    {b.jawapan.map((s, i) => <span key={i} className="bk-petak">{guru && <Jwb>{s}</Jwb>}</span>)}
  </div>
)

const JawapanPendek = ({ b, guru, baris }: Props<'jawapan_pendek'>) => (
  <>
    <p><T v={b.soalan} u={(soalan) => ({ soalan })} label="Soalan" /></p>
    {guru
      ? <p><Jwb><T v={b.jawapan} u={(jawapan) => ({ jawapan })} label="Contoh jawapan" /></Jwb> <span className="bk-kecil">Kata kunci: {b.kataKunci.join(', ')}</span></p>
      : <Garisan n={baris} />}
  </>
)

const BinaAyat = ({ b, guru, baris }: Props<'bina_ayat'>) => (
  <>
    <p className="bk-tebal"><T v={b.perkataan} u={(perkataan) => ({ perkataan })} label="Perkataan" /></p>
    {guru ? <p><Jwb>Contoh: <T v={b.jawapan} u={(jawapan) => ({ jawapan })} label="Contoh ayat" /></Jwb></p> : <Garisan n={baris} />}
  </>
)

const Senarai = ({ v, medan, label }: { v: string[]; medan: 'panduan' | 'kriteria'; label: string }) => (
  <ul>{v.map((x, i) => <li key={i}><T v={x} u={(s) => ({ [medan]: ganti(v, i, s) })} label={`${label} ${i + 1}`} /></li>)}</ul>
)

const Penulisan = ({ b, guru, baris }: Props<'penulisan'>) => (
  <>
    <p><T v={b.arahan} u={(arahan) => ({ arahan })} label="Arahan" /></p>
    <Senarai v={b.panduan} medan="panduan" label="Panduan" />
    {guru ? <div className="bk-jawapan">Kriteria pemarkahan:<Senarai v={b.kriteria} medan="kriteria" label="Kriteria" /></div> : <Garisan n={baris} />}
  </>
)

const TugasanLisan = ({ b, guru }: Props<'tugasan_lisan'>) => (
  <>
    <p><T v={b.aktiviti} u={(aktiviti) => ({ aktiviti })} label="Aktiviti" /></p>
    <p className="bk-rangsangan"><T v={b.rangsangan} u={(rangsangan) => ({ rangsangan })} label="Rangsangan" /></p>
    {guru && <div className="bk-jawapan">Kriteria pemerhatian:<Senarai v={b.kriteria} medan="kriteria" label="Kriteria" /></div>}
  </>
)

const KOMPONEN: { [K in JenisBlok]: (p: Props<K>) => ReactNode } = {
  petikan: Petikan, dialog: Dialog, puisi: Puisi, kad_imbasan: KadImbasan, nota: Nota, jadual: Jadual, skrip_guru: SkripGuru,
  objektif: Objektif, isi_kosong: IsiKosong, padanan: Padanan, betul_salah: BetulSalah, susun: Susun, pecah_suku_kata: PecahSukuKata,
  jawapan_pendek: JawapanPendek, bina_ayat: BinaAyat, penulisan: Penulisan, tugasan_lisan: TugasanLisan,
}

export interface PropsBlokPaparan {
  blok: Blok
  salinan: Salinan
  /** Nombor soalan. Blok kandungan tiada nombor. */
  no?: number
  /** Bilangan garisan jawapan daripada profil Tahun. */
  baris: number
  onUbah?: (b: Blok) => void
}

export function BlokPaparan({ blok, salinan, no, baris, onUbah }: PropsBlokPaparan) {
  const guru = salinan === 'guru'
  const K = KOMPONEN[blok.jenis] as (p: { b: Blok; guru: boolean; baris: number }) => ReactNode
  const terkini = useRef(blok)
  terkini.current = blok
  const ubah = onUbah && ((p: Partial<Blok>) => onUbah({ ...terkini.current, ...p } as Blok))
  const ralat = onUbah ? ralatBlok(blok) : []
  return (
    <KonteksSunting.Provider value={ubah ?? null}>
      <div className={`bk bk-j-${blok.jenis}`}>
        {no !== undefined && <span className="bk-no">{no}.</span>}
        <div className="bk-isi"><K b={blok} guru={guru} baris={baris} /></div>
        {(blok.markah || guru) && (
          <div className="bk-tepi">
            {guru && <span className="bk-tag">SP {blok.sp.join(', ')}{blok.tp ? ` · TP${blok.tp}` : ''}</span>}
            {blok.markah && <span className="bk-markah">[{blok.markah} markah]</span>}
          </div>
        )}
      </div>
      {ralat.length > 0 && <p className="bk-ralat" role="status">{ralat.join(' ')}</p>}
    </KonteksSunting.Provider>
  )
}
