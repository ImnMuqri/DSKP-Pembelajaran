import { kunciAwamSah } from './bayar/chip.ts'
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
  /** RM bagi USD 1, untuk memaparkan kos AI kepada admin. */
  kadarMyr: number
  /** Bilangan kerja serentak setiap pekerja, ikut lorong. */
  serentak: { jana: number; eksport: number; emel: number }
  /** CHIP. Null tanpa kunci: pintu palsu digunakan (bukan dalam produksi). */
  chip: { brandId: string; rahsia: string; kunciAwam: string } | null
  /** Resend untuk e-mel. Null tanpa kunci. */
  resend: { kunci: string; dari: string } | null
  /** Butiran perniagaan untuk resit. */
  perniagaan: { nama: string; ssm: string }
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
  if (produksi) {
    for (const n of ['CHIP_BRAND_ID', 'CHIP_SECRET_KEY', 'CHIP_PUBLIC_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'BUSINESS_NAME', 'BUSINESS_SSM']) {
      if (!env[n]) throw new Error(`${n} is required in production`)
    }
  }
  const kunciAwamChip = env.CHIP_PUBLIC_KEY?.replace(/\\n/g, '\n')
  // Kunci rosak menolak setiap panggilan balik, jadi setiap bayaran diambil tanpa dipenuhi: enggan bermula dalam produksi.
  if (produksi && kunciAwamChip && !kunciAwamSah(kunciAwamChip)) {
    throw new Error('CHIP_PUBLIC_KEY is not a valid PEM public key (use the output of CHIP GET /public_key/)')
  }
  // API dan pekerja berjalan pada mesin berasingan tanpa cakera bersama: fail eksport mesti dalam R2.
  if (produksi) {
    for (const nama of ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
      if (!env[nama]) throw new Error(`${nama} is required in production (exports must be in R2, shared by the API and worker)`)
    }
  }
  // Tanpa garis miring di hujung: urlApi membina pautan balik Google, urlWeb ialah asal CORS (mesti padan tepat).
  const url = (nama: string, lalai: string) => {
    const nilai = (env[nama] ?? (produksi ? '' : lalai)).trim().replace(/\/+$/, '')
    if (produksi && !/^https:\/\/[^/]+$/.test(nilai)) throw new Error(`${nama} must be the public https address, e.g. https://example.up.railway.app`)
    return nilai
  }
  const urlWeb = url('WEB_URL', 'http://localhost:3000')
  const urlApi = url('API_URL', 'http://localhost:4000')
  return {
    pangkalan: env.DATABASE_URL ?? 'mysql://root:root@127.0.0.1:3307/bahancikgu',
    port: nombor('PORT', 4000),
    urlWeb,
    urlApi,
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
    kadarMyr: nombor('USD_MYR_RATE', 4.16),
    serentak: { jana: nombor('GENERATE_CONCURRENCY', 3), eksport: nombor('EXPORT_CONCURRENCY', 2), emel: nombor('EMAIL_CONCURRENCY', 2) },
    chip: env.CHIP_BRAND_ID && env.CHIP_SECRET_KEY && env.CHIP_PUBLIC_KEY ? { brandId: env.CHIP_BRAND_ID, rahsia: env.CHIP_SECRET_KEY, kunciAwam: kunciAwamChip! } : null,
    resend: env.RESEND_API_KEY && env.EMAIL_FROM ? { kunci: env.RESEND_API_KEY, dari: env.EMAIL_FROM } : null,
    perniagaan: { nama: env.BUSINESS_NAME ?? 'Bahan Cikgu (pembangunan)', ssm: env.BUSINESS_SSM ?? '000000-X' },
  }
}
