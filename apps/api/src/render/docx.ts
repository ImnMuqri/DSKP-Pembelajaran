/**
 * Pemapar DOCX: struktur Word sebenar (perenggan, jadual, penomboran automatik) supaya guru boleh
 * menyunting fail itu dan nombor soalan membetulkan dirinya sendiri.
 */
import {
  AlignmentType, BorderStyle, Document, Footer, LevelFormat, Packer, PageBreak, PageNumber, Paragraph,
  Table, TableCell, TableRow, TabStopType, TextRun, WidthType, convertMillimetersToTwip as mm,
  type FileChild, type IParagraphOptions, type ParagraphChild,
} from 'docx'
import { HURUF, KEMAHIRAN, profilTahun, rujukanCetak, type Blok, type Dokumen, type Salinan } from '@bahan/kongsi'
import {
  adaKulit, adaRuangNama, adaSkema, barisJawapan, blokUntuk, gabungSusun, jumlahMarkah, kodBahagian, nomborSoalan,
  ringkasanTp, tajukCetak, teksJawapan, type MetaCetak,
} from '@bahan/blok'

const FON = 'Century Gothic'
const LEBAR = mm(170)
const TIADA = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const GARIS = { style: BorderStyle.SINGLE, size: 6, color: '000000' }
const tanpaSempadan = { top: TIADA, bottom: TIADA, left: TIADA, right: TIADA, insideHorizontal: TIADA, insideVertical: TIADA }
type Sempadan = { style: (typeof BorderStyle)[keyof typeof BorderStyle]; size: number; color: string }
const sempadan = (b: Sempadan = GARIS) => ({ top: b, bottom: b, left: b, right: b })

type Opsyen = Omit<IParagraphOptions, 'children'>
const t = (text: string, o: { bold?: boolean; italics?: boolean; size?: number } = {}) => new TextRun({ text, font: FON, ...o })
const p = (children: ParagraphChild[] | string, o: Opsyen = {}) =>
  new Paragraph({ spacing: { after: 80 }, ...o, children: typeof children === 'string' ? [t(children)] : children })
/** Jawapan dalam salinan guru: tebal condong, seperti pratonton. */
const jwb = (text: string) => t(text, { bold: true, italics: true })

/** Kotak satu sel (petikan, nota, skrip guru, rangsangan). */
function kotak(isi: Paragraph[], dua = false) {
  const b: Sempadan = dua ? { style: BorderStyle.DOUBLE, size: 12, color: '000000' } : GARIS
  return new Table({
    width: { size: LEBAR, type: WidthType.DXA },
    columnWidths: [LEBAR],
    rows: [new TableRow({ children: [new TableCell({ children: isi, borders: sempadan(b), margins: { top: mm(2), bottom: mm(2), left: mm(3), right: mm(3) } })] })],
  })
}

/** Jadual tanpa sempadan untuk susun atur (pilihan objektif, padanan). */
function grid(baris: ParagraphChild[][][], lebar: number[], o: { sempadan?: boolean } = {}) {
  const jumlah = lebar.reduce((a, b) => a + b, 0)
  const lajur = lebar.map((l) => Math.round((l / jumlah) * (LEBAR - mm(10))))
  return new Table({
    width: { size: LEBAR - mm(10), type: WidthType.DXA },
    columnWidths: lajur,
    borders: o.sempadan ? undefined : tanpaSempadan,
    indent: { size: mm(10), type: WidthType.DXA },
    rows: baris.map((r) => new TableRow({
      children: r.map((sel, i) => new TableCell({
        width: { size: lajur[i]!, type: WidthType.DXA },
        borders: o.sempadan ? sempadan() : undefined,
        margins: { top: mm(1), bottom: mm(1), left: mm(1.5), right: mm(1.5) },
        children: [p(sel, { spacing: { after: 0 } })],
      })),
    })),
  })
}

