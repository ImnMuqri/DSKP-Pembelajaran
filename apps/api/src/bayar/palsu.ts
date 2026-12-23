import { randomUUID } from 'node:crypto'
import { RalatCaj, type BelianChip, type PintuBayar } from './pintu.ts'

/** Pintu bayar dalam ingatan untuk pembangunan dan ujian. `urlBayar` menuju GET /v1/bayar/palsu/:id (Tugasan 5). */
export function pintuPalsu(urlApi: string): PintuBayar & { tanda(id: string, hasil: 'paid' | 'cleared' | 'settled' | 'error'): void; gagalkanCajSeterusnya(kod?: 'invalid_recurring_token'): void } {
  const belian = new Map<string, BelianChip>()
  const simpan = new Set<string>()
  let gagal: { kod?: 'invalid_recurring_token' } | null = null
  const dapat = (id: string) => {
    const b = belian.get(id)
    if (!b) throw new Error(`Belian palsu ${id} tiada`)
    return b
  }
  return {
    async ciptaBelian(a) {
      const id = randomUUID()
      belian.set(id, { id, status: 'created', amaunSen: a.amaunSen, rujukan: a.rujukan, kaedah: null, tokenBerulang: false, kadAkhir4: null, kadTamat: null })
      if (a.simpanKad) simpan.add(id)
      return { id, urlBayar: `${urlApi}/v1/bayar/palsu/${id}` }
    },
    async dapatBelian(id) {
      return { ...dapat(id) }
    },
    async caj(tokenId, a) {
      const token = belian.get(tokenId)
      const id = randomUUID()
      const b: BelianChip = { id, status: 'created', amaunSen: a.amaunSen, rujukan: a.rujukan, kaedah: null, tokenBerulang: false, kadAkhir4: null, kadTamat: null }
      belian.set(id, b)
      if (gagal) {
        const { kod } = gagal
        gagal = null
        b.status = 'error'
        throw new RalatCaj(kod ?? 'caj palsu gagal', id, kod === 'invalid_recurring_token')
      }
      if (!token?.tokenBerulang) {
        b.status = 'error'
        throw new RalatCaj('invalid_recurring_token', id, true)
      }
      Object.assign(b, { status: 'paid', kaedah: 'visa', kadAkhir4: token.kadAkhir4, kadTamat: token.kadTamat })
      return { ...b }
    },
    sahkanPanggilan() {
      return true
    },
    gagalkanCajSeterusnya(kod) {
      gagal = { kod }
    },
    tanda(id, hasil) {
      const b = dapat(id)
      b.status = hasil
      if (hasil !== 'error') Object.assign(b, { kaedah: 'visa', kadAkhir4: '4242', kadTamat: '12/30', tokenBerulang: simpan.has(id) })
    },
  }
}
