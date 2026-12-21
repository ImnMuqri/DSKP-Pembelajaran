import type { CSSProperties } from 'react'

export const Awan = ({ gaya, lebar = 140 }: { gaya: CSSProperties; lebar?: number }) => (
  <svg className="hiasan" aria-hidden="true" width={lebar} height={lebar / 2} viewBox="0 0 140 70" style={gaya}>
    <circle cx="30" cy="45" r="25" fill="#fff" /><circle cx="65" cy="30" r="30" fill="#fff" /><circle cx="105" cy="45" r="25" fill="#fff" />
    <rect x="30" y="45" width="75" height="25" fill="#fff" />
  </svg>
)

export const Bintang = ({ gaya, saiz = 24, warna = '#FFC94A' }: { gaya: CSSProperties; saiz?: number; warna?: string }) => (
  <svg className="hiasan" aria-hidden="true" width={saiz} height={saiz} viewBox="0 0 24 24" style={gaya}>
    <path d="M12 2l2.4 7.2H22l-6 4.6 2.3 7.2L12 16.6 5.7 21l2.3-7.2-6-4.6h7.6z" fill={warna} />
  </svg>
)

export const Gelombang = () => (
  <svg className="gelombang" aria-hidden="true" viewBox="0 0 1440 80" preserveAspectRatio="none">
    <path d="M0 40 C 120 80, 240 0, 360 40 S 600 80, 720 40 S 960 0, 1080 40 S 1320 80, 1440 40 L1440 80 L0 80 Z" fill="#F4F1FC" />
  </svg>
)

export const AwanKaki = ({ warna = '#FFFFFF' }: { warna?: string }) => (
  <svg className="kaki-awan" aria-hidden="true" viewBox="0 0 1440 90" preserveAspectRatio="none">
    <path d="M0 60 Q 60 10 140 40 Q 200 0 280 35 Q 360 -5 440 40 Q 520 5 600 38 Q 690 0 770 40 Q 850 5 930 38 Q 1010 0 1090 40 Q 1170 5 1250 38 Q 1340 0 1440 40 L1440 90 L0 90 Z" fill={warna} />
  </svg>
)
