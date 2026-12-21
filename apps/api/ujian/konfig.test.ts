import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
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
    expect(bacaKonfig({ HAD_HARIAN: '' }).hadHarian).toBe(10)
  })
  it('still demands a real secret in production, with no dev sign-in', () => {
    expect(() => bacaKonfig({ NODE_ENV: 'production', RAHSIA_SESI: '' })).toThrow('RAHSIA_SESI')
    expect(bacaKonfig({ NODE_ENV: 'production', RAHSIA_SESI: 'x'.repeat(32), DEV_LOGIN: '1' }).devLogin).toBe(false)
  })
})
