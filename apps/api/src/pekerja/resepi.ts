import {
  adalahSoalan, blokDibenarkan, soalanDibenarkan, soalanIkutFormat,
  type Bahagian, type Blok, type Dokumen, type JenisBlok, type Permintaan,
} from '@bahan/kongsi'

const RESEPI_SUBJENIS = {
  petikan_bacaan: (t: number): JenisBlok[] => ['petikan', t <= 2 ? 'kad_imbasan' : 'jadual', 'jawapan_pendek'],
  kad_imbasan: (): JenisBlok[] => ['kad_imbasan', 'pecah_suku_kata', 'susun'],
  nota_tatabahasa: (): JenisBlok[] => ['nota', 'jadual', 'isi_kosong', 'objektif'],
  aktiviti_mendengar: (): JenisBlok[] => ['skrip_guru', 'dialog', 'tugasan_lisan', 'jawapan_pendek', 'objektif'],
  puisi: (): JenisBlok[] => ['puisi', 'jawapan_pendek', 'padanan'],
} as const

export const HURAIAN_SUBJENIS: Record<keyof typeof RESEPI_SUBJENIS, string> = {
  petikan_bacaan: 'Satu petikan, satu set kosa kata (kad imbasan untuk Tahun 1 dan 2, jadual kosa kata untuk Tahun 3) dan tiga hingga lima soalan lisan untuk guru.',
  kad_imbasan: 'Satu hingga tiga set kad imbasan, diikuti beberapa latihan pecah suku kata atau susun suku kata.',
  nota_tatabahasa: 'Satu nota tatabahasa, satu jadual contoh dan dua hingga empat soalan latihan ringkas.',
  aktiviti_mendengar: 'Satu skrip untuk guru baca, kemudian tugasan lisan dan dua hingga empat soalan kefahaman.',
  puisi: 'Satu puisi dengan maksudnya, kemudian dua hingga empat soalan kefahaman.',
}

/** Jenis blok yang boleh digunakan oleh permintaan ini. Skema keluaran AI hanya membenarkan jenis ini. */
export function blokUntuk(p: Permintaan): JenisBlok[] {
  const k = p.kemahiran
  const t = p.tahun
  const kandungan = blokDibenarkan(k, t).filter((b) => !adalahSoalan(b))
  switch (p.jenis) {
    case 'lembaran_kerja':
      return [...kandungan, ...(p.pilihan.latihan.length ? p.pilihan.latihan : soalanDibenarkan(k, t))]
    case 'bahan_mengajar':
      return RESEPI_SUBJENIS[p.pilihan.subjenis](t)
    case 'modul_latihan':
      // Setiap tema bermula dengan nota ringkas walaupun kemahiran itu tiada blok nota.
      return [...new Set<JenisBlok>(['nota', ...blokDibenarkan(k, t)])]
    case 'soalan_pentaksiran':
      return [...kandungan, ...soalanIkutFormat(k, t, p.pilihan.format)]
  }
}

export const bilSoalan = (b: Bahagian | Blok[]) => (Array.isArray(b) ? b : b.blok).filter((x) => adalahSoalan(x.jenis)).length

