import { describe, expect, it, vi } from 'vitest'
import { tungguEksport, type JawapanEksport } from '../src/lib/eksport.ts'

const pelayan = (minta: JawapanEksport[], semak: JawapanEksport[]) => ({
  minta: vi.fn(async () => minta.shift()!),
  semak: vi.fn(async () => semak.shift() ?? ({ menunggu: true } as const)),
})

describe('tungguEksport', () => {
  it('returns at once when the file already exists', async () => {
    const p = pelayan([{ url: 'u' }], [])
    expect(await tungguEksport(p, { selang: 1 })).toBe('u')
    expect(p.semak).not.toHaveBeenCalled()
  })
  it('polls without queuing again until the file is ready', async () => {
    const p = pelayan([{ menunggu: true }], [{ menunggu: true }, { url: 'u' }])
    expect(await tungguEksport(p, { selang: 1 })).toBe('u')
    expect(p.minta).toHaveBeenCalledTimes(1)
  })
  it('asks again when the document changed while waiting', async () => {
    const p = pelayan([{ menunggu: true }, { url: 'baharu' }], [{ tiada: true }])
    expect(await tungguEksport(p, { selang: 1 })).toBe('baharu')
  })
  it('stops on failure and on timeout', async () => {
    await expect(tungguEksport(pelayan([{ menunggu: true }], [{ gagal: true, ralat: 'rosak' }]), { selang: 1 })).rejects.toThrow('rosak')
    await expect(tungguEksport(pelayan([{ menunggu: true }], []), { selang: 1, had: 3 })).rejects.toThrow('lebih lama')
  })
})
