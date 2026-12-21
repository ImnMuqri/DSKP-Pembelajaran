import { describe, expect, it } from 'vitest'
import type { Blok, Dokumen } from '@bahan/kongsi'
import { alihBlok, bolehAlih, gantiBlok, padamBlok } from '../src/lib/sunting.ts'

const b = (id: string): Blok => ({ id, jenis: 'jawapan_pendek', sp: ['2.1.1'], soalan: id, jawapan: 'x' }) as Blok
const dok: Dokumen = {
  bahagian: [
    { id: 'b1', tajuk: 'Bahagian A', arahan: '', tema: null, blok: [b('k1'), b('k2')] },
    { id: 'b2', tajuk: 'Bahagian B', arahan: '', tema: null, blok: [b('k3')] },
  ],
}
const ids = (d: Dokumen) => d.bahagian.map((s) => s.blok.map((x) => x.id))

describe('block operations', () => {
  it('moves a block within its section only', () => {
    expect(ids(alihBlok(dok, 'k2', -1))).toEqual([['k2', 'k1'], ['k3']])
    expect(ids(alihBlok(dok, 'k1', -1))).toEqual([['k1', 'k2'], ['k3']])
    expect(ids(alihBlok(dok, 'k2', 1))).toEqual([['k1', 'k2'], ['k3']])
    expect(bolehAlih(dok, 'k1')).toEqual({ naik: false, turun: true })
    expect(bolehAlih(dok, 'k3')).toEqual({ naik: false, turun: false })
  })
  it('deletes a block and leaves the rest', () => {
    expect(ids(padamBlok(dok, 'k1'))).toEqual([['k2'], ['k3']])
  })
  it('replaces a block by id without touching other objects', () => {
    const baru = { ...b('k3'), soalan: 'baharu' } as Blok
    const d = gantiBlok(dok, baru)
    expect((d.bahagian[1]!.blok[0] as { soalan: string }).soalan).toBe('baharu')
    expect(d.bahagian[0]).toBe(dok.bahagian[0])
  })
})
