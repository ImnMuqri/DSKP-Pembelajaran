import type { Log } from '../pekerja/gelung.ts'
import type { Emel } from './templat.ts'

export interface Penghantar {
  /** `idKunci` ialah kunci idempotensi (Resend: Idempotency-Key, sah 24 jam) supaya cubaan semula tidak menghantar dua kali. */
  hantar(ke: string, e: Emel, idKunci?: string): Promise<void>
}

const ralat = (mesej: string, kod: string) => Object.assign(new Error(mesej), { code: kod })

/**
 * Resend: POST https://api.resend.com/emails, `Authorization: Bearer`, badan JSON {from, to[], subject, html, text}.
 * Mesej ralat tidak pernah memuatkan alamat penerima atau badan respons (yang boleh menggemakan alamat itu).
 */
export function penghantarResend(k: { kunci: string; dari: string }, f: typeof fetch = fetch): Penghantar {
  return {
    async hantar(ke, e, idKunci) {
      let r: Response
      try {
        r = await f('https://api.resend.com/emails', {
          method: 'POST',
          headers: { authorization: `Bearer ${k.kunci}`, 'content-type': 'application/json', ...(idKunci ? { 'idempotency-key': idKunci } : {}) },
          body: JSON.stringify({ from: k.dari, to: [ke], subject: e.subjek, html: e.html, text: e.teks }),
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        throw ralat('Resend tidak dapat dihubungi.', 'resend_rangkaian')
      }
      if (!r.ok) throw ralat(`Resend menolak e-mel (HTTP ${r.status}).`, `resend_${r.status}`)
    },
  }
}

/** Pembangunan tanpa kunci Resend: e-mel ditulis ke log. Tidak digunakan dalam produksi (konfig mewajibkan kunci). */
export function penghantarLog(log: Log): Penghantar {
  return {
    async hantar(ke, e) {
      log.info({ ke, subjek: e.subjek, teks: e.teks }, 'e-mel (log, tiada kunci Resend)')
    },
  }
}
