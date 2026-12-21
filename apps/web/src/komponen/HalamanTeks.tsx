import type { ReactNode } from 'react'
import { Gelombang } from './Hiasan.tsx'
import { Kaki, Logo } from './Rangka.tsx'

/** Halaman teks awam (Terma, Dasar Privasi) yang boleh dibaca tanpa log masuk. */
export function HalamanTeks({ tajuk, bahagian }: { tajuk: string; bahagian: { tajuk: string; isi: ReactNode }[] }) {
  return (
    <>
      <header className="hero">
        <div className="hero-dalam" style={{ maxWidth: 872 }}>
          <Logo putih />
          <h1 style={{ marginTop: 28 }}>{tajuk}</h1>
        </div>
        <Gelombang />
      </header>
      <main className="isi isi-sempit">
        <div className="kad" style={{ display: 'grid', gap: 22 }}>
          {bahagian.map((b) => (
            <section key={b.tajuk}>
              <h2 style={{ fontSize: 20, marginBottom: 6 }}>{b.tajuk}</h2>
              {b.isi}
            </section>
          ))}
        </div>
      </main>
      <Kaki />
    </>
  )
}
