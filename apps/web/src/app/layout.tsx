import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { CSS_CETAK, CSS_SUNTING } from '@bahan/blok/css'
import '@fontsource/fredoka/500.css'
import '@fontsource/fredoka/600.css'
import '@fontsource/fredoka/700.css'
import '@fontsource/nunito/400.css'
import '@fontsource/nunito/600.css'
import '@fontsource/nunito/700.css'
import '@fontsource/nunito/800.css'
import '@fontsource/andika/400.css'
import '@fontsource/andika/700.css'
import '@fontsource/andika/400-italic.css'
import '@fontsource/andika/700-italic.css'
import './globals.css'
import { Penyedia } from '../komponen/Penyedia.tsx'

export const metadata: Metadata = {
  title: 'Bahan Cikgu',
  description: 'Bahan mengajar ikut DSKP, siap dalam seminit.',
  icons: { icon: '/maskot/aiman-avatar.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#3B32C8' }

export default function Akar({ children }: { children: ReactNode }) {
  return (
    // Laman dalam BM untuk guru BM: terjemahan pelayar akan mengubah kandungan lembaran dalam penyunting dan pratonton.
    <html lang="ms" translate="no">
      <head>
        <meta name="google" content="notranslate" />
        {/* Gaya cetakan yang sama dengan pemapar PDF, supaya pratonton sepadan dengan cetakan. */}
        <style dangerouslySetInnerHTML={{ __html: CSS_CETAK + CSS_SUNTING }} />
      </head>
      <body>
        <Penyedia>{children}</Penyedia>
      </body>
    </html>
  )
}
