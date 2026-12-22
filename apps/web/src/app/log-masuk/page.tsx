'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { RUJUKAN_PENUH } from '@bahan/kongsi'
import { DEV_LOGIN, pautanDev, pautanGoogle } from '../../lib/api.ts'
import { useSaya } from '../../lib/kueri.ts'
import { Awan, AwanKaki, Bintang } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { Maskot } from '../../komponen/Maskot.tsx'
import { Logo } from '../../komponen/Rangka.tsx'

/** Laluan relatif sahaja, sama seperti semakan di API. */
const selamat = (k: string | null) => (k && /^\/(?![/\\])[^\s\\]*$/.test(k) ? k : '/')

/** Kod rujukan: `?ruj=` terus, atau yang terbawa dalam `kembali` (pelawat belum log masuk yang dihantar dari /?ruj=KOD). */
function kodRuj(q: URLSearchParams, kembali: string): string | null {
  const k = q.get('ruj') ?? new URL(kembali, 'http://x').searchParams.get('ruj')
  return k && /^[A-Za-z0-9]{4,16}$/.test(k) ? k : null
}

const LogoGoogle = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.8c4.3-4 6.9-9.9 6.9-17.2z" />
    <path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.6 10.8l7.9-6.2z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.6 42.6 14.6 48 24 48z" />
  </svg>
)

function LogMasuk() {
  const q = useSearchParams()
  const kembali = selamat(q.get('kembali'))
  const ruj = kodRuj(q, kembali)
  const saya = useSaya({ tanpaAlih: true })
  const router = useRouter()
  const [emel, setEmel] = useState('cikgu@moe-dl.edu.my')
  useEffect(() => {
    if (saya.data) router.replace(kembali)
  }, [saya.data, kembali, router])

  return (
    <>
      <header className="hero" style={{ paddingBottom: 140 }}>
        <Awan gaya={{ top: 70, left: '4%', opacity: 0.18 }} lebar={160} />
        <Awan gaya={{ top: 400, left: '40%', opacity: 0.14 }} lebar={130} />
        <Bintang gaya={{ top: 180, left: '46%' }} saiz={30} />
        <div className="hero-dalam">
          <Logo putih />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 40, alignItems: 'center', justifyContent: 'space-between', marginTop: 48 }}>
            <div style={{ flex: '1 1 460px', minWidth: 0 }}>
              <h1 style={{ fontSize: 'clamp(36px, 5.5vw, 58px)' }}>Bahan mengajar ikut DSKP, siap dalam seminit.</h1>
              <p className="sub" style={{ maxWidth: 520 }}>
                Pilih SP, dan Cikgu Aiman sediakan lembaran kerja, bahan mengajar, modul atau soalan pentaksiran untuk kelas anda. Percuma untuk guru.
              </p>
              <ul style={{ listStyle: 'none', padding: 0, margin: '24px 0 0', display: 'grid', gap: 12 }}>
                {['Selari dengan SK dan SP dalam DSKP', 'Salinan murid dan guru, lengkap dengan skema', 'Muat turun PDF atau Word, boleh disunting'].map((s) => (
                  <li key={s} style={{ display: 'flex', alignItems: 'center', gap: 12, fontWeight: 800 }}>
                    <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(255,255,255,.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--kuning)' }}><Ikon n="tik" saiz={18} /></span>
                    {s}
                  </li>
                ))}
              </ul>
            </div>
            <div style={{ flex: '0 1 440px', width: '100%', position: 'relative', paddingTop: 150 }}>
              <div style={{ position: 'absolute', top: 0, left: 30, display: 'flex', alignItems: 'flex-start', gap: 0 }}>
                <Maskot pose="melambai" lebar={150} />
                <p className="gelembung" style={{ marginTop: 20, marginLeft: -8, whiteSpace: 'nowrap' }}>Selamat datang, cikgu!</p>
              </div>
              <div className="kad" style={{ position: 'relative', color: 'var(--dakwat)', padding: 36 }}>
                <h2 style={{ fontSize: 30 }}>Log masuk</h2>
                <p className="redup" style={{ margin: '12px 0 20px' }}>
                  Gunakan akaun DELIMa anda (<strong style={{ color: 'var(--dakwat)' }}>@moe-dl.edu.my</strong>) atau akaun Google peribadi.
                </p>
                <a className="btn btn-garis btn-penuh" style={{ minHeight: 60, fontSize: 18, color: 'var(--dakwat)' }} href={pautanGoogle(kembali, ruj)}>
                  <LogoGoogle /> Log masuk dengan Google
                </a>
                {DEV_LOGIN && (
                  <form style={{ marginTop: 14, display: 'grid', gap: 8 }} onSubmit={(e) => { e.preventDefault(); window.location.assign(pautanDev(emel, 'Aina binti Rahman', kembali, ruj)) }}>
                    <label className="kecil redup" htmlFor="emel-dev">Pembangunan sahaja: log masuk tanpa Google</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input id="emel-dev" className="input" type="email" value={emel} onChange={(e) => setEmel(e.target.value)} required />
                      <button className="btn btn-garis" type="submit">Masuk</button>
                    </div>
                  </form>
                )}
                <div style={{ display: 'flex', gap: 12, background: 'var(--lavender)', borderRadius: 16, padding: '14px 18px', marginTop: 18, fontSize: 14 }} className="redup">
                  <span style={{ color: 'var(--biru)' }}><Ikon n="kunci" /></span>
                  <p>Kami hanya guna nama dan e-mel anda. Kami tidak membaca e-mel atau fail Google anda.</p>
                </div>
                <p className="kecil redup" style={{ textAlign: 'center', marginTop: 16 }}>
                  Dengan log masuk, anda bersetuju dengan <Link href="/terma/"><strong>Terma</strong></Link> dan <Link href="/privasi/"><strong>Dasar Privasi</strong></Link>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </header>
      <footer className="kaki" style={{ marginTop: 0, background: 'var(--lavender)' }}>
        <AwanKaki warna="#F4F1FC" />
        <div className="kaki-dalam"><p className="rujukan">{RUJUKAN_PENUH}</p></div>
      </footer>
    </>
  )
}

export default function Halaman() {
  return <Suspense><LogMasuk /></Suspense>
}
