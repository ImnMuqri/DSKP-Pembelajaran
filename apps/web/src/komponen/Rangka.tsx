'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { RUJUKAN_PENUH, type Pengguna } from '@bahan/kongsi'
import { RalatApi, mesejRalat } from '../lib/api.ts'
import { useSaya } from '../lib/kueri.ts'
import { AwanKaki, Gelombang } from './Hiasan.tsx'
import { Ikon, type NamaIkon } from './Ikon.tsx'
import { LabelJadual } from './LabelJadual.tsx'
import { RalatAiman } from './Maskot.tsx'

type Aktif = 'utama' | 'jana' | 'pustaka' | 'profil' | 'admin' | null

const KonteksSesi = createContext<Pengguna | null>(null)
/** Pengguna yang log masuk. Hanya digunakan di dalam <Rangka>. */
export function useSesi(): Pengguna {
  const p = useContext(KonteksSesi)
  if (!p) throw new Error('useSesi di luar Rangka')
  return p
}

const PAUTAN: { href: string; label: string; aktif: Aktif; ikon: NamaIkon }[] = [
  { href: '/', label: 'Utama', aktif: 'utama', ikon: 'rumah' },
  { href: '/jana/', label: 'Jana', aktif: 'jana', ikon: 'tambah' },
  { href: '/pustaka/', label: 'Pustaka', aktif: 'pustaka', ikon: 'buku' },
]

export const awalNama = (nama: string) => nama.replace(/^(cikgu|cg\.?)\s+/i, '').trim().charAt(0).toUpperCase() || 'C'
/** "Aina binti Rahman" → "Cikgu Aina". */
export const panggilan = (nama: string) => `Cikgu ${nama.replace(/^(cikgu|cg\.?)\s+/i, '').trim().split(/\s+/)[0] ?? ''}`.trim()

export function Logo({ putih }: { putih?: boolean }) {
  return (
    <Link href="/" className="logo" style={putih ? { color: '#fff' } : undefined}>
      <span className="logo-ikon"><Ikon n="logo" /></span>
      Bahan Cikgu
    </Link>
  )
}

function Nav({ aktif, saya }: { aktif: Aktif; saya: Pengguna }) {
  return (
    <>
      <nav className="nav" aria-label="Utama">
        <Logo />
        <div className="nav-pautan">
          {PAUTAN.map((p) => <Link key={p.href} href={p.href} aria-current={aktif === p.aktif ? 'page' : undefined}>{p.label}</Link>)}
          {saya.peranan === 'admin' && <Link href="/admin/" aria-current={aktif === 'admin' ? 'page' : undefined}>Admin</Link>}
        </div>
        <Link href="/profil/" className="nav-profil" aria-label={`Profil, ${panggilan(saya.nama)}`} aria-current={aktif === 'profil' ? 'page' : undefined}>
          <span className="avatar" aria-hidden="true">{awalNama(saya.nama)}</span>
          <span className="nama">{panggilan(saya.nama)}</span>
        </Link>
      </nav>
      <nav className="nav-bawah" aria-label="Navigasi bawah">
        {[
          ...PAUTAN,
          ...(saya.peranan === 'admin' ? [{ href: '/admin/', label: 'Admin', aktif: 'admin' as Aktif, ikon: 'kunci' as NamaIkon }] : []),
          { href: '/profil/', label: 'Profil', aktif: 'profil' as Aktif, ikon: 'pengguna' as NamaIkon },
        ].map((p) => (
          <Link key={p.href} href={p.href} aria-current={aktif === p.aktif ? 'page' : undefined}><Ikon n={p.ikon} saiz={22} />{p.label}</Link>
        ))}
      </nav>
    </>
  )
}

export function Kaki() {
  return (
    <footer className="kaki">
      <AwanKaki />
      <div className="kaki-dalam">
        <strong style={{ fontFamily: 'var(--tajuk)', fontSize: 20 }}>Bahan Cikgu</strong>
        <p className="rujukan">{RUJUKAN_PENUH}</p>
      </div>
    </footer>
  )
}

/** Rangka halaman: jalur biru dengan nav, gelombang, isi, kaki. Juga pengawal sesi dan onboarding. */
export function Rangka({ aktif, hero, children, admin, tanpaKaki, tanpaOnboarding }: {
  aktif: Aktif; hero?: ReactNode; children: ReactNode; admin?: boolean; tanpaKaki?: boolean; tanpaOnboarding?: boolean
}) {
  const saya = useSaya()
  const router = useRouter()
  const perluOnboarding = saya.data && !saya.data.sudahOnboarding && !tanpaOnboarding
  useEffect(() => {
    if (perluOnboarding) router.replace('/onboarding/')
  }, [perluOnboarding, router])

  if (saya.isPending || perluOnboarding || (saya.error instanceof RalatApi && saya.error.status === 401)) return <RangkaTulang />
  if (saya.error || !saya.data) {
    return <main className="isi" style={{ paddingTop: 40 }}><RalatAiman mesej={mesejRalat(saya.error)} cubaLagi={() => saya.refetch()} /></main>
  }
  return (
    <KonteksSesi.Provider value={saya.data}>
      <header className="hero">
        <div className="hero-dalam">
          <Nav aktif={aktif} saya={saya.data} />
          {hero}
        </div>
        <Gelombang />
      </header>
      <main id="isi">
        {admin && saya.data.peranan !== 'admin'
          ? <div className="isi"><RalatAiman mesej="Halaman ini untuk admin sahaja." /></div>
          : children}
      </main>
      {!tanpaKaki && <Kaki />}
      {aktif === 'admin' && <LabelJadual />}
    </KonteksSesi.Provider>
  )
}

export function RangkaTulang() {
  return (
    <div aria-busy="true" aria-label="Memuatkan">
      <div className="hero" style={{ minHeight: 280 }}>
        <div className="hero-dalam">
          <div className="nav" style={{ minHeight: 60 }} />
        </div>
        <Gelombang />
      </div>
      <div className="isi">
        <div className="grid grid-3">
          {[0, 1, 2].map((i) => <div key={i} className="tulang" style={{ height: 160 }} />)}
        </div>
      </div>
    </div>
  )
}
