'use client'
import { useState } from 'react'
import { mesejRalat } from '../../lib/api.ts'
import { useRujukan } from '../../lib/kueri.ts'
import { Awan, Bintang } from '../../komponen/Hiasan.tsx'
import { Ikon } from '../../komponen/Ikon.tsx'
import { Maskot, RalatAiman } from '../../komponen/Maskot.tsx'
import { Rangka } from '../../komponen/Rangka.tsx'

function Hero() {
  return (
    <>
      <Awan gaya={{ top: 70, right: '5%', opacity: 0.14 }} lebar={150} />
      <Bintang gaya={{ top: 130, left: '48%' }} saiz={26} />
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16, marginTop: 36 }}>
        <div>
          <h1>Ajak rakan, dua-dua dapat untung</h1>
          <p className="sub" style={{ maxWidth: 460 }}>Setiap rakan yang daftar beri anda dan dia +1 set percuma.</p>
        </div>
        <Maskot pose="ibu-jari" lebar={110} gaya={{ flex: 'none' }} hiasan />
      </div>
    </>
  )
}

function Ajak() {
  const q = useRujukan()
  const [disalin, setDisalin] = useState(false)
  if (q.error) return <div className="isi isi-sempit"><RalatAiman mesej={mesejRalat(q.error)} cubaLagi={() => q.refetch()} /></div>
  if (!q.data) return <div className="isi isi-sempit"><div className="tulang" style={{ height: 220 }} aria-busy="true" aria-label="Memuatkan" /></div>
  const { kod, pautan, sertai, bonus } = q.data
  // Kod mungkin belum ada pada akaun lama; ia dijana pada log masuk seterusnya.
  if (!kod) {
    return <div className="isi isi-sempit"><RalatAiman mesej="Kod rujukan anda sedang disediakan. Cuba lagi sebentar." cubaLagi={() => q.refetch()} /></div>
  }
  const mesej = `Cikgu, cuba Bahan Cikgu: jana bahan mengajar ikut DSKP dalam seminit. Daftar dengan pautan saya dan kita dapat +1 set percuma: ${pautan}`

  async function salin() {
    try {
      await navigator.clipboard.writeText(pautan)
      setDisalin(true)
      setTimeout(() => setDisalin(false), 2500)
    } catch {
      document.querySelector<HTMLInputElement>('#pautan-ajak')?.select()
    }
  }

  return (
    <div className="isi isi-sempit tindanan">
      <section className="kad" aria-labelledby="pautan-tajuk">
        <h2 id="pautan-tajuk" style={{ fontSize: 20 }}>Pautan anda</h2>
        <div className="ajak-kotak" style={{ margin: '12px 0' }}>
          <input id="pautan-ajak" className="input" readOnly value={pautan} aria-label="Pautan rujukan" onFocus={(e) => e.currentTarget.select()} />
          <button className="btn btn-utama btn-kecil" onClick={() => void salin()}><Ikon n="salin" saiz={18} />{disalin ? 'Disalin' : 'Salin'}</button>
        </div>
        <span className="sr" role="status">{disalin ? 'Pautan disalin.' : ''}</span>
        <a className="btn btn-whatsapp btn-penuh" href={`https://wa.me/?text=${encodeURIComponent(mesej)}`} target="_blank" rel="noopener noreferrer">Kongsi di WhatsApp</a>
      </section>
      <div className="grid grid-2">
        <div className="kad"><p className="ajak-nombor">{sertai}</p><p><strong>rakan sudah sertai</strong></p></div>
        <div className="kad" style={{ marginTop: 0 }}><p className="ajak-nombor" style={{ color: 'var(--hijau)' }}>+{bonus}</p><p><strong>set percuma diperoleh</strong></p></div>
      </div>
      <section className="kad" aria-labelledby="cara">
        <h2 id="cara" style={{ fontSize: 22 }}>Cara ia berfungsi</h2>
        <ol className="ajak-langkah">
          <li><b>1</b>Kongsi pautan anda dengan rakan guru atau ibu bapa.</li>
          <li><b>2</b>Rakan daftar dan jana bahan pertama mereka.</li>
          <li><b>3</b>Anda dan rakan masing-masing dapat +1 set percuma.</li>
        </ol>
        <p className="kecil redup" style={{ marginTop: 16 }}>Set bonus tidak luput dan digunakan selepas kuota bulanan. Sehingga 20 set bonus sebulan.</p>
      </section>
    </div>
  )
}

export default function Halaman() {
  return <Rangka aktif={null} hero={<Hero />}><Ajak /></Rangka>
}
