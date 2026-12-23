import { createHmac, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { Konfig } from './konfig.ts'

/** Tempat fail eksport disimpan. Kunci berbentuk "<dokumenId>/<nama>". */
export interface Storan {
  simpan(kunci: string, data: Buffer, jenisKandungan: string): Promise<void>
  /** Pautan muat turun yang tamat selepas `saat`. */
  pautan(kunci: string, namaFail: string, saat: number): Promise<string>
  padamAwalan(awalan: string): Promise<void>
  /** Hanya untuk storan tempatan: baca fail jika tandatangan sah. */
  bacaBertanda?(kunci: string, q: Record<string, string | undefined>): Promise<{ data: Buffer; namaFail: string } | null>
}

const KUNCI_SAH = /^[A-Za-z0-9_-]{1,40}\/[A-Za-z0-9._-]{1,120}$/
export const kunciSah = (k: string) => KUNCI_SAH.test(k) && !k.includes('..')

export function storanTempatan(folder: string, konfig: Pick<Konfig, 'rahsia' | 'urlApi'>): Storan {
  const akar = resolve(folder)
  const laluan = (kunci: string) => {
    if (!kunciSah(kunci)) throw new Error(`Kunci storan tidak sah: ${kunci}`)
    const p = resolve(akar, kunci)
    if (!p.startsWith(akar + sep)) throw new Error('Kunci storan di luar folder')
    return p
  }
  const tanda = (kunci: string, nama: string, tamat: number) =>
    createHmac('sha256', konfig.rahsia).update(`${kunci}\n${nama}\n${tamat}`).digest('base64url')
  return {
    async simpan(kunci, data) {
      const p = laluan(kunci)
      await mkdir(dirname(p), { recursive: true })
      await writeFile(p, data)
    },
    async pautan(kunci, namaFail, saat) {
      laluan(kunci)
      const tamat = Math.floor(Date.now() / 1000) + saat
      const q = new URLSearchParams({ k: kunci, n: namaFail, e: String(tamat), t: tanda(kunci, namaFail, tamat) })
      return `${konfig.urlApi}/v1/fail?${q}`
    },
    async padamAwalan(awalan) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(awalan)) throw new Error('Awalan tidak sah')
      await rm(join(akar, awalan), { recursive: true, force: true })
    },
    async bacaBertanda(kunci, q) {
      const { n, e, t } = q
      if (!n || !e || !t || !kunciSah(kunci)) return null
      const tamat = Number(e)
      if (!Number.isFinite(tamat) || tamat < Date.now() / 1000) return null
      const jangka = Buffer.from(tanda(kunci, n, tamat))
      const diberi = Buffer.from(t)
      if (jangka.length !== diberi.length || !timingSafeEqual(jangka, diberi)) return null
      try {
        return { data: await readFile(laluan(kunci)), namaFail: n }
      } catch {
        return null
      }
    },
  }
}

/** Cloudflare R2. `s3` boleh diganti dalam ujian. */
export function storanR2(k: Extract<Konfig['storan'], { jenis: 'r2' }>, s3: Pick<S3Client, 'send'> = pelangganR2(k)): Storan {
  return {
    async simpan(kunci, data, jenisKandungan) {
      await s3.send(new PutObjectCommand({ Bucket: k.baldi, Key: kunci, Body: data, ContentType: jenisKandungan }))
    },
    async pautan(kunci, namaFail, saat) {
      const cmd = new GetObjectCommand({ Bucket: k.baldi, Key: kunci, ResponseContentDisposition: kandunganLampiran(namaFail) })
      return getSignedUrl(s3 as S3Client, cmd, { expiresIn: Math.max(1, saat) })
    },
    // Senarai paling banyak 1000 objek sehalaman: ikut setiap halaman, padam berkelompok.
    async padamAwalan(awalan) {
      let token: string | undefined
      do {
        const senarai = await s3.send(new ListObjectsV2Command({ Bucket: k.baldi, Prefix: `${awalan}/`, ContinuationToken: token }))
        const objek = (senarai.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []))
        if (objek.length) await s3.send(new DeleteObjectsCommand({ Bucket: k.baldi, Delete: { Objects: objek } }))
        token = senarai.IsTruncated ? senarai.NextContinuationToken : undefined
      } while (token)
    },
  }
}

function pelangganR2(k: Extract<Konfig['storan'], { jenis: 'r2' }>) {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${k.akaun}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: k.kunci, secretAccessKey: k.rahsiaKunci },
  })
}

export const binaStoran = (konfig: Konfig): Storan =>
  konfig.storan.jenis === 'r2' ? storanR2(konfig.storan) : storanTempatan(konfig.storan.folder, konfig)

/** Nama fail selamat untuk pengepala Content-Disposition, termasuk huruf bukan ASCII. */
export function kandunganLampiran(nama: string) {
  const ascii = nama.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nama)}`
}
