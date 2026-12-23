/*
 * CHIP Collect (docs.chip-in.asia), dibaca 2026-12-22.
 *
 * DISAHKAN daripada dokumentasi:
 * - Pangkalan API: https://gate.chip-in.asia/api/v1/ ; pengesahan `Authorization: Bearer <secret key>`.
 *   (https://docs.chip-in.asia/chip-collect/api-reference/public-key.md menunjukkan pola Bearer + gate.chip-in.asia)
 * - Cipta belian `POST /purchases/` (https://docs.chip-in.asia/chip-collect/api-reference/purchases/create.md):
 *   `brand_id`, `client.email` (wajib), `purchase.products[] {name, price (sen, integer), quantity}`, `reference`,
 *   `success_redirect`, `failure_redirect`, `success_callback`, `force_recurring` (boolean), `skip_capture`.
 *   Balasan: `id`, `checkout_url`, `status`, `purchase.total`, `payment.amount`, `is_recurring_token`, `recurring_token`,
 *   `transaction_data.payment_method`, `transaction_data.extra.masked_pan` (4 digit akhir),
 *   `expiry_month`, `expiry_year` (2 digit).
 * - Status: created, sent, viewed, error, cancelled, overdue, expired, blocked, hold, released, pending_release,
 *   pending_capture, preauthorized, paid, pending_execute, pending_charge, cleared, settled, chargeback,
 *   pending_refund, refunded.
 * - Simpan kad: cipta belian dengan `force_recurring: true` pada checkout CHIP; selepas dibayar, `id` belian itu ialah token
 *   dan `is_recurring_token` mesti true (semak medan ini, bukan hanya `status: paid`).
 *   (https://docs.chip-in.asia/chip-collect/overview/online-purchases/subscription.md)
 * - Caj token: `POST /purchases/{id}/charge/` dengan `{"recurring_token": "<id belian token>"}`, `{id}` ialah belian baharu
 *   yang hendak dicaj. Ralat `invalid_recurring_token`: jangan cuba lagi, minta kad baharu. CHIP tidak menjadualkan pembaharuan.
 * - Panggilan balik: pengepala `X-Signature`, base64, RSA PKCS#1 v1.5 + SHA-256 ke atas badan mentah. Kunci awam diambil dengan
 *   `GET /public_key/` (Bearer); balasan ialah rentetan PEM berkod JSON. Kunci webhook berasingan daripada kunci success_callback.
 *   (https://docs.chip-in.asia/chip-collect/api-reference/public-key.md)
 *
 * TIDAK DISAHKAN (jangan anggap):
 * - Simpan kad tanpa caj: dokumen hanya menunjukkan contoh percubaan percuma dengan `price: 0` + `skip_capture: true`;
 *   kelakuan `skip_capture` tidak dihuraikan. Penggantian kad perlu diuji dalam mod ujian CHIP sebelum bergantung padanya.
 *   Sementara itu, jalan selamat ialah belian berbayar biasa dengan `force_recurring`.
 * - `caj` menerima e-mel pelanggan daripada pemanggil (tidak membaca semula belian token); belian caj diberi `success_callback`.
 * - Bentuk tepat mesej ralat CHIP: kami hanya memasukkan badan balasan mentah (dipotong) dalam mesej ralat.
 */
import { constants, createPublicKey, createVerify, type KeyObject } from 'node:crypto'
import { RalatCaj, type BelianChip, type PintuBayar } from './pintu.ts'

export { RalatCaj }

const PANGKALAN = 'https://gate.chip-in.asia/api/v1'

/** Kunci awam CHIP (PEM) yang boleh digunakan, atau null jika rosak. */
export function kunciAwamSah(pem: string): KeyObject | null {
  try {
    return createPublicKey(pem)
  } catch {
    return null
  }
}

const RALAT_KUNCI = 'CHIP_PUBLIC_KEY tidak sah (bukan kunci awam PEM): tandatangan panggilan balik CHIP tidak dapat disemak dan setiap panggilan balik ditolak.'