const garisan = (n: number) => Array.from({ length: n }, () =>
  p([t('')], { indent: { left: mm(10) }, spacing: { before: 200, after: 0 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000', space: 1 } } }))

export function renderDocx(dok: Dokumen, meta: MetaCetak, salinan: Salinan): Promise<Buffer> {
  const permintaan = meta.permintaan
  const guru = salinan === 'guru'
  const profil = profilTahun(permintaan.tahun)
  const saiz = profil.saizTeks * 2
  const no = nomborSoalan(dok)
  const indenSoalan = { left: mm(10), hanging: mm(10) }
  const ikut = { indent: { left: mm(10) } }

  /** Perenggan pertama soalan: bernombor automatik, dengan tag SP/TP (guru) dan markah di kanan. */
  function kepalaSoalan(b: Blok, bahagian: number, isi: ParagraphChild[]): Paragraph {
    const ekor: ParagraphChild[] = []
    if (guru) ekor.push(t(`  [SP ${b.sp.join(', ')}${b.tp ? ` · TP${b.tp}` : ''}]`, { size: 16 }))
    if (b.markah) ekor.push(t(`\t(${b.markah} markah)`, { size: 20 }))
    return new Paragraph({
      numbering: { reference: 'soalan', level: 0, instance: bahagian },
      keepNext: true,
      spacing: { before: 120, after: 60 },
      indent: indenSoalan,
      tabStops: [{ type: TabStopType.RIGHT, position: LEBAR }],
      children: [...isi, ...ekor],
    })
  }

  function blok(b: Blok, bahagian: number): FileChild[] {
    const k = (isi: ParagraphChild[] | string) => kepalaSoalan(b, bahagian, typeof isi === 'string' ? [t(isi)] : isi)
    const n = barisJawapan(b, permintaan.tahun)
    switch (b.jenis) {
      case 'petikan':
        return [kotak([p([t(b.tajuk, { bold: true })], { alignment: AlignmentType.CENTER }), ...b.teks.split(/\n+/).map((x) => p(x))])]
      case 'dialog':
        return b.baris.map((x) => p([t(`${x.watak}: `, { bold: true }), t(x.ucapan)]))
      case 'puisi':
        return [
          ...b.baris.map((x) => p(x, { alignment: AlignmentType.CENTER, spacing: { after: 0 } })),
          ...(guru ? [p([t(`Maksud: ${b.maksud}`, { italics: true, size: 22 })], { spacing: { before: 120 } })] : [p('')]),
        ]
      case 'kad_imbasan': {
        const baris: ParagraphChild[][][] = []
        for (let i = 0; i < b.kad.length; i += 2) {
          baris.push(b.kad.slice(i, i + 2).map((c) => [t(c.perkataan, { bold: true, size: 56 }), new TextRun({ break: 1 }), t(c.sukuKata.join(' - '), { size: 30 })]))
          if (baris.at(-1)!.length === 1) baris.at(-1)!.push([t('')])
        }
        return [grid(baris, [1, 1], { sempadan: true })]
      }
      case 'nota':
        return [kotak([p([t(b.tajuk, { bold: true })]), p(b.penerangan), ...b.contoh.map((c) => p(c, { bullet: { level: 0 } }))])]
      case 'jadual':
        return [grid([b.kepala.map((x) => [t(x, { bold: true })]), ...b.baris.map((r) => r.map((x) => [t(x)]))], b.kepala.map(() => 1), { sempadan: true })]
      case 'skrip_guru':
        return guru ? [kotak([p([t('Skrip guru (baca dengan kuat)', { bold: true })]), ...b.teks.split(/\n+/).map((x) => p(x))], true)] : []
      case 'objektif':
        return [
          k(b.soalan),
          grid([[0, 1], [2, 3]].map((pasang) => pasang.map((i) => {
            const betul = guru && b.jawapan === HURUF[i]
            return [betul ? jwb(`(${HURUF[i]})  ${b.pilihan[i]}`) : t(`(${HURUF[i]})  ${b.pilihan[i]}`)]
          })), [1, 1]),
        ]
      case 'isi_kosong': {
        const cebis = b.ayat.split('___')
        const isi: ParagraphChild[] = cebis.flatMap((c, i) => [t(c), ...(i < cebis.length - 1 ? [guru ? jwb(` ${b.jawapan[i] ?? ''} `) : t('______________')] : [])])
        return [
          ...(b.bankPerkataan.length ? [kotak([p(b.bankPerkataan.join('     '), { alignment: AlignmentType.CENTER, spacing: { after: 0 } })])] : []),
          k(isi),
        ]
      }
      case 'padanan': {
        const n = Math.max(b.kiri.length, b.kanan.length)
        const huruf = (i: number) => String.fromCharCode(65 + i)
        return [
          k('Padankan.'),
          grid(Array.from({ length: n }, (_, i) => [
            [t(b.kiri[i] ? `${i + 1}. ${b.kiri[i]}` : '')],
            [guru && b.kiri[i] ? jwb(`→ ${huruf((b.jawapan[i] ?? 1) - 1)}`) : t(b.kiri[i] ? '•' : '')],
            [t(b.kanan[i] ? '•' : '')],
            [t(b.kanan[i] ? `${huruf(i)}. ${b.kanan[i]}` : '')],
          ]), [5, 1, 1, 5]),
        ]
      }
      case 'betul_salah':
        return [k([t(b.pernyataan), t('\t( '), guru ? jwb(b.jawapan ? 'Betul' : 'Salah') : t('          '), t(' )')])]
      case 'susun':
        return [
          k(`Susun ${b.unit === 'suku_kata' ? 'suku kata' : b.unit} berikut.`),
          p(b.item.map((x, i) => t(`${i > 0 ? '   /   ' : ''}${x}`, { bold: true })), ikut),
          ...(guru ? [p([jwb(gabungSusun(b.unit, b.jawapan))], ikut)] : garisan(1)),
        ]
      case 'pecah_suku_kata':
        return [
          k([t(b.perkataan, { bold: true })]),
          grid([b.jawapan.map((s) => [guru ? jwb(s) : t(' ')])], b.jawapan.map(() => 1), { sempadan: true }),
        ]
      case 'jawapan_pendek':
        return [k(b.soalan), ...(guru ? [p([jwb(b.jawapan)], ikut)] : garisan(n))]
      case 'bina_ayat':
        return [k([t('Bina ayat menggunakan perkataan '), t(b.perkataan, { bold: true }), t('.')]), ...(guru ? [p([jwb(`Contoh: ${b.jawapan}`)], ikut)] : garisan(n))]
      case 'penulisan':
        return [
          k(b.arahan),
          ...b.panduan.map((x) => p(x, { bullet: { level: 0 }, indent: { left: mm(15), hanging: mm(5) } })),
          ...(guru ? [p([jwb('Kriteria pemarkahan:')], ikut), ...b.kriteria.map((x) => p([jwb(x)], { bullet: { level: 0 } }))] : garisan(n)),
        ]
      case 'tugasan_lisan':
        return [
          k(b.aktiviti),
          kotak([p(b.rangsangan)]),
          ...(guru ? [p([jwb('Kriteria pemerhatian:')], ikut), ...b.kriteria.map((x) => p([jwb(x)], { bullet: { level: 0 } }))] : []),
        ]
    }
  }

  const isi: FileChild[] = []
  if (adaKulit(permintaan)) {
    if (meta.sekolah) isi.push(p([t(meta.sekolah.toUpperCase(), { bold: true })], { alignment: AlignmentType.CENTER }))
    isi.push(
      p([t('MODUL LATIHAN', { bold: true, size: 64 }), new TextRun({ break: 1 }), t('BAHASA MELAYU', { bold: true, size: 64 })], { alignment: AlignmentType.CENTER, spacing: { before: 1200, after: 400 } }),
      p([t(`TAHUN ${permintaan.tahun}`, { bold: true, size: 44 })], { alignment: AlignmentType.CENTER }),
      ...permintaan.tema.map((x) => p([t(x, { bold: true, size: 32 })], { alignment: AlignmentType.CENTER })),
      p(KEMAHIRAN[permintaan.kemahiran], { alignment: AlignmentType.CENTER }),
      p([t('Nama: ______________________________   Kelas: __________')], { spacing: { before: 600 } }),
      p([t('Standard Pembelajaran', { bold: true })], { spacing: { before: 400 } }),
      ...meta.sp.map((s) => p([t(`${s.kod} `, { bold: true }), t(s.pernyataan)], { bullet: { level: 0 } })),
      p([new PageBreak()]),
    )
  } else {
    if (meta.sekolah) isi.push(p([t(meta.sekolah.toUpperCase(), { bold: true, size: 22 })], { alignment: AlignmentType.CENTER, spacing: { after: 0 } }))
    isi.push(
      p([t(tajukCetak(permintaan), { bold: true, size: 32 })], { alignment: AlignmentType.CENTER, spacing: { after: 40 } }),
      p([t(`Tema: ${permintaan.tema.join(', ')}`, { size: 24 })], { alignment: AlignmentType.CENTER }),
    )
    if (adaRuangNama(permintaan)) {
      const markah = permintaan.jenis === 'soalan_pentaksiran' ? jumlahMarkah(dok) : 0
      isi.push(
        p([t('Nama: ____________________________________________', { size: 24 })], { spacing: { before: 200 } }),
        p([t(`Kelas: ______________   Tarikh: ______________${markah ? `   Markah: _____ / ${markah}` : ''}`, { size: 24 })]),
      )
    }
    isi.push(p('', { border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 1 } } }))
  }

  dok.bahagian.forEach((s, i) => {
    const senarai = blokUntuk(s, salinan)
    if (!senarai.length) return
    const halamanBaru = permintaan.jenis === 'modul_latihan' && i > 0 && s.tema !== dok.bahagian[i - 1]?.tema
    isi.push(p([t(s.tajuk, { bold: true })], { spacing: { before: 240, after: 60 }, keepNext: true, pageBreakBefore: halamanBaru }))
    if (s.arahan) isi.push(p(s.arahan, { keepNext: true }))
    for (const b of senarai) isi.push(...blok(b, i + 1))
  })

  if (guru) {
    const skema = dok.bahagian.flatMap((s, i) => s.blok.flatMap((b) => {
      const j = teksJawapan(b)
      return j ? [{ s, i, b, j }] : []
    }))
    if (adaSkema(permintaan) && skema.length) {
      isi.push(p([t('Skema jawapan', { bold: true })], { pageBreakBefore: true, spacing: { after: 120 } }))
      let lalu = -1
      for (const { s, i, b, j } of skema) {
        if (i !== lalu) isi.push(p([t(s.tajuk, { bold: true, size: 22 })], { spacing: { before: 120 } }))
        lalu = i
        isi.push(p([t(`${kodBahagian(s.tajuk, i)}${no.get(b.id)}. `, { bold: true, size: 22 }), t(`${j}${b.markah ? ` [${b.markah} markah]` : ''}`, { size: 22 })]))
      }
    }
    const tp = permintaan.jenis === 'soalan_pentaksiran' ? ringkasanTp(dok) : []
    if (tp.length) {
      isi.push(p([t('Ringkasan Tahap Penguasaan', { bold: true })], { spacing: { before: 240 } }))
      isi.push(grid([
        ['TP', 'Soalan', 'Bilangan', 'Markah'].map((x) => [t(x, { bold: true })]),
        ...tp.map((r) => [[t(`TP${r.tp}`)], [t(r.soalan.join(', '))], [t(String(r.soalan.length))], [t(String(r.markah))]]),
      ], [1, 4, 1, 1], { sempadan: true }))
    }
  }

  const kaki = new Footer({
    children: [
      new Paragraph({
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: '000000', space: 2 } },
        tabStops: [{ type: TabStopType.RIGHT, position: LEBAR }],
        children: [
          t(`SP: ${meta.sp.map((s) => s.kod).join(', ')}`, { size: 16 }),
          new TextRun({ font: FON, size: 16, children: ['\tm/s ', PageNumber.CURRENT, '/', PageNumber.TOTAL_PAGES] }),
        ],
      }),
      new Paragraph({ children: [t(rujukanCetak(permintaan.tahun), { size: 16 })] }),
    ],
  })

  const doc = new Document({
    creator: 'Bahan Cikgu',
    title: tajukCetak(permintaan),
    styles: { default: { document: { run: { font: FON, size: saiz } } } },
    numbering: {
      config: [{
        reference: 'soalan',
        levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { run: { bold: true }, paragraph: { indent: indenSoalan } } }],
      }],
    },
    sections: [{
      properties: { page: { size: { width: mm(210), height: mm(297) }, margin: { top: mm(20), bottom: mm(20), left: mm(20), right: mm(20), footer: mm(7) } } },
      footers: { default: kaki },
      children: isi,
    }],
  })
  return Packer.toBuffer(doc)
}
