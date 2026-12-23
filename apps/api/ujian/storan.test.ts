import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import { describe, expect, it } from 'vitest'
import { storanR2 } from '../src/storan.ts'

const K = { jenis: 'r2' as const, akaun: 'akaun', kunci: 'id', rahsiaKunci: 'rahsia', baldi: 'baldi-x' }

/** Pelanggan S3 palsu: merekod arahan, menyenaraikan dua halaman objek. */
function pelangganPalsu() {
  const arahan: unknown[] = []
  return {
    arahan,
    async send(c: unknown) {
      arahan.push(c)
      if (c instanceof ListObjectsV2Command) {
        return c.input.ContinuationToken
          ? { Contents: [{ Key: 'd1/c.docx' }], IsTruncated: false }
          : { Contents: [{ Key: 'd1/a.pdf' }, { Key: 'd1/b.pdf' }], IsTruncated: true, NextContinuationToken: 't2' }
      }
      return {}
    },
  }
}

describe('storanR2', () => {
  it('padamAwalan deletes every object, across list pages', async () => {
    const p = pelangganPalsu()
    await storanR2(K, p as never).padamAwalan('d1')
    const padam = p.arahan.filter((c) => c instanceof DeleteObjectsCommand).flatMap((c) => (c as DeleteObjectsCommand).input.Delete!.Objects!.map((o) => o.Key))
    expect(padam).toEqual(['d1/a.pdf', 'd1/b.pdf', 'd1/c.docx'])
    expect((p.arahan[0] as ListObjectsV2Command).input).toMatchObject({ Bucket: 'baldi-x', Prefix: 'd1/' })
  })
  it('simpan puts into the configured bucket', async () => {
    const p = pelangganPalsu()
    await storanR2(K, p as never).simpan('d1/a.pdf', Buffer.from('x'), 'application/pdf')
    expect((p.arahan[0] as PutObjectCommand).input).toMatchObject({ Bucket: 'baldi-x', Key: 'd1/a.pdf', ContentType: 'application/pdf' })
  })
  it('pautan signs a GET against the configured endpoint with the download filename', async () => {
    const url = new URL(await storanR2(K).pautan('d1/a.pdf', 'Lembaran Tahun 3.pdf', 600))
    expect(url.host).toBe('baldi-x.akaun.r2.cloudflarestorage.com')
    expect(url.searchParams.get('response-content-disposition')).toContain('Lembaran')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600')
  })
})
