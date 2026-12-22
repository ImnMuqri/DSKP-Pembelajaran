import { createHash, randomBytes, randomInt } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Pengguna } from '@bahan/kongsi'
import { json, laksana, satu } from '../db/pangkalan.ts'
import { RalatHttp, type Konteks, type PenggunaSesi } from '../http.ts'
import { gunaHariIni } from '../kuota.ts'
import { bakiSet, sediaPercuma } from '../lejar.ts'
import { ringkasanPelan, statusAkaun } from '../bayar/akaun.ts'

const HARI_SESI = 30
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

/** Hanya laluan relatif dalam aplikasi web, supaya pautan log masuk tidak boleh dialih ke laman lain. */
export const kembaliSelamat = (k: unknown) => (typeof k === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(k) && k.length < 300 ? k : '/')

export async function bacaSesi(ktx: Konteks, req: FastifyRequest): Promise<PenggunaSesi | null> {
  const token = req.cookies.sesi
  if (!token || token.length > 100) return null
  const b = await satu(ktx.pool, `SELECT p.id, p.nama, p.emel, p.sekolah, p.tahun, p.peranan, p.onboarding_pada FROM sesi s
    JOIN pengguna p ON p.id = s.pengguna_id WHERE s.token_hash=? AND s.tamat_pada > NOW(3)`, [hashToken(token)])
  return b ? { ...(b as PenggunaSesi), tahun: json(b.tahun) } : null
}

export function perluSesi(req: FastifyRequest): PenggunaSesi {
  if (!req.pengguna) throw new RalatHttp(401, 'Sila log masuk semula.')
  return req.pengguna
}
export function perluAdmin(req: FastifyRequest): PenggunaSesi {
  const p = perluSesi(req)
  if (p.peranan !== 'admin') throw new RalatHttp(403, 'Untuk admin sahaja.')
  return p
}

export async function profil(ktx: Konteks, p: PenggunaSesi): Promise<Pengguna> {
  const kini = new Date()
  const { guna } = await gunaHariIni(ktx.pool, p.id)
  const [baki, { berbayar, langganan }, rujukan] = await Promise.all([
    bakiSet(ktx.pool, p.id, kini),
    statusAkaun(ktx.pool, p.id, kini),
    satu(ktx.pool, 'SELECT kod_rujukan FROM pengguna WHERE id=?', [p.id]),
  ])
  const elaun = langganan?.elaun_seterusnya
  baki.elaunSeterusnya = elaun && new Date(elaun).getTime() > kini.getTime() ? new Date(elaun).toISOString() : null
  baki.blok.berbayar = berbayar
  return {
    id: p.id, nama: p.nama, emel: p.emel, sekolah: p.sekolah, tahun: p.tahun, peranan: p.peranan,
    sudahOnboarding: p.onboarding_pada !== null,
    baki,
    pelan: langganan ? ringkasanPelan(langganan) : null,
    kodRujukan: rujukan?.kod_rujukan ?? '',
    hadHarian: { had: ktx.konfig.hadHarian, guna },
  }
}

/** Tiada 0/O/1/I/L supaya kod mudah disebut dan ditaip. */
const ABJAD_RUJUKAN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const kodRujukanBaharu = () => Array.from({ length: 8 }, () => ABJAD_RUJUKAN[randomInt(ABJAD_RUJUKAN.length)]).join('')

async function tetapkanKodRujukan(ktx: Konteks, penggunaId: number) {
  for (let i = 0; i < 5; i++) {
    try {
      await laksana(ktx.pool, 'UPDATE pengguna SET kod_rujukan=? WHERE id=? AND kod_rujukan IS NULL', [kodRujukanBaharu(), penggunaId])
      return
    } catch (e) {
      if ((e as { code?: string })?.code !== 'ER_DUP_ENTRY') throw e
    }
  }
  throw new Error('Kod rujukan tidak dapat dijana')
}

/** Kod rujukan daripada pautan kongsi; bentuk yang tidak sah diabaikan. */
const kodRuj = (k: unknown) => (typeof k === 'string' && /^[A-Za-z0-9]{4,16}$/.test(k) ? k.toUpperCase() : null)

async function ciptaSesi(ktx: Konteks, reply: FastifyReply, google: { id: string; emel: string; nama: string }, ruj: string | null = null) {
  // Perujuk hanya direkod pada INSERT pertama akaun baharu (bukan dalam UPDATE), dan tidak pernah pada diri sendiri:
  // akaun baharu belum mempunyai kod, dan akaun sedia ada menyentuh klausa UPDATE sahaja.
  const perujuk = ruj ? await satu(ktx.pool, 'SELECT id FROM pengguna WHERE kod_rujukan=?', [ruj]) : undefined
  await laksana(ktx.pool, `INSERT INTO pengguna (google_id, emel, nama, tahun, dirujuk_oleh) VALUES (?,?,?, JSON_ARRAY(), ?)
    ON DUPLICATE KEY UPDATE emel=VALUES(emel)`, [google.id, google.emel, google.nama.slice(0, 120), perujuk?.id ?? null])
  const p = (await satu(ktx.pool, 'SELECT id, kod_rujukan FROM pengguna WHERE google_id=?', [google.id]))!
  // Kedua-duanya selamat diulang pada setiap log masuk: pemberian percuma berkunci sekali seumur akaun.
  await sediaPercuma(ktx.pool, p.id)
  if (!p.kod_rujukan) await tetapkanKodRujukan(ktx, p.id)
  const token = randomBytes(32).toString('base64url')
  await laksana(ktx.pool, 'INSERT INTO sesi (token_hash, pengguna_id, tamat_pada) VALUES (?,?, NOW(3) + INTERVAL ? DAY)', [hashToken(token), p.id, HARI_SESI])
  await laksana(ktx.pool, 'DELETE FROM sesi WHERE pengguna_id=? AND tamat_pada < NOW(3)', [p.id])
  reply.setCookie('sesi', token, {
    path: '/', httpOnly: true, secure: ktx.konfig.produksi, sameSite: ktx.konfig.cookieSameSite, maxAge: HARI_SESI * 86400,
  })
}

