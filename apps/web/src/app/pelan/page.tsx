'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** E-mel memaut ke /pelan; Pelan saya ialah bahagian di Profil. */
export default function Halaman() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/profil/#pelan')
  }, [router])
  return <p className="sr" role="status">Membawa ke Pelan saya…</p>
}