/**
 * `log` menerima ralat konfigurasi. Kunci awam dihurai sekali di sini: dalam produksi bacaKonfig sudah enggan bermula dengan kunci
 * yang rosak; di tempat lain ia dilog semasa bermula dan pada setiap panggilan balik, bukan ditolak senyap.
 */
export function chip(
  k: { brandId: string; rahsia: string; kunciAwam: string },
  f: typeof fetch = fetch,
  log: { error(o: object, m?: string): void } = { error: (o, m) => console.error(JSON.stringify({ tahap: 'ralat', m, ...o })) },
): PintuBayar {
  const kunci = kunciAwamSah(k.kunciAwam)
  if (!kunci) log.error({ kod: 'chip_public_key' }, RALAT_KUNCI)
  async function panggil(kaedah: 'GET' | 'POST', laluan: string, badan?: unknown): Promise<any> {
    const res = await f(`${PANGKALAN}${laluan}`, {
      method: kaedah,
      headers: { Authorization: `Bearer ${k.rahsia}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: badan === undefined ? undefined : JSON.stringify(badan),
      signal: AbortSignal.timeout(15000),
    })
    const teks = await res.text()
    if (!res.ok) throw new Error(`CHIP ${kaedah} ${laluan} gagal (${res.status}): ${teks.slice(0, 500)}`)
    return teks ? JSON.parse(teks) : {}
  }

  function peta(b: any): BelianChip {
    const tambahan = b.transaction_data?.extra ?? {}
    const pan = typeof tambahan.masked_pan === 'string' ? tambahan.masked_pan : null
    const bulan = tambahan.expiry_month != null ? String(tambahan.expiry_month).padStart(2, '0') : null
    const tahun = tambahan.expiry_year != null ? String(tambahan.expiry_year).padStart(2, '0') : null
    return {
      id: b.id,
      status: b.status,
      amaunSen: Number(b.purchase?.total ?? b.payment?.amount ?? 0),
      rujukan: b.reference ?? '',
      kaedah: b.transaction_data?.payment_method ?? null,
      tokenBerulang: b.is_recurring_token === true,
      kadAkhir4: pan ? pan.slice(-4) : null,
      kadTamat: bulan && tahun ? `${bulan}/${tahun}` : null,
    }
  }

  const badanCipta = (a: { rujukan: string; amaunSen: number; emel: string; produk: string }) => ({
    brand_id: k.brandId,
    reference: a.rujukan,
    client: { email: a.emel },
    purchase: { products: [{ name: a.produk, price: a.amaunSen, quantity: '1' }] },
  })

  return {
    async ciptaBelian(a) {
      const b = await panggil('POST', '/purchases/', {
        ...badanCipta(a),
        success_redirect: a.urlBerjaya,
        failure_redirect: a.urlGagal,
        success_callback: a.urlPanggilan,
        force_recurring: a.simpanKad,
      })
      return { id: b.id, urlBayar: b.checkout_url }
    },
    async dapatBelian(id) {
      return peta(await panggil('GET', `/purchases/${encodeURIComponent(id)}/`))
    },
    async caj(tokenId, a) {
      const baru = await panggil('POST', '/purchases/', { ...badanCipta(a), success_callback: a.urlPanggilan })
      try {
        return peta(await panggil('POST', `/purchases/${encodeURIComponent(baru.id)}/charge/`, { recurring_token: tokenId }))
      } catch (e) {
        const mesej = e instanceof Error ? e.message : String(e)
        throw new RalatCaj(mesej, baru.id, mesej.includes('invalid_recurring_token'))
      }
    },
    sahkanPanggilan(badanMentah, tandatangan) {
      if (!kunci) {
        log.error({ kod: 'chip_public_key' }, RALAT_KUNCI)
        return false
      }
      if (!tandatangan) return false
      try {
        return createVerify('RSA-SHA256').update(badanMentah).verify({ key: kunci, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(tandatangan, 'base64'))
      } catch {
        return false
      }
    },
  }
}
