const BULAN = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis']
const MIN = 60_000
const JAM = 60 * MIN
const HARI = 24 * JAM

/** "2 jam lalu", "semalam", "minggu lalu" — seperti kad dalam Pustaka. */
export function masaLalu(iso: string, kini = new Date()): string {
  const beza = Math.max(0, kini.getTime() - new Date(iso).getTime())
  if (beza < MIN) return 'baru sahaja'
  if (beza < JAM) return `${Math.floor(beza / MIN)} minit lalu`
  if (beza < HARI) return `${Math.floor(beza / JAM)} jam lalu`
  if (beza < 2 * HARI) return 'semalam'
  if (beza < 7 * HARI) return `${Math.floor(beza / HARI)} hari lalu`
  if (beza < 14 * HARI) return 'minggu lalu'
  if (beza < 30 * HARI) return `${Math.floor(beza / (7 * HARI))} minggu lalu`
  // Tarikh ikut waktu Malaysia.
  const t = new Date(new Date(iso).getTime() + 8 * JAM)
  return `${t.getUTCDate()} ${BULAN[t.getUTCMonth()]} ${t.getUTCFullYear()}`
}

export function sapaan(jam: number): string {
  if (jam >= 5 && jam < 12) return 'Selamat pagi'
  if (jam >= 12 && jam < 14) return 'Selamat tengah hari'
  if (jam >= 14 && jam < 19) return 'Selamat petang'
  return 'Selamat malam'
}
