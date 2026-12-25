interface Isu { code?: string; origin?: string; path?: unknown; message?: string; minimum?: unknown; maximum?: unknown }

const UNIT: Record<string, string> = { string: ' aksara', array: ' item' }

function satuIsu(i: Isu): string {
  // ["kriteria", 0] menjadi "kriteria #1".
  const medan = (Array.isArray(i.path) ? i.path : []).map((p) => (typeof p === 'number' ? `#${p + 1}` : String(p))).join(' ') || 'dokumen'
  const unit = UNIT[i.origin ?? ''] ?? ''
  switch (i.code) {
    case 'too_big': return `${medan}: melebihi had ${i.maximum}${unit}`
    case 'too_small': return `${medan}: kurang daripada minimum ${i.minimum}${unit}`
    case 'invalid_format': return `${medan}: format tidak sah`
    default: return `${medan}: ${i.message ?? 'tidak sah'}`
  }
}

/**
 * Mesej ralat zod ialah senarai isu dalam JSON. Tukar kepada ayat yang boleh dibaca admin; teks lain dikembalikan
 * tanpa perubahan. Digunakan semasa menyimpan, dan semasa membaca untuk baris lama.
 */
export function ralatRingkas(ralat: string): string {
  if (!ralat.startsWith('[')) return ralat
  try {
    const isu = JSON.parse(ralat) as Isu[]
    if (!isu.length || !isu.every((i) => i !== null && typeof i === 'object' && 'message' in i)) return ralat
    const ayat = [...new Set(isu.map(satuIsu))]
    return `Kandungan AI tidak menepati had. ${ayat.slice(0, 5).join('; ')}${ayat.length > 5 ? `; dan ${ayat.length - 5} lagi` : ''}.`
  } catch {
    return ralat
  }
}
