import type { NextConfig } from 'next'

const config: NextConfig = {
  // Eksport statik, dihidangkan oleh Caddy di Railway (apps/web/Dockerfile). Id dokumen dibawa dalam query string (/dokumen/?id=).
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@bahan/kongsi', '@bahan/blok'],
  reactStrictMode: true,
  // Lencana pembangunan menutup bar blok pada telefon.
  devIndicators: false,
}

export default config
