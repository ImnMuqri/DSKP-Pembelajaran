import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify, { type FastifyInstance } from 'fastify'
import { ZodError } from 'zod'
import { RalatHttp, type Konteks } from './http.ts'
import { muatPokok } from './kurikulum.ts'
import { bacaSesi, laluanAuth } from './laluan/auth.ts'
import { laluanAdmin } from './laluan/admin.ts'
import { laluanDokumen } from './laluan/dokumen.ts'
import { kandunganLampiran } from './storan.ts'

const JENIS_FAIL: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export async function binaAplikasi(ktx: Konteks, log = false): Promise<FastifyInstance> {
  const app = Fastify({ logger: log, bodyLimit: 2 * 1024 * 1024, trustProxy: true })
  await app.register(cookie, { secret: ktx.konfig.rahsia })
  await app.register(cors, { origin: ktx.konfig.urlWeb, credentials: true, methods: ['GET', 'POST', 'PATCH', 'DELETE'] })

  app.decorateRequest('pengguna', null)
  app.addHook('preHandler', async (req) => {
    req.pengguna = await bacaSesi(ktx, req)
  })

  app.setErrorHandler((e, req, reply) => {
    if (e instanceof RalatHttp) return reply.code(e.status).send({ ralat: e.message, ...e.tambahan })
    if (e instanceof ZodError) {
      return reply.code(400).send({ ralat: e.issues[0]?.message ?? 'Permintaan tidak sah.', butiran: e.issues.map((i) => ({ laluan: i.path.join('.'), mesej: i.message })) })
    }
    const kod = (e as { statusCode?: number }).statusCode
    if (kod && kod >= 400 && kod < 500) return reply.code(kod).send({ ralat: 'Permintaan tidak sah.' })
    req.log.error(e)
    return reply.code(500).send({ ralat: 'Maaf, ada masalah di pelayan. Sila cuba lagi.' })
  })

  app.get('/v1/sihat', async () => ({ ok: true }))

  app.get<{ Params: { subjek: string; tahun: string } }>('/v1/kurikulum/:subjek/:tahun', async (req, reply) => {
    const tahun = Number(req.params.tahun)
    const pokok = Number.isInteger(tahun) ? await muatPokok(ktx.pool, req.params.subjek, tahun) : null
    if (!pokok) throw new RalatHttp(404, 'Kurikulum untuk Tahun ini belum tersedia.')
    reply.header('cache-control', 'public, max-age=3600, stale-while-revalidate=86400')
    return pokok
  })

  app.get('/v1/fail', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>
    const f = q.k && ktx.storan.bacaBertanda ? await ktx.storan.bacaBertanda(q.k, q) : null
    if (!f) throw new RalatHttp(403, 'Pautan muat turun telah tamat. Sila muat turun semula.')
    const ext = f.namaFail.split('.').pop() ?? ''
    return reply.header('content-type', JENIS_FAIL[ext] ?? 'application/octet-stream')
      .header('content-disposition', kandunganLampiran(f.namaFail))
      .header('cache-control', 'private, no-store')
      .send(f.data)
  })

  laluanAuth(app, ktx)
  laluanDokumen(app, ktx)
  laluanAdmin(app, ktx)
  return app
}
