import { describe, expect, it } from 'vitest'
import { masaLalu, sapaan } from '../src/lib/masa.ts'

describe('masaLalu', () => {
  const kini = new Date('2026-12-21T10:00:00Z')
  const lalu = (ms: number) => new Date(kini.getTime() - ms).toISOString()
  const MIN = 60_000, JAM = 60 * MIN, HARI = 24 * JAM
  it.each([
    [10_000, 'baru sahaja'],
    [5 * MIN, '5 minit lalu'],
    [2 * JAM, '2 jam lalu'],
    [30 * JAM, 'semalam'],
    [3 * HARI, '3 hari lalu'],
    [8 * HARI, 'minggu lalu'],
    [20 * HARI, '2 minggu lalu'],
  ])('%i ms ago reads "%s"', (ms, teks) => expect(masaLalu(lalu(ms), kini)).toBe(teks))
  it('gives a date for anything older than a month', () => expect(masaLalu('2026-10-02T03:00:00Z', kini)).toBe('2 Okt 2026'))
})

describe('sapaan', () => {
  it.each([[6, 'Selamat pagi'], [13, 'Selamat tengah hari'], [16, 'Selamat petang'], [21, 'Selamat malam']])(
    '%i:00 is "%s"', (j, s) => expect(sapaan(j)).toBe(s),
  )
})