export function laluanAuth(app: FastifyInstance, ktx: Konteks) {
  const { konfig } = ktx
  const pautanBalik = `${konfig.urlApi}/v1/auth/google/callback`

  app.get('/v1/auth/google', async (req, reply) => {
    if (!konfig.google) throw new RalatHttp(503, 'Log masuk Google belum disediakan.')
    const state = randomBytes(18).toString('base64url')
    const kembali = kembaliSelamat((req.query as Record<string, unknown>).kembali)
    const ruj = kodRuj((req.query as Record<string, unknown>).ruj) ?? ''
    reply.setCookie('oauth', `${state}|${ruj}|${kembali}`, {
      path: '/v1/auth', httpOnly: true, secure: konfig.produksi, sameSite: 'lax', maxAge: 600, signed: true,
    })
    const q = new URLSearchParams({
      client_id: konfig.google.id, redirect_uri: pautanBalik, response_type: 'code',
      scope: 'openid email profile', state, prompt: 'select_account',
    })
    return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`)
  })

  app.get('/v1/auth/google/callback', async (req, reply) => {
    if (!konfig.google) throw new RalatHttp(503, 'Log masuk Google belum disediakan.')
    const q = z.object({ code: z.string().min(1).max(2000), state: z.string().min(1).max(100) }).safeParse(req.query)
    const kuki = req.unsignCookie(req.cookies.oauth ?? '')
    reply.clearCookie('oauth', { path: '/v1/auth' })
    // state|ruj|kembali: kembali ialah yang terakhir dan boleh mengandungi '|'.
    const [state, ruj, ...baki] = kuki.valid && kuki.value ? kuki.value.split('|') : []
    const kembali = baki.join('|')
    if (!q.success || !state || state !== q.data.state) throw new RalatHttp(400, 'Log masuk tamat tempoh. Sila cuba lagi.')

    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: q.data.code, client_id: konfig.google.id, client_secret: konfig.google.rahsia,
        redirect_uri: pautanBalik, grant_type: 'authorization_code',
      }),
    })
    if (!token.ok) throw new RalatHttp(400, 'Log masuk Google gagal. Sila cuba lagi.')
    const { access_token } = (await token.json()) as { access_token?: string }
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${access_token}` } })
    const u = (await info.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string }
    if (!info.ok || !u.sub || !u.email || !u.email_verified) throw new RalatHttp(400, 'Akaun Google tidak dapat disahkan.')
    await ciptaSesi(ktx, reply, { id: u.sub, emel: u.email, nama: u.name || u.email.split('@')[0]! }, kodRuj(ruj))
    return reply.redirect(`${konfig.urlWeb}${kembaliSelamat(kembali)}`)
  })

  if (konfig.devLogin && !konfig.produksi) {
    app.get('/v1/auth/dev', async (req, reply) => {
      const q = z.object({ emel: z.email(), nama: z.string().min(1).max(120).default('Cikgu Pembangun'), kembali: z.string().optional(), ruj: z.string().optional() }).parse(req.query)
      await ciptaSesi(ktx, reply, { id: `dev:${q.emel}`, emel: q.emel, nama: q.nama }, kodRuj(q.ruj))
      return reply.redirect(`${konfig.urlWeb}${kembaliSelamat(q.kembali)}`)
    })
  }

  app.get('/v1/auth/me', async (req) => profil(ktx, perluSesi(req)))

  app.post('/v1/auth/logout', async (req, reply) => {
    const token = req.cookies.sesi
    if (token) await laksana(ktx.pool, 'DELETE FROM sesi WHERE token_hash=?', [hashToken(token)])
    reply.clearCookie('sesi', { path: '/' })
    return reply.code(204).send()
  })

  const SkemaProfil = z.object({
    nama: z.string().trim().min(1).max(120).optional(),
    sekolah: z.string().trim().max(160).nullable().optional(),
    tahun: z.array(z.number().int().min(1).max(6)).max(6).optional(),
    onboarding: z.literal(true).optional(),
  }).strict()

  app.patch('/v1/me', async (req) => {
    const p = perluSesi(req)
    const b = SkemaProfil.parse(req.body ?? {})
    const tahun = b.tahun ? [...new Set(b.tahun)].sort() : undefined
    await laksana(ktx.pool, `UPDATE pengguna SET nama=COALESCE(?, nama), sekolah=IF(?, ?, sekolah), tahun=COALESCE(?, tahun),
      onboarding_pada=IF(? AND onboarding_pada IS NULL, NOW(3), onboarding_pada) WHERE id=?`, [
      b.nama ?? null, b.sekolah !== undefined, b.sekolah || null, tahun ? JSON.stringify(tahun) : null, Boolean(b.onboarding), p.id,
    ])
    const baharu = (await bacaSesi(ktx, req))!
    return profil(ktx, baharu)
  })
}