/** Semakan bentuk keseluruhan dokumen terhadap permintaan. Kosong bermaksud lulus. */
export function ralatStruktur(p: Permintaan, d: Dokumen): string[] {
  const r: string[] = []
  const boleh = new Set(blokUntuk(p))
  const sp = new Set(p.sp)
  const semua = d.bahagian.flatMap((s) => s.blok)
  if (!semua.length) return ['Dokumen kosong.']
  for (const b of semua) {
    if (!boleh.has(b.jenis)) r.push(`Blok ${b.id}: jenis ${b.jenis} tidak dibenarkan.`)
    if (b.sp.some((k) => !sp.has(k))) r.push(`Blok ${b.id}: SP di luar permintaan.`)
  }
  const soalan = semua.filter((b) => adalahSoalan(b.jenis))
  switch (p.jenis) {
    case 'lembaran_kerja':
      if (soalan.length !== p.pilihan.bilSoalan) r.push(`Perlu ${p.pilihan.bilSoalan} soalan, ada ${soalan.length}.`)
      for (const s of d.bahagian) {
        const jenis = new Set(s.blok.filter((b) => adalahSoalan(b.jenis)).map((b) => b.jenis))
        if (jenis.size > 1) r.push(`Bahagian "${s.tajuk}" mempunyai lebih daripada satu jenis soalan.`)
      }
      if (d.bahagian.length > 4) r.push('Terlalu banyak bahagian.')
      break
    case 'soalan_pentaksiran': {
      const tp = p.pilihan.tp
      if (soalan.length !== p.pilihan.bilSoalan) r.push(`Perlu ${p.pilihan.bilSoalan} soalan, ada ${soalan.length}.`)
      for (const b of soalan) {
        if (b.tp === null || !tp.includes(b.tp)) r.push(`Soalan ${b.id}: TP mesti salah satu daripada ${tp.join(', ')}.`)
        if (b.markah === null) r.push(`Soalan ${b.id}: markah tiada.`)
      }
      for (const t of tp) if (!soalan.some((b) => b.tp === t)) r.push(`Tiada soalan untuk TP${t}.`)
      const minTp = d.bahagian.map((s) => Math.min(...s.blok.map((b) => b.tp ?? 99)))
      if (minTp.some((v, i) => i > 0 && v < minTp[i - 1]!)) r.push('Bahagian mesti disusun dari TP rendah ke tinggi.')
      break
    }
    case 'modul_latihan':
      for (const tema of p.tema) {
        const bah = d.bahagian.filter((s) => s.tema === tema)
        if (!bah.length) r.push(`Tiada bahagian untuk tema ${tema}.`)
        else if (bah[0]!.blok[0]?.jenis !== 'nota') r.push(`Tema ${tema} mesti bermula dengan nota.`)
        const latihan = bah.filter((s) => bilSoalan(s) > 0).length
        if (bah.length && latihan !== p.pilihan.latihanSetema) r.push(`Tema ${tema} perlu ${p.pilihan.latihanSetema} latihan, ada ${latihan}.`)
      }
      if (d.bahagian.some((s) => s.tema === null || !p.tema.includes(s.tema))) r.push('Setiap bahagian modul mesti bertanda tema yang dipilih.')
      break
    case 'bahan_mengajar': {
      const ada = (j: JenisBlok) => semua.some((b) => b.jenis === j)
      const utama: Record<typeof p.pilihan.subjenis, JenisBlok> = {
        petikan_bacaan: 'petikan', kad_imbasan: 'kad_imbasan', nota_tatabahasa: 'nota', aktiviti_mendengar: 'skrip_guru', puisi: 'puisi',
      }
      if (!ada(utama[p.pilihan.subjenis])) r.push(`Bahan mesti mengandungi blok ${utama[p.pilihan.subjenis]}.`)
      if (p.pilihan.subjenis === 'petikan_bacaan') {
        const n = semua.filter((b) => b.jenis === 'jawapan_pendek').length
        if (n < 3 || n > 5) r.push(`Perlu 3 hingga 5 soalan lisan, ada ${n}.`)
      }
      break
    }
  }
  return r
}

/** Penerangan resipi untuk prompt, termasuk nombor sebenar daripada permintaan. */
export function arahanResipi(p: Permintaan): string {
  switch (p.jenis) {
    case 'lembaran_kerja':
      return `Bilangan soalan: ${p.pilihan.bilSoalan}. Aras: ${p.pilihan.aras}.` +
        (p.pilihan.latihan.length ? ` Jenis soalan yang dipilih guru: ${p.pilihan.latihan.join(', ')}.` : ' Pilih jenis soalan yang paling sesuai.')
    case 'bahan_mengajar':
      return `Sub-jenis: ${p.pilihan.subjenis}. Resipi: ${HURAIAN_SUBJENIS[p.pilihan.subjenis]}`
    case 'modul_latihan':
      return `Tema: ${p.tema.join(', ')}. Bilangan latihan bagi setiap tema: ${p.pilihan.latihanSetema}.`
    case 'soalan_pentaksiran':
      return `TP sasaran: ${p.pilihan.tp.map((t) => `TP${t}`).join(', ')}. Format: ${p.pilihan.format}. Bilangan soalan: ${p.pilihan.bilSoalan}. Setiap TP sasaran mesti ada sekurang-kurangnya satu soalan.`
  }
}
