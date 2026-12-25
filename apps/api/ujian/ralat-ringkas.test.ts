import { describe, expect, it } from 'vitest'
import { SkemaBlok } from '@bahan/kongsi'
import { ralatRingkas } from '../src/pekerja/ralat-ringkas.ts'

const mesej = (ubah: object) => {
  const r = SkemaBlok.safeParse({ jenis: 'tugasan_lisan', id: 'k1', sp: ['1.1.1'], aktiviti: 'a', rangsangan: 'r', kriteria: ['k'], ...ubah })
  return ralatRingkas(r.error!.message)
}

describe('ralatRingkas', () => {
  it('menukar ralat zod sebenar kepada ayat', () => {
    expect(mesej({ kriteria: ['k'.repeat(241)] })).toBe('Kandungan AI tidak menepati had. kriteria #1: melebihi had 240 aksara.')
    expect(mesej({ kriteria: Array(9).fill('k') })).toBe('Kandungan AI tidak menepati had. kriteria: melebihi had 8 item.')
    expect(mesej({ sp: ['SP 1.1.1'], kriteria: [] })).toBe('Kandungan AI tidak menepati had. sp #1: format tidak sah; kriteria: kurang daripada minimum 1 item.')
  })
  it('teks lain dan JSON terpotong tidak diubah', () => {
    for (const t of ['Had masa model', '[ { "origin": "str', '[]', '[1]']) expect(ralatRingkas(t)).toBe(t)
  })
})
