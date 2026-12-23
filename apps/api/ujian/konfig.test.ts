import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { bacaKonfig } from '../src/konfig.ts'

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
    expect(() => bacaKonfig({ NODE_ENV: 'production', SESSION_SECRET: '' })).toThrow('SESSION_SECRET')
    expect(bacaKonfig({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32), DEV_LOGIN: '1', CHIP_BRAND_ID: 'b', CHIP_SECRET_KEY: 's', CHIP_PUBLIC_KEY: generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey.export({ type: 'spki', format: 'pem' }) as string, RESEND_API_KEY: 'r', EMAIL_FROM: 'a@b.my', BUSINESS_NAME: 'N', BUSINESS_SSM: '1' }).devLogin).toBe(false)
  })
})
