'use client'
import { useMemo, useState } from 'react'
import {
  ARAS, BIL_SOALAN, FORMAT, HAD_SP, HAD_TEMA_MODUL, JENIS, KEMAHIRAN, LABEL_ARAS, LABEL_BLOK, LABEL_FORMAT, LABEL_JENIS, LATIHAN_SETEMA,
  SENARAI_KEMAHIRAN, SUBJENIS, TAHUN_TERSEDIA, formatTersedia, soalanDibenarkan, subjenisTersedia,
  type PokokKurikulum, type SkKurikulum,
} from '@bahan/kongsi'
import { spDisyorkan, type Wizard } from '../../lib/wizard.ts'
import { IKON_JENIS, Ikon } from '../Ikon.tsx'
import { HURAIAN_JENIS } from '../KadDokumen.tsx'
import { Tip } from '../Maskot.tsx'
import { Pelangkah, Suis, WARNA_TEMA } from './Bahagian.tsx'

type Ubah = (p: Partial<Omit<Wizard, 'langkah'>>) => void
const Tanda = () => <span className="tanda" aria-hidden="true"><Ikon n="tik" saiz={16} tebal={3} /></span>
const Tik = () => <span className="tik" aria-hidden="true"><Ikon n="tik" saiz={16} tebal={3} /></span>

export function LangkahJenis({ w, ubah }: { w: Wizard; ubah: Ubah }) {
  return (
    <>
      <Tip><strong>Nak mula dengan apa, cikgu?</strong> Pilih jenis bahan. Langkah seterusnya akan berubah ikut pilihan ini.</Tip>
      <div className="grid grid-2" role="radiogroup" aria-label="Jenis bahan" style={{ marginTop: 24 }}>
        {JENIS.map((j) => (
          <button key={j} type="button" role="radio" aria-checked={w.jenis === j} className={`kad-pilih j-${j}`} onClick={() => ubah({ jenis: j })}>
            <Tanda />
            <span className="ikon-jenis"><Ikon n={IKON_JENIS[j]} saiz={26} /></span>
            <h3 style={{ fontSize: 24 }}>{LABEL_JENIS[j]}</h3>
            <p className="redup" style={{ marginTop: 10 }}>{HURAIAN_JENIS[j].panjang}</p>
            <span className="contoh"><strong>Contoh:</strong> {HURAIAN_JENIS[j].contoh}</span>
          </button>
        ))}
      </div>
    </>
  )
}

