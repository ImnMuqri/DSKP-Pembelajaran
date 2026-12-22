import { randomUUID } from 'node:crypto'
import type { BelianChip, PintuBayar } from './pintu.ts'

/** Pintu bayar dalam ingatan untuk pembangunan dan ujian. `urlBayar` menuju GET /v1/bayar/palsu/:id (Tugasan 5). */
export function pintuPalsu(urlApi: string): PintuBayar & { tanda(id: string, hasil: 'paid' | 'error'): void } {
  const belian = new Map<string, BelianChip>()
  const dapat = (id: string) => {
    const b = belian.get(id)
    if (!b) throw new Error(`Belian palsu ${id} tiada`)
    return b
  }
  return {
    async ciptaBelian(a) {
      const id = randomUUID()
      belian.set(id, { id, status: 'created', amaunSen: a.amaunSen, rujukan: a.rujukan, kaedah: null, tokenBerulang: a.simpanKad, kadAkhir4: null, kadTamat: null })
      return { id, urlBayar: `${urlApi}/v1/bayar/palsu/${id}` }
    },
    async dapatBelian(id) {
      return { ...dapat(id) }
    },
    async caj(tokenId, a) {
      const token = dapat(tokenId)
      if (!token.tokenBerulang) throw new Error('invalid_recurring_token')
      const id = randomUUID()
      const b: BelianChip = { id, status: 'paid', amaunSen: a.amaunSen, rujukan: a.rujukan, kaedah: 'visa', tokenBerulang: false, kadAkhir4: token.kadAkhir4, kadTamat: token.kadTamat }
      belian.set(id, b)
      return { ...b }
    },
    sahkanPanggilan() {
      return true
    },
    tanda(id, hasil) {
      const b = dapat(id)
      b.status = hasil
      if (hasil === 'paid') Object.assign(b, { kaedah: 'visa', kadAkhir4: '4242', kadTamat: '12/30' })
    },
  }
}
