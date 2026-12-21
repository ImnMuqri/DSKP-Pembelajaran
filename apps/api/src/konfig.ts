/** Tetapan daripada pemboleh ubah persekitaran. Semua nilai lalai sesuai untuk pembangunan tempatan. */
export interface Konfig {
  pangkalan: string
  port: number
  urlWeb: string
  urlApi: string
  produksi: boolean
  /** Laluan log masuk pembangunan. Tidak pernah aktif dalam produksi. */
  devLogin: boolean
  google: { id: string; rahsia: string } | null
  /** Untuk menandatangani pautan fail tempatan dan keadaan OAuth. */
  rahsia: string
  hadHarian: number
  hadBlok: number
  cookieSameSite: 'lax' | 'none'
  storan:
    | { jenis: 'tempatan'; folder: string }
    | { jenis: 'r2'; akaun: string; kunci: string; rahsiaKunci: string; baldi: string }
  anthropic: { kunci: string; model: string; modelSemak: string } | null
  /** Bilangan kerja serentak setiap pekerja, ikut lorong. */
  serentak: { jana: number; eksport: number }
}

export function bacaKonfig(persekitaran: NodeJS.ProcessEnv = process.env): Konfig {
  // Nilai kosong dalam .env bermaksud "tidak ditetapkan".
  const env: Record<string, string | undefined> = Object.fromEntries(Object.entries(persekitaran).filter(([, v]) => v !== ''))
  const produksi = env.NODE_ENV === 'production'
  const nombor = (k: string, lalai: number) => {
    const n = Number(env[k] ?? lalai)
    if (!Number.isFinite(n) || n < 0) throw new Error(`${k} tidak sah`)
    return n
  }
  const rahsia = env.RAHSIA_SESI ?? (produksi ? '' : 'rahsia-pembangunan-tempatan')
  if (rahsia.length < 16) throw new Error('RAHSIA_SESI mesti sekurang-kurangnya 16 aksara')
  return {
    pangkalan: env.DATABASE_URL ?? 'mysql://root:root@127.0.0.1:3307/bahancikgu',
    port: nombor('PORT', 4000),
    urlWeb: env.URL_WEB ?? 'http://localhost:3000',
    urlApi: env.URL_API ?? 'http://localhost:4000',
    produksi,
    devLogin: !produksi && env.DEV_LOGIN === '1',
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { id: env.GOOGLE_CLIENT_ID, rahsia: env.GOOGLE_CLIENT_SECRET } : null,
    rahsia,
    hadHarian: nombor('HAD_HARIAN', 10),
    hadBlok: nombor('HAD_BLOK', 40),
    cookieSameSite: env.COOKIE_SAMESITE === 'none' ? 'none' : 'lax',
    storan: env.R2_BUCKET
      ? { jenis: 'r2', akaun: env.R2_ACCOUNT_ID ?? '', kunci: env.R2_ACCESS_KEY_ID ?? '', rahsiaKunci: env.R2_SECRET_ACCESS_KEY ?? '', baldi: env.R2_BUCKET }
      : { jenis: 'tempatan', folder: env.FOLDER_STORAN ?? 'storan' },
    anthropic: env.ANTHROPIC_API_KEY
      ? { kunci: env.ANTHROPIC_API_KEY, model: env.MODEL_PENULIS ?? 'claude-opus-5-5', modelSemak: env.MODEL_PENYEMAK ?? 'claude-opus-5-5' }
      : null,
    serentak: { jana: nombor('SERENTAK_JANA', 3), eksport: nombor('SERENTAK_EKSPORT', 2) },
  }
}
