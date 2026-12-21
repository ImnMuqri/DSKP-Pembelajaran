import type { Jenis } from '@bahan/kongsi'

const LAKARAN = {
  logo: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" /><path d="M8 7h8M8 11h5" /></>,
  tambah: <path d="M12 5v14M5 12h14" />,
  tik: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  kanan: <path d="M5 12h14M13 6l6 6-6 6" />,
  kiri: <path d="M15 18l-6-6 6-6" />,
  atas: <path d="M12 19V5M6 11l6-6 6 6" />,
  bawah: <path d="M12 5v14M6 13l6 6 6-6" />,
  pensel: <><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></>,
  ulang: <><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 4v5h-5" /></>,
  padam: <><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></>,
  muatTurun: <><path d="M12 4v11M7 10l5 5 5-5" /><path d="M5 20h14" /></>,
  lagi: <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>,
  cari: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  lembaran: <><path d="M6 3h12v18H6z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  skrin: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  buku: <><path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z" /><path d="M12 6v14" /></>,
  semak: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 12l2.5 2.5L16 9.5" /></>,
  sukaAtas: <><path d="M7 10v10H4V10z" /><path d="M7 10l4-7c1.5 0 2.5 1 2.2 2.6L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 6.8A2 2 0 0 1 17.8 20H7" /></>,
  sukaBawah: <><path d="M7 14V4H4v10z" /><path d="M7 14l4 7c1.5 0 2.5-1 2.2-2.6L12.6 15H19a2 2 0 0 0 2-2.3l-1.2-6.8A2 2 0 0 0 17.8 4H7" /></>,
  kunci: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  turun: <path d="M6 9l6 6 6-6" />,
  naik: <path d="M6 15l6-6 6 6" />,
  rumah: <><path d="M4 11l8-7 8 7" /><path d="M6 10v10h12V10" /></>,
  pengguna: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></>,
  tutup: <path d="M6 6l12 12M18 6L6 18" />,
  amaran: <><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></>,
  salin: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>,
  bendera: <><path d="M5 21V4" /><path d="M5 4h12l-2 4 2 4H5" /></>,
  keluar: <><path d="M15 4h4v16h-4" /><path d="M10 8l-4 4 4 4M6 12h10" /></>,
  awanPutus: <><path d="M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9a4.5 4.5 0 0 0 1 9z" /><path d="M4 4l16 16" /></>,
  muatNaik: <><path d="M12 16V5M7 10l5-5 5 5" /><path d="M5 20h14" /></>,
} as const

export type NamaIkon = keyof typeof LAKARAN

export function Ikon({ n, saiz = 20, tebal = 2.2 }: { n: NamaIkon; saiz?: number; tebal?: number }) {
  return (
    <svg aria-hidden="true" width={saiz} height={saiz} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={tebal} strokeLinecap="round" strokeLinejoin="round">
      {LAKARAN[n]}
    </svg>
  )
}

export const IKON_JENIS: Record<Jenis, NamaIkon> = {
  lembaran_kerja: 'lembaran', bahan_mengajar: 'skrin', modul_latihan: 'buku', soalan_pentaksiran: 'semak',
}
