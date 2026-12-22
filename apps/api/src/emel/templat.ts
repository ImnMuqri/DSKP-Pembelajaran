/** Templat e-mel transaksi (BM), mengikut design/screens/harga/21-25. Semua nilai pengguna dilepaskan (escape) dalam HTML. */
export type Templat = 'resit' | 'selamat_plus' | 'peringatan_pembaharuan' | 'pas_tamat' | 'kad_gagal'
export type DataEmel = Record<string, string | number>
export interface Emel {
  subjek: string
  html: string
  teks: string
}
/** Nilai persekitaran yang ditambah ketika menghantar (tidak disimpan dalam baris kerja). */
export interface RuangEmel {
  urlWeb: string
  urlApi: string
  nama: string
  ssm: string
}

const RUANG_LALAI: RuangEmel = { urlWeb: '', urlApi: '', nama: 'Bahan Cikgu', ssm: '' }

/** Sen kepada `RM14.90`; jumlah bulat ditulis `RM139` seperti dalam reka bentuk. */
export const rm = (sen: number) => (sen % 100 === 0 ? `RM${sen / 100}` : `RM${(sen / 100).toFixed(2)}`)
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** "22 Januari 2027" kepada "22 Januari". */
const tanpaTahun = (t: string) => t.replace(/\s+\d{4}$/, '')

interface Isi {
  subjek: string
  pratonton: string
  tajuk: string
  /** Perenggan HTML (sudah dilepaskan) dan teks biasa yang sepadan. */
  perenggan: { html: string; teks: string }[]
  baris?: [string, string][]
  butang?: { label: string; url: string }
  nota?: { html: string; teks: string }
}

