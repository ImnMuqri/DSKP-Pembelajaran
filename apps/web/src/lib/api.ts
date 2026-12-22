export const URL_API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '')
export const DEV_LOGIN = process.env.NEXT_PUBLIC_DEV_LOGIN === '1'

export class RalatApi extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) { super(message) }
}

/** Laluan semasa (path + query) untuk dikembalikan selepas log masuk. */
export const laluanSemasa = () => (typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search)

export function keLogMasuk() {
  if (typeof window === 'undefined' || window.location.pathname.startsWith('/log-masuk')) return
  window.location.assign(`/log-masuk/?kembali=${encodeURIComponent(laluanSemasa())}`)
}

/** Kod rujukan (daripada pautan kongsi /?ruj=KOD) dibawa ke API, yang hanya memakainya bagi akaun yang baharu dicipta. */
export const pautanGoogle = (kembali: string, ruj?: string | null) =>
  `${URL_API}/v1/auth/google?${new URLSearchParams({ kembali, ...(ruj ? { ruj } : {}) })}`
export const pautanDev = (emel: string, nama: string, kembali: string, ruj?: string | null) =>
  `${URL_API}/v1/auth/dev?${new URLSearchParams({ emel, nama, kembali, ...(ruj ? { ruj } : {}) })}`

interface Opsyen { kaedah?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; badan?: unknown; isyarat?: AbortSignal; tanpaAlih?: boolean }

/**
 * Panggilan API dengan kuki sesi. Sesi tamat menghantar guru ke Log masuk dan kembali ke halaman ini selepas itu.
 * Ralat rangkaian dibiarkan sebagai TypeError supaya pemanggil boleh mengenal pasti luar talian.
 */
export async function api<T>(laluan: string, o: Opsyen = {}): Promise<T> {
  const r = await fetch(URL_API + laluan, {
    method: o.kaedah ?? (o.badan === undefined ? 'GET' : 'POST'),
    credentials: 'include',
    headers: o.badan === undefined ? undefined : { 'content-type': 'application/json' },
    body: o.badan === undefined ? undefined : JSON.stringify(o.badan),
    signal: o.isyarat,
  })
  if (r.status === 204) return undefined as T
  const data = (await r.json().catch(() => ({}))) as Record<string, unknown>
  if (!r.ok) {
    if (r.status === 401 && !o.tanpaAlih) keLogMasuk()
    throw new RalatApi(r.status, typeof data.ralat === 'string' ? data.ralat : 'Maaf, ada masalah. Sila cuba lagi.', data)
  }
  return data as T
}

/** Mesej mesra untuk sebarang ralat. */
export function mesejRalat(e: unknown): string {
  if (e instanceof RalatApi) return e.message
  if (e instanceof TypeError) return 'Tiada sambungan internet. Semak sambungan dan cuba lagi.'
  return 'Maaf, ada masalah. Sila cuba lagi.'
}