export function LangkahAsas({ w, ubah, pokok, dariProfil }: { w: Wizard; ubah: Ubah; pokok: PokokKurikulum | undefined; dariProfil: boolean }) {
  const modul = w.jenis === 'modul_latihan'
  const togolTema = (t: string) => {
    if (!modul) return ubah({ tema: [t] })
    if (w.tema.includes(t)) return ubah({ tema: w.tema.filter((x) => x !== t) })
    if (w.tema.length < HAD_TEMA_MODUL) ubah({ tema: [...w.tema, t] })
  }
  return (
    <>
      {dariProfil && <Tip><strong>Tahun sudah diisi dari profil cikgu.</strong> Tukar jika cikgu mengajar kelas lain hari ini.</Tip>}
      <section className="kad" style={{ marginTop: dariProfil ? 20 : 0 }} aria-labelledby="l-tahun">
        <h2 id="l-tahun">2 · Tahun</h2>
        <p className="redup">Tahun 4 hingga 6 akan ditambah selepas ini.</p>
        <div className="cip-baris" role="radiogroup" aria-labelledby="l-tahun" style={{ marginTop: 18 }}>
          {[1, 2, 3, 4, 5, 6].map((t) => {
            const ada = (TAHUN_TERSEDIA as readonly number[]).includes(t)
            return (
              <button key={t} type="button" role="radio" className="cip" aria-checked={w.tahun === t} disabled={!ada} onClick={() => ubah({ tahun: t })}>
                <Tik />Tahun {t}{!ada && <span className="akan-datang">Akan datang</span>}
              </button>
            )
          })}
        </div>
      </section>
      <section className="kad" aria-labelledby="l-tema">
        <h2 id="l-tema">3 · Tema</h2>
        <p className="redup">
          {modul ? `Modul boleh merangkumi 1 hingga ${HAD_TEMA_MODUL} tema. Setiap tema bermula di muka surat baharu.` : 'Tema menentukan konteks petikan, perkataan dan contoh dalam bahan.'}
        </p>
        {!w.tahun ? <p className="notis" style={{ marginTop: 18 }}>Pilih Tahun dahulu.</p> : !pokok ? (
          <div className="grid grid-3" style={{ marginTop: 18 }}>{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="tulang" style={{ height: 76 }} />)}</div>
        ) : (
          <div className="grid grid-3" role={modul ? 'group' : 'radiogroup'} aria-labelledby="l-tema" style={{ marginTop: 18, gap: 14 }}>
            {pokok.tema.map((t, i) => (
              <button key={t.nama} type="button" role={modul ? 'checkbox' : 'radio'} aria-checked={w.tema.includes(t.nama)} className="kad-pilih tema-kad"
                disabled={modul && !w.tema.includes(t.nama) && w.tema.length >= HAD_TEMA_MODUL} onClick={() => togolTema(t.nama)}>
                <span className="tema-warna" style={{ background: WARNA_TEMA[i % WARNA_TEMA.length] }} aria-hidden="true" />
                <span style={{ fontFamily: 'var(--tajuk)', fontWeight: 600, fontSize: 19, lineHeight: 1.2, paddingRight: 28 }}>{t.nama}</span>
                <Tanda />
              </button>
            ))}
          </div>
        )}
      </section>
      <section className="kad" aria-labelledby="l-kemahiran">
        <h2 id="l-kemahiran">4 · Kemahiran</h2>
        <p className="redup">Hanya jenis latihan yang sesuai dengan kemahiran ini akan digunakan.</p>
        <div className="cip-baris" role="radiogroup" aria-labelledby="l-kemahiran" style={{ marginTop: 18 }}>
          {SENARAI_KEMAHIRAN.map((k) => (
            <button key={k} type="button" role="radio" className="cip" aria-checked={w.kemahiran === k} onClick={() => ubah({ kemahiran: k })} style={{ paddingLeft: 10 }}>
              <span className="nombor-bulat" aria-hidden="true">{k}</span>{KEMAHIRAN[k]}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}

function padan(s: string, cari: string) {
  return s.toLowerCase().includes(cari.toLowerCase())
}

export function LangkahSp({ w, ubah, pokok }: { w: Wizard; ubah: Ubah; pokok: PokokKurikulum | undefined }) {
  const [cari, setCari] = useState('')
  const [semua, setSemua] = useState(false)
  const [buka, setBuka] = useState<Record<string, boolean>>({})
  const had = w.jenis ? HAD_SP[w.jenis].maks : 3
  const disyor = useMemo(() => (pokok ? spDisyorkan(pokok, w.tema) : new Set<string>()), [pokok, w.tema])
  const skKemahiran = useMemo(() => pokok?.sk.filter((sk) => sk.kemahiran === w.kemahiran) ?? [], [pokok, w.kemahiran])
  const adaDisyor = skKemahiran.some((sk) => sk.sp.some((s) => disyor.has(s.kod)))
  const tunjukSemua = semua || !adaDisyor || cari.trim() !== ''
  const sk: SkKurikulum[] = skKemahiran
    .map((x) => ({
      ...x,
      sp: x.sp.filter((s) => (tunjukSemua || disyor.has(s.kod) || w.sp.includes(s.kod)) && (!cari.trim() || padan(s.kod, cari.trim()) || padan(s.pernyataan, cari.trim()))),
    }))
    .filter((x) => x.sp.length > 0)
  const terbuka = (x: SkKurikulum, i: number) => buka[x.kod] ?? (cari.trim() !== '' || i === 0 || x.sp.some((s) => w.sp.includes(s.kod)))
  const togol = (kod: string) => {
    if (w.sp.includes(kod)) ubah({ sp: w.sp.filter((s) => s !== kod) })
    else if (w.sp.length < had) ubah({ sp: [...w.sp, kod] })
  }
  const tema = w.tema.join(', ')
  const kemahiran = w.kemahiran ? KEMAHIRAN[w.kemahiran] : ''

  return (
    <section className="kad" aria-labelledby="l-sp">
      <h2 id="l-sp">Pilih Standard Pembelajaran</h2>
      <p className="redup" style={{ marginTop: 6 }}>
        Pilih 1 hingga {had} SP. {tunjukSemua ? `Semua SP ${kemahiran} Tahun ${w.tahun} ditunjukkan.` : `Hanya SP yang sesuai dengan tema ${tema} dan kemahiran ${kemahiran} ditunjukkan.`}
      </p>
      <div style={{ margin: '20px 0' }}>
        <Tip>
          <strong>Tip Cikgu Aiman:</strong>{' '}
          {adaDisyor
            ? <>SP bertanda <strong style={{ color: 'var(--hijau)' }}>Disyorkan</strong> paling sesuai dengan tema ini. Pilih 1 atau 2 untuk bahan yang padat.</>
            : <>Tiada SP {kemahiran} yang dipetakan khusus kepada tema {tema}, jadi semua SP ditunjukkan.</>}
        </Tip>
      </div>
      <div className="carian">
        <Ikon n="cari" saiz={18} />
        <input className="input" type="search" placeholder="Cari SP atau kod, cth. 2.1.1" aria-label="Cari SP" value={cari} onChange={(e) => setCari(e.target.value)} />
      </div>
      {w.sp.length >= had && <p className="notis" role="status" style={{ marginTop: 14 }}>Had {had} SP dicapai. Buang satu untuk memilih yang lain.</p>}
      <div style={{ marginTop: 18 }}>
        {!pokok ? [0, 1].map((i) => <div key={i} className="tulang" style={{ height: 120, marginBottom: 14 }} />) : sk.length === 0 ? (
          <p className="notis">Tiada SP sepadan dengan &ldquo;{cari}&rdquo;.</p>
        ) : sk.map((x, i) => {
          const b = terbuka(x, i)
          return (
            <div className="sk" key={x.kod}>
              <h3 style={{ margin: 0 }}>
                <button type="button" className="sk-kepala" aria-expanded={b} aria-controls={`sk-${x.kod}`} onClick={() => setBuka({ ...buka, [x.kod]: !b })}>
                  <span className="sk-kod">SK {x.kod}</span>{x.tajuk}<Ikon n={b ? 'naik' : 'turun'} />
                </button>
              </h3>
              {b && (
                <div className="sk-isi" id={`sk-${x.kod}`} role="group" aria-label={`SP bagi SK ${x.kod}`}>
                  {x.sp.map((s) => {
                    const pilih = w.sp.includes(s.kod)
                    return (
                      <button key={s.kod} type="button" role="checkbox" aria-checked={pilih} className="sp-baris" disabled={!pilih && w.sp.length >= had} onClick={() => togol(s.kod)}>
                        <span className="kotak-semak" aria-hidden="true">{pilih && <Ikon n="tik" saiz={16} tebal={3} />}</span>
                        <span>
                          <span className="sp-kod">{s.kod}</span>
                          {disyor.has(s.kod) && <span className="disyorkan">Disyorkan untuk tema</span>}
                          <span style={{ display: 'block', marginTop: 4 }}>{s.pernyataan}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {adaDisyor && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18, fontWeight: 800, color: 'var(--kelabu)', minHeight: 44 }}>
          <input type="checkbox" checked={semua} onChange={(e) => setSemua(e.target.checked)} style={{ width: 20, height: 20 }} />
          Tunjuk semua SP {kemahiran} Tahun {w.tahun}
        </label>
      )}
    </section>
  )
}

const SOALAN_MUAT: Record<number, string> = { 1: '8 hingga 12', 2: '10 hingga 14', 3: '12 hingga 16' }

export function LangkahPilihan({ w, ubah }: { w: Wizard; ubah: Ubah }) {
  if (!w.jenis || !w.kemahiran || !w.tahun) return null
  const k = w.kemahiran, t = w.tahun
  switch (w.jenis) {
    case 'lembaran_kerja': {
      const boleh = soalanDibenarkan(k, t)
      const togol = (l: (typeof boleh)[number]) =>
        ubah({ latihan: w.latihan.includes(l) ? w.latihan.filter((x) => x !== l) : w.latihan.length < 3 ? [...w.latihan, l] : w.latihan })
      return (
        <>
          <Tip><strong>Hampir siap, cikgu!</strong> Untuk Tahun {t}, {SOALAN_MUAT[t] ?? '8 hingga 12'} soalan muat dalam satu atau dua muka surat.</Tip>
          <section className="kad" style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div><h2 style={{ fontSize: 24 }}>Bilangan soalan</h2><p className="redup">Antara {BIL_SOALAN.min} hingga {BIL_SOALAN.maks}.</p></div>
            <Pelangkah label="Bilangan soalan" nilai={w.bilSoalan} min={BIL_SOALAN.min} maks={BIL_SOALAN.maks} ubah={(n) => ubah({ bilSoalan: n })} />
          </section>
          <section className="kad" aria-labelledby="l-aras">
            <h2 id="l-aras" style={{ fontSize: 24 }}>Aras kesukaran</h2>
            <div className="grid grid-3" role="radiogroup" aria-labelledby="l-aras" style={{ marginTop: 18, gap: 14 }}>
              {ARAS.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={w.aras === a} className="kad-pilih" style={{ padding: 18 }} onClick={() => ubah({ aras: a })}>
                  <Tanda />
                  <h3 style={{ fontSize: 20 }}>{LABEL_ARAS[a].label}</h3>
                  <p className="kecil redup" style={{ marginTop: 6 }}>{LABEL_ARAS[a].huraian}</p>
                </button>
              ))}
            </div>
          </section>
          <section className="kad" aria-labelledby="l-latihan">
            <h2 id="l-latihan" style={{ fontSize: 24 }}>Jenis latihan</h2>
            <p className="redup">Hanya yang sesuai untuk {KEMAHIRAN[k]}, Tahun {t}. Pilih sendiri (hingga 3) atau biar Cikgu Aiman pilih.</p>
            <div className="cip-baris" role="group" aria-labelledby="l-latihan" style={{ marginTop: 18 }}>
              <button type="button" className="cip" aria-pressed={w.latihan.length === 0} onClick={() => ubah({ latihan: [] })}><Tik />Biar Cikgu Aiman pilih</button>
              {boleh.map((l) => (
                <button key={l} type="button" className="cip" aria-pressed={w.latihan.includes(l)} disabled={!w.latihan.includes(l) && w.latihan.length >= 3} onClick={() => togol(l)}>
                  <Tik />{LABEL_BLOK[l]}
                </button>
              ))}
            </div>
          </section>
          <section className="kad">
            <Suis label="Sertakan skema jawapan" huraian="Dalam salinan guru sahaja." aktif={w.skema} ubah={(skema) => ubah({ skema })} />
            <Suis label="Ruang nama dan kelas" huraian="Di bahagian atas lembaran." aktif={w.kepala} ubah={(kepala) => ubah({ kepala })} />
          </section>
        </>
      )
    }
    case 'bahan_mengajar': {
      const ada = subjenisTersedia(k, t)
      return (
        <>
          <Tip><strong>Hampir siap, cikgu!</strong> Pilih bentuk bahan. Hanya yang sesuai untuk {KEMAHIRAN[k]}, Tahun {t} boleh dipilih.</Tip>
          <section className="kad" style={{ marginTop: 20 }} aria-labelledby="l-subjenis">
            <h2 id="l-subjenis" style={{ fontSize: 24 }}>Jenis bahan mengajar</h2>
            <div className="grid grid-2" role="radiogroup" aria-labelledby="l-subjenis" style={{ marginTop: 18, gap: 14 }}>
              {(Object.keys(SUBJENIS) as (keyof typeof SUBJENIS)[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={w.subjenis === s} disabled={!ada.includes(s)} className="kad-pilih" style={{ padding: 18, opacity: ada.includes(s) ? 1 : 0.5 }} onClick={() => ubah({ subjenis: s })}>
                  <Tanda />
                  <h3 style={{ fontSize: 20 }}>{SUBJENIS[s].label}</h3>
                  <p className="kecil redup" style={{ marginTop: 6 }}>{ada.includes(s) ? SUBJENIS[s].huraian : `Untuk ${SUBJENIS[s].kemahiran.map((x) => KEMAHIRAN[x]).join(' atau ')}${s === 'kad_imbasan' ? ', Tahun 1 dan 2' : ''}.`}</p>
                </button>
              ))}
            </div>
          </section>
        </>
      )
    }
    case 'modul_latihan':
      return (
        <>
          <Tip><strong>Hampir siap, cikgu!</strong> Setiap tema dalam modul bermula dengan nota ringkas, diikuti latihan.</Tip>
          <section className="kad" style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div><h2 style={{ fontSize: 24 }}>Latihan setiap tema</h2><p className="redup">{LATIHAN_SETEMA.min} atau {LATIHAN_SETEMA.maks} latihan bagi setiap tema.</p></div>
            <Pelangkah label="Latihan setiap tema" nilai={w.latihanSetema} min={LATIHAN_SETEMA.min} maks={LATIHAN_SETEMA.maks} ubah={(n) => ubah({ latihanSetema: n })} />
          </section>
          <section className="kad">
            <Suis label="Kulit hadapan" huraian="Tajuk modul, Tahun, tema dan senarai SP." aktif={w.kulit} ubah={(kulit) => ubah({ kulit })} />
          </section>
        </>
      )
    case 'soalan_pentaksiran': {
      const format = formatTersedia(k, t)
      const togolTp = (n: number) => {
        const tp = w.tp.includes(n) ? w.tp.filter((x) => x !== n) : [...w.tp, n].sort()
        if (tp.length) ubah({ tp, bilSoalan: Math.max(w.bilSoalan, tp.length) })
      }
      return (
        <>
          <Tip><strong>Hampir siap, cikgu!</strong> Setiap soalan ditandakan dengan TP sasarannya, dan jadual TP disertakan dalam salinan guru.</Tip>
          <section className="kad" style={{ marginTop: 20 }} aria-labelledby="l-tp">
            <h2 id="l-tp" style={{ fontSize: 24 }}>Tahap penguasaan sasaran</h2>
            <p className="redup">Pilih satu atau lebih.</p>
            <div className="cip-baris" role="group" aria-labelledby="l-tp" style={{ marginTop: 18 }}>
              {[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className="cip" aria-pressed={w.tp.includes(n)} onClick={() => togolTp(n)}><Tik />TP{n}</button>)}
            </div>
          </section>
          <section className="kad" aria-labelledby="l-format">
            <h2 id="l-format" style={{ fontSize: 24 }}>Format</h2>
            <div className="cip-baris" role="radiogroup" aria-labelledby="l-format" style={{ marginTop: 18 }}>
              {FORMAT.map((f) => (
                <button key={f} type="button" role="radio" className="cip" aria-checked={w.format === f} disabled={!format.includes(f)} onClick={() => ubah({ format: f })}>
                  <Tik />{LABEL_FORMAT[f]}
                </button>
              ))}
            </div>
            {format.length < FORMAT.length && <p className="kecil redup" style={{ marginTop: 10 }}>Sesetengah format tiada untuk {KEMAHIRAN[k]} kerana jenis soalannya tidak sesuai.</p>}
          </section>
          <section className="kad" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div><h2 style={{ fontSize: 24 }}>Bilangan soalan</h2><p className="redup">Antara {Math.max(BIL_SOALAN.min, w.tp.length)} hingga {BIL_SOALAN.maks}.</p></div>
            <Pelangkah label="Bilangan soalan" nilai={w.bilSoalan} min={Math.max(BIL_SOALAN.min, w.tp.length)} maks={BIL_SOALAN.maks} ubah={(n) => ubah({ bilSoalan: n })} />
          </section>
        </>
      )
    }
  }
}
