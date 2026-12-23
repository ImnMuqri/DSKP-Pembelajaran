import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bacaKonfig } from '../src/konfig.ts'

const BALDI = { R2_ACCOUNT_ID: 'akaun', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'rahsia', R2_BUCKET: 'baldi-x' }

describe('bacaKonfig', () => {
  it('works with .env.example copied as it is', () => {
    const env = parseEnv(readFileSync(new URL('../.env.example', import.meta.url), 'utf8')) as NodeJS.ProcessEnv
    const k = bacaKonfig(env)
    expect(k.devLogin).toBe(true)
    expect(k.anthropic).toBeNull()
  })
  it('treats an empty value as not set', () => {
    expect(bacaKonfig({ DAILY_LIMIT: '' }).hadHarian).toBe(15)
  })
  it('still demands a real secret in production, with no dev sign-in', () => {
    expect(() => bacaKonfig({ NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: '' })).toThrow('SESSION_SECRET')
    expect(bacaKonfig({ NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: 'x'.repeat(32), DEV_LOGIN: '1', CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string, RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '1', ...BALDI }).devLogin).toBe(false)
  })
  it('reads the R2 variables', () => {
    expect(bacaKonfig(BALDI).storan).toEqual({ jenis: 'r2', akaun: 'akaun', kunci: 'id', rahsiaKunci: 'rahsia', baldi: 'baldi-x' })
  })
  it('uses local storage only outside production', () => {
    expect(bacaKonfig({}).storan).toMatchObject({ jenis: 'tempatan' })
    const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string
    const prod = { NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: 'x'.repeat(32), CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: pem, RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '1' }
    expect(() => bacaKonfig(prod)).toThrow('R2_')
    expect(bacaKonfig({ ...prod, ...BALDI }).storan).toMatchObject({ jenis: 'r2' })
  })
  it('drops a trailing slash from WEB_URL and API_URL', () => {
    const k = bacaKonfig({ WEB_URL: 'https://web.contoh.my/', API_URL: 'https://api.contoh.my//' })
    expect([k.urlWeb, k.urlApi]).toEqual(['https://web.contoh.my', 'https://api.contoh.my'])
  })
  it('production needs public https WEB_URL and API_URL', () => {
    const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string
    const prod = { NODE_ENV: 'production', WEB_URL: 'https://web.contoh.my', API_URL: 'https://api.contoh.my', SESSION_SECRET: 'x'.repeat(32), CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: pem, RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '1', ...BALDI }
    expect(bacaKonfig({ ...prod, API_URL: 'https://api.contoh.my/' }).urlApi).toBe('https://api.contoh.my')
    for (const [nama, nilai] of [['API_URL', ''], ['API_URL', 'http://api.contoh.my'], ['WEB_URL', 'https://web.contoh.my/laman'], ['API_URL', 'api.contoh.my']]) {
      expect(() => bacaKonfig({ ...prod, [nama!]: nilai })).toThrow(nama)
    }
  })
})
