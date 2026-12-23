import { constants, createSign, generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { RalatCaj, chip } from '../src/bayar/chip.ts'
import { pintuPalsu } from '../src/bayar/palsu.ts'
import { bacaKonfig } from '../src/konfig.ts'

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const kunciAwam = publicKey.export({ type: 'spki', format: 'pem' }) as string

function tiruan(balas: unknown, status = 200) {
  const panggilan: { url: string; init: RequestInit }[] = []
  const f = (async (url: string, init: RequestInit) => {
    panggilan.push({ url: String(url), init })
    return new Response(JSON.stringify(balas), { status })
  }) as unknown as typeof fetch
  return { f, panggilan }
}
const k = { brandId: 'brand-1', rahsia: 'sk_test', kunciAwam }
const arg = { rujukan: 'B1', amaunSen: 1490, emel: 'a@b.my', produk: 'Cikgu Plus', simpanKad: false, urlBerjaya: 'http://w/ok', urlGagal: 'http://w/gagal', urlPanggilan: 'http://a/cb' }

const argCaj = { rujukan: 'R1', amaunSen: 1490, produk: 'Cikgu Plus', emel: 'a@b.my', urlPanggilan: 'http://a/cb' }

describe('chip', () => {
  it('ciptaBelian menghantar amaun dalam sen dan force_recurring hanya jika simpanKad', async () => {
    const t = tiruan({ id: 'p1', checkout_url: 'https://chip/p1' })
    const p = chip(k, t.f)
    expect(await p.ciptaBelian(arg)).toEqual({ id: 'p1', urlBayar: 'https://chip/p1' })
    const b1 = JSON.parse(t.panggilan[0]!.init.body as string)
    expect(b1.purchase.products[0]).toMatchObject({ name: 'Cikgu Plus', price: 1490 })
    expect(b1).toMatchObject({ brand_id: 'brand-1', reference: 'B1', client: { email: 'a@b.my' }, success_redirect: 'http://w/ok', failure_redirect: 'http://w/gagal', success_callback: 'http://a/cb' })
    expect(b1.force_recurring).toBe(false)
    expect((t.panggilan[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer sk_test')
    await p.ciptaBelian({ ...arg, simpanKad: true })
    expect(JSON.parse(t.panggilan[1]!.init.body as string).force_recurring).toBe(true)
  })
  it('dapatBelian memetakan status, amaun dan kad', async () => {
    const t = tiruan({ id: 'p1', status: 'paid', reference: 'B1', purchase: { total: 1490 }, payment: { amount: 1490 }, is_recurring_token: true, transaction_data: { payment_method: 'visa', extra: { masked_pan: '411111******4242', expiry_month: 4, expiry_year: 29 } } })
    const b = await chip(k, t.f).dapatBelian('p1')
    expect(b).toEqual({ id: 'p1', status: 'paid', amaunSen: 1490, rujukan: 'B1', kaedah: 'visa', tokenBerulang: true, kadAkhir4: '4242', kadTamat: '04/29' })
    expect(t.panggilan[0]!.url).toBe('https://gate.chip-in.asia/api/v1/purchases/p1/')
  })
  function tiruanCaj(gagalCaj?: () => Response | Promise<Response>) {
    const panggilan: { url: string; method: string; body?: any }[] = []
    const f = (async (url: string, init: RequestInit) => {
      panggilan.push({ url: String(url), method: init.method!, body: init.body ? JSON.parse(init.body as string) : undefined })
      if (String(url).endsWith('/charge/')) return gagalCaj ? gagalCaj() : new Response(JSON.stringify({ id: 'p2', status: 'paid', reference: 'R1', purchase: { total: 1490 }, transaction_data: {} }))
      return new Response(JSON.stringify({ id: 'p2' }))
    }) as unknown as typeof fetch
    return { f, panggilan }
  }
  it('caj mencipta belian baharu dengan url panggilan lalu mengenakan caj dengan token', async () => {
    const t = tiruanCaj()
    const b = await chip(k, t.f).caj('tok', argCaj)
    expect(b).toMatchObject({ id: 'p2', status: 'paid', amaunSen: 1490 })
    expect(t.panggilan).toHaveLength(2)
    expect(t.panggilan[0]!.body).toMatchObject({ client: { email: 'a@b.my' }, reference: 'R1', success_callback: 'http://a/cb' })
    expect(t.panggilan[0]!.body.force_recurring).toBeUndefined()
    expect(t.panggilan[1]).toMatchObject({ url: 'https://gate.chip-in.asia/api/v1/purchases/p2/charge/', body: { recurring_token: 'tok' } })
  })
  it('caj yang gagal selepas belian dicipta melontar RalatCaj dengan id belian', async () => {
    const t = tiruanCaj(() => { throw new Error('timeout') })
    const e = await chip(k, t.f).caj('tok', argCaj).catch((x) => x)
    expect(e).toBeInstanceOf(RalatCaj)
    expect(e.idBelian).toBe('p2')
    expect(e.tokenTidakSah).toBe(false)
  })
  it('caj menonjolkan invalid_recurring_token', async () => {
    const t = tiruanCaj(() => new Response(JSON.stringify({ __all__: [{ code: 'invalid_recurring_token', message: 'x' }] }), { status: 400 }))
    const e = await chip(k, t.f).caj('tok', argCaj).catch((x) => x)
    expect(e).toBeInstanceOf(RalatCaj)
    expect(e.idBelian).toBe('p2')
    expect(e.tokenTidakSah).toBe(true)
  })
  it('melontar mesej CHIP bila bukan 2xx', async () => {
    const t = tiruan({ __all__: [{ code: 'invalid_recurring_token', message: 'bad token' }] }, 400)
    await expect(chip(k, t.f).dapatBelian('x')).rejects.toThrow(/400/)
  })
  it('sahkanPanggilan menerima tandatangan sah dan menolak badan yang diubah', () => {
    const badan = Buffer.from('{"id":"p1","status":"paid"}')
    const sig = createSign('RSA-SHA256').update(badan).sign({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, 'base64')
    const p = chip(k)
    expect(p.sahkanPanggilan(badan, sig)).toBe(true)
    expect(p.sahkanPanggilan(Buffer.from('{"id":"p1","status":"paid "}'), sig)).toBe(false)
    expect(p.sahkanPanggilan(badan, undefined)).toBe(false)
    expect(p.sahkanPanggilan(badan, 'bukan-base64!!')).toBe(false)
  })
})

describe('pintuPalsu', () => {
  it('token berulang hanya selepas ditanda dibayar', async () => {
    const p = pintuPalsu('http://api')
    const { id, urlBayar } = await p.ciptaBelian({ ...arg, simpanKad: true })
    expect(urlBayar).toBe(`http://api/v1/bayar/palsu/${id}`)
    expect(await p.dapatBelian(id)).toMatchObject({ status: 'created', tokenBerulang: false })
    await expect(p.caj(id, { rujukan: 'R', amaunSen: 1, produk: 'x', emel: 'a@b.my', urlPanggilan: 'u' })).rejects.toBeInstanceOf(RalatCaj)
    p.tanda(id, 'paid')
    expect(await p.dapatBelian(id)).toMatchObject({ status: 'paid', amaunSen: 1490, rujukan: 'B1', tokenBerulang: true, kadAkhir4: '4242' })
    expect((await p.caj(id, { ...argCaj })).status).toBe('paid')
  })
  it('tanpa simpanKad tiada token', async () => {
    const p = pintuPalsu('http://api')
    const { id } = await p.ciptaBelian(arg)
    p.tanda(id, 'paid')
    expect((await p.dapatBelian(id)).tokenBerulang).toBe(false)
  })
  it('gagalkanCajSeterusnya gagal sekali sahaja dengan id belian', async () => {
    const p = pintuPalsu('http://api')
    const { id } = await p.ciptaBelian({ ...arg, simpanKad: true })
    p.tanda(id, 'paid')
    p.gagalkanCajSeterusnya('invalid_recurring_token')
    const e = await p.caj(id, argCaj).catch((x) => x)
    expect(e).toBeInstanceOf(RalatCaj)
    expect(e.tokenTidakSah).toBe(true)
    expect(typeof e.idBelian).toBe('string')
    expect((await p.dapatBelian(e.idBelian)).status).toBe('error')
    expect((await p.caj(id, argCaj)).status).toBe('paid')
  })
})

describe('konfig pembayaran', () => {
  it('konfig produksi tanpa kunci CHIP gagal bermula', () => {
    const asas = { NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: 'x'.repeat(32), CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: kunciAwam, RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '123', R2_ACCOUNT_ID: 'akaun', R2_ACCESS_KEY_ID: 'i', R2_SECRET_ACCESS_KEY: 'r', R2_BUCKET: 'baldi' }
    expect(bacaKonfig(asas).chip).toEqual({ brandId: 'b', rahsia: 's', kunciAwam })
    for (const nama of ['CHIP_BRAND_ID', 'CHIP_SECRET_KEY', 'CHIP_PUBLIC_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'BUSINESS_NAME', 'BUSINESS_SSM', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) {
      expect(() => bacaKonfig({ ...asas, [nama]: '' })).toThrow(nama)
    }
  })
  it('CHIP_PUBLIC_KEY yang rosak: produksi enggan bermula; dalam .env satu baris dengan \\n diterima', () => {
    const asas = { NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: 'x'.repeat(32), CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '123', R2_ACCOUNT_ID: 'akaun', R2_ACCESS_KEY_ID: 'i', R2_SECRET_ACCESS_KEY: 'r', R2_BUCKET: 'baldi' }
    for (const rosak of ['k', 'bukan kunci', kunciAwam.slice(0, 120)]) {
      expect(() => bacaKonfig({ ...asas, CHIP_PUBLIC_KEY: rosak })).toThrow('CHIP_PUBLIC_KEY')
    }
    expect(bacaKonfig({ ...asas, CHIP_PUBLIC_KEY: kunciAwam.replace(/\n/g, '\\n') }).chip!.kunciAwam).toBe(kunciAwam)
    // Di luar produksi konfig tidak melontar; pintu CHIP melaporkannya (ujian seterusnya).
    expect(bacaKonfig({ NODE_ENV: 'test', CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: 'k' }).chip).not.toBeNull()
  })
  it('kunci awam rosak di luar produksi: ralat dilog semasa bermula dan pada setiap panggilan balik, bukan tolakan senyap', () => {
    const ralat: unknown[][] = []
    const log = { error: (...a: unknown[]) => void ralat.push(a) }
    const p = chip({ ...k, kunciAwam: 'bukan kunci' }, fetch, log)
    expect(ralat).toHaveLength(1)
    expect(JSON.stringify(ralat[0])).toContain('CHIP_PUBLIC_KEY')
    const badan = Buffer.from('{"id":"p1"}')
    const sig = createSign('RSA-SHA256').update(badan).sign({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, 'base64')
    expect(p.sahkanPanggilan(badan, sig)).toBe(false)
    expect(ralat).toHaveLength(2)
    expect(JSON.stringify(ralat[1])).toContain('CHIP_PUBLIC_KEY')
    // Kunci yang sah tidak melog apa-apa.
    const sah = chip(k, fetch, log)
    expect(sah.sahkanPanggilan(badan, sig)).toBe(true)
    expect(ralat).toHaveLength(2)
  })
  it('di luar produksi tanpa kunci: chip dan resend null, perniagaan ada pemegang tempat', () => {
    const c = bacaKonfig({ NODE_ENV: 'test' })
    expect(c.chip).toBeNull()
    expect(c.resend).toBeNull()
    expect(c.perniagaan.nama.length).toBeGreaterThan(0)
    expect(c.serentak.emel).toBe(2)
  })
})
