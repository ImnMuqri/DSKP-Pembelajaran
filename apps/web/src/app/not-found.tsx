import Link from 'next/link'
import { RalatAiman } from '../komponen/Maskot.tsx'

export default function TidakDijumpai() {
  return (
    <main className="isi" style={{ paddingTop: 40, display: 'grid', gap: 16, justifyItems: 'start' }}>
      <RalatAiman mesej="Halaman ini tidak dijumpai." />
      <Link className="btn btn-garis" href="/">Ke Utama</Link>
    </main>
  )
}