function bina(i: Isi, r: RuangEmel): Emel {
  const p = i.perenggan.map((x) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#2a2a3c">${x.html}</p>`).join('')
  const baris = (i.baris ?? [])
    .map(([k, v]) => `<tr><td style="padding:10px 0;color:#5b5b78;border-top:1px solid #e8e6f4">${esc(k)}</td><td style="padding:10px 0;text-align:right;font-weight:700;color:#1d1b4b;border-top:1px solid #e8e6f4">${esc(v)}</td></tr>`)
    .join('')
  const jadual = baris ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;font-size:15px">${baris}</table>` : ''
  const butang = i.butang
    ? `<p style="margin:0 0 20px"><a href="${esc(i.butang.url)}" style="display:block;text-align:center;background:#ffc94a;color:#1d1b4b;font-weight:700;font-size:16px;text-decoration:none;padding:14px 20px;border-radius:14px">${esc(i.butang.label)}</a></p>`
    : ''
  const nota = i.nota ? `<p style="margin:0;font-size:14px;line-height:1.5;color:#5b5b78">${i.nota.html}</p>` : ''
  const alamat = [r.nama, r.ssm && `No. SSM: ${r.ssm}`].filter(Boolean).join(' · ')
  const html = `<!doctype html>
<html lang="ms"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(i.subjek)}</title></head>
<body style="margin:0;padding:0;background:#f3f0ff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(i.pratonton)}</span>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:420px">
<tr><td style="background:#3b30c4;color:#ffffff;font-weight:700;font-size:18px;padding:18px 20px;border-radius:20px 20px 0 0">${esc(r.nama)}</td></tr>
<tr><td style="background:#ffffff;padding:24px 20px;border-radius:0 0 20px 20px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:#1d1b4b">${esc(i.tajuk)}</h1>
${p}${jadual}${butang}${nota}
</td></tr>
<tr><td align="center" style="padding:16px 8px;font-size:12px;line-height:1.5;color:#6b6890">${esc(alamat)}<br>E-mel ini berkaitan akaun anda dan bukan pemasaran.</td></tr>
</table></td></tr></table></body></html>`
  const teks = [
    i.tajuk,
    '',
    ...i.perenggan.map((x) => x.teks),
    ...(i.baris?.length ? ['', ...i.baris.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(i.butang ? ['', `${i.butang.label}: ${i.butang.url}`] : []),
    ...(i.nota ? ['', i.nota.teks] : []),
    '',
    '--',
    `${alamat}. E-mel ini berkaitan akaun anda dan bukan pemasaran.`,
  ].join('\n')
  return { subjek: i.subjek, html, teks }
}

const s = (d: DataEmel, k: string) => String(d[k] ?? '')
const n = (d: DataEmel, k: string) => Number(d[k] ?? 0)
const para = (teks: string) => {
  // `**x**` dalam teks menjadi tebal dalam HTML.
  const bersih = teks.replace(/\*\*/g, '')
  const html = esc(teks).replace(/\*\*(.+?)\*\*/g, (_, x) => `<strong>${x}</strong>`)
  return { html, teks: bersih }
}

export function binaEmel(t: Templat, d: DataEmel, ruang: RuangEmel = RUANG_LALAI): Emel {
  const pelan = `${ruang.urlWeb}/pelan`
  switch (t) {
    case 'resit': {
      const jumlah = rm(n(d, 'jumlahSen'))
      const seterusnya = n(d, 'seterusnyaSen')
      return bina({
        subjek: `Resit anda: ${s(d, 'tajuk')}, ${jumlah}`,
        pratonton: 'Terima kasih, cikgu. Resit dilampirkan.',
        tajuk: 'Terima kasih, cikgu!',
        perenggan: [para('Ini resit untuk bayaran anda. Cikgu boleh membuka atau mencetaknya dengan butang di bawah.')],
        baris: [
          ['No. resit', s(d, 'noResit')], ['Tarikh', s(d, 'tarikh')], ['Pelan', s(d, 'perkara')],
          ...(s(d, 'kaedah') ? [['Cara bayar', s(d, 'kaedah')] as [string, string]] : []),
          ['Jumlah', jumlah],
        ],
        butang: { label: 'Lihat resit', url: `${ruang.urlApi}/v1/resit/${encodeURIComponent(s(d, 'noResit'))}` },
        nota: seterusnya > 0
          ? para(`Pembaharuan seterusnya: ${rm(seterusnya)} pada ${s(d, 'seterusnyaTarikh')}. Urus atau batal di Pelan saya.`)
          : undefined,
      }, ruang)
    }
    case 'selamat_plus':
      return bina({
        subjek: `Selamat datang ke ${s(d, 'pelan')}`,
        pratonton: '30 set setiap bulan, mula sekarang.',
        tajuk: `Selamat datang ke ${s(d, 'pelan')}!`,
        perenggan: [
          para('Cikgu kini dapat **30 set setiap bulan** untuk semua 4 jenis bahan. Baki yang tak guna dibawa ke bulan berikutnya.'),
          ...(n(d, 'pengasas') ? [para(`Sebagai pelanggan pengasas, harga ${rm(n(d, 'hargaSen'))} kekal untuk anda selagi pelan aktif.`)] : []),
        ],
        butang: { label: 'Mula jana', url: `${ruang.urlWeb}/jana` },
        nota: para('Perlukan bantuan? Balas e-mel ini, kami baca setiap satu.'),
      }, ruang)
    case 'peringatan_pembaharuan': {
      const baki = n(d, 'baki')
      return bina({
        subjek: `${s(d, 'pelan')} diperbaharui pada ${tanpaTahun(s(d, 'tarikh'))}`,
        pratonton: `${rm(n(d, 'jumlahSen'))} akan dicaj ke kad berakhir ${s(d, 'kad')}.`,
        tajuk: 'Pembaharuan dalam 7 hari',
        perenggan: [para(`${s(d, 'pelan')} anda akan diperbaharui secara automatik pada **${s(d, 'tarikh')}**.`)],
        baris: [
          ['Jumlah', rm(n(d, 'jumlahSen'))], ['Kad', `Berakhir ${s(d, 'kad')}`],
          ...(baki > 0 ? [['Baki set bulan ini', `${baki} set, dibawa ke ${s(d, 'bulanDibawa')}`] as [string, string]] : []),
        ],
        butang: { label: 'Urus pelan', url: pelan },
        nota: para(`Tak mahu teruskan? Batal auto-baharu dalam satu klik di Pelan saya. Akses kekal hingga ${tanpaTahun(s(d, 'tarikh'))}, dan bahan anda kekal.`),
      }, ruang)
    }
    case 'pas_tamat':
      return bina({
        subjek: `Pas ${s(d, 'pelan')} tamat pada ${tanpaTahun(s(d, 'tarikh'))}`,
        pratonton: 'Sambung bila-bila, bahan anda kekal.',
        tajuk: 'Pas anda tamat dalam 7 hari',
        perenggan: [
          para(`Pas prabayar ${n(d, 'bulan')} bulan anda tamat pada **${s(d, 'tarikh')}**. Tiada caj automatik.`),
          para('Selepas tamat, akaun kembali ke Percuma. Semua bahan kekal di Pustaka dan masih boleh dicetak.'),
        ],
        baris: [
          ['Pas 3 bulan', rm(n(d, 'sen3'))],
          ['Pas 12 bulan', `${rm(n(d, 'sen12'))} · jimat ${rm(n(d, 'jimat12Sen'))}`],
        ],
        butang: { label: 'Sambung pas', url: pelan },
      }, ruang)
    case 'kad_gagal':
      return bina({
        subjek: 'Pembayaran tidak berjaya',
        pratonton: `Kemas kini kad supaya ${s(d, 'pelan')} tidak terhenti.`,
        tajuk: 'Pembayaran kad tidak berjaya',
        perenggan: [
          para(`Bank anda tidak meluluskan caj ${rm(n(d, 'jumlahSen'))} pada kad berakhir ${s(d, 'kad')}. Ini biasa berlaku bila kad tamat tempoh atau had harian dicapai.`),
          para(`Akses ${s(d, 'pelan')} kekal hingga **${s(d, 'tarikh')}**. Kami akan cuba semula secara automatik.`),
        ],
        butang: { label: 'Kemas kini kad', url: pelan },
        nota: para('Atau bayar pas prabayar dengan FPX dari halaman Pelan saya.'),
      }, ruang)
  }
}
