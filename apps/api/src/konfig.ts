/** Settings from environment variables. Every default suits local development. */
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
  // An empty value in .env means "not set".
  const env: Record<string, string | undefined> = Object.fromEntries(Object.entries(persekitaran).filter(([, v]) => v !== ''))
  const produksi = env.NODE_ENV === 'production'
  const nombor = (k: string, lalai: number) => {
    const n = Number(env[k] ?? lalai)
    if (!Number.isFinite(n) || n < 0) throw new Error(`${k} tidak sah`)
    return n
  }
  const rahsia = env.SESSION_SECRET ?? (produksi ? '' : 'rahsia-pembangunan-tempatan')
  if (rahsia.length < 16) throw new Error('SESSION_SECRET must be at least 16 characters')
  return {
    pangkalan: env.DATABASE_URL ?? 'mysql://root:root@127.0.0.1:3307/bahancikgu',
    port: nombor('PORT', 4000),
    urlWeb: env.WEB_URL ?? 'http://localhost:3000',
    urlApi: env.API_URL ?? 'http://localhost:4000',
    produksi,
    devLogin: !produksi && env.DEV_LOGIN === '1',
    google: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? { id: env.GOOGLE_CLIENT_ID, rahsia: env.GOOGLE_CLIENT_SECRET } : null,
    rahsia,
    hadHarian: nombor('DAILY_LIMIT', 15),
    hadBlok: nombor('BLOCK_REGEN_LIMIT', 40),
    cookieSameSite: env.COOKIE_SAMESITE === 'none' ? 'none' : 'lax',
    storan: env.R2_BUCKET
      ? { jenis: 'r2', akaun: env.R2_ACCOUNT_ID ?? '', kunci: env.R2_ACCESS_KEY_ID ?? '', rahsiaKunci: env.R2_SECRET_ACCESS_KEY ?? '', baldi: env.R2_BUCKET }
      : { jenis: 'tempatan', folder: env.STORAGE_DIR ?? 'storan' },
    anthropic: env.ANTHROPIC_API_KEY
      ? { kunci: env.ANTHROPIC_API_KEY, model: env.WRITER_MODEL ?? 'claude-sonnet-5-5', modelSemak: env.VERIFIER_MODEL ?? 'claude-haiku-5-5' }
      : null,
    serentak: { jana: nombor('GENERATE_CONCURRENCY', 3), eksport: nombor('EXPORT_CONCURRENCY', 2) },
  }
}
