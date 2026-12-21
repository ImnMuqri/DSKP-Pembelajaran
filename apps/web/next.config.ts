import type { NextConfig } from 'next'

const config: NextConfig = {
  // Eksport statik untuk Cloudflare Pages. Id dokumen dibawa dalam query string (/dokumen/?id=).
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@bahan/kongsi', '@bahan/blok'],
  reactStrictMode: true,
  // Lencana pembangunan menutup bar blok pada telefon.
  devIndicators: false,
}

export default config
