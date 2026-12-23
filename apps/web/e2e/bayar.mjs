/**
 * Aliran berbayar dalam pelayar sebenar terhadap API, pekerja dan web yang sedang berjalan.
 * Tanpa kunci CHIP (dan bukan produksi), pintu bayar palsu digunakan: halaman bayar palsu ada butang "Bayar".
 *   npm run e2e:bayar -w apps/web [-- <folder tangkapan skrin>]
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const WEB = process.env.WEB_URL ?? 'http://localhost:3000'
const API = process.env.API_URL ?? 'http://localhost:4000'
const folder = process.argv[2]
if (folder) mkdirSync(folder, { recursive: true })

const pelayar = await chromium.launch()
const ktx = await pelayar.newContext({ viewport: { width: 1280, height: 1000 } })
const h = await ktx.newPage()
h.setDefaultTimeout(20_000)
const ralat = []
h.on('pageerror', (e) => ralat.push(`pageerror: ${e.message}`))
// 402 ialah jawapan yang dijangka bila set habis.
h.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) ralat.push(`console: ${m.text()}`) })

const gambar = async (n) => { if (folder) await h.screenshot({ path: join(folder, `${n}.png`), fullPage: true }) }
const langkah = async (nama, f) => {
  try { await f(); console.log(`ok    ${nama}`) } catch (e) { await gambar('GAGAL-bayar'); console.log(`GAGAL ${nama}`); console.log(ralat.join('\n')); await pelayar.close(); throw e }
}
const butang = (name, exact = true) => h.getByRole('button', { name, exact })
const emel = `bayar-${Date.now()}@contoh.test`

// Permintaan dibuat dari halaman web supaya melalui CORS dan kuki sebenar.
const api = (laluan, kaedah = 'GET', badan) => h.evaluate(async ([u, method, b]) => {
  const r = await fetch(u, { method, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined })
  return { status: r.status, data: await r.json().catch(() => null) }
}, [API + laluan, kaedah, badan])
const SAMBUNG = { jenis: 'lembaran_kerja', subjek: 'BM_SK', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'], pilihan: { bilSoalan: 4, aras: 'mudah', latihan: [], skema: true, kepala: true } }
const jana = async () => {
  const r = await api('/v1/generations', 'POST', SAMBUNG)
  if (r.status !== 200 && r.status !== 201 && r.status !== 202) return r
  for (let i = 0; i < 120; i++) {
    await h.waitForTimeout(250)
    const d = await api(`/v1/generations/${r.data.id}`)
    if (d.data?.status === 'done') return r
    assert.notEqual(d.data?.status, 'failed', 'penjanaan gagal')
  }
  assert.fail('penjanaan tidak siap')
}
/** Halaman bayar palsu (pembangunan): tekan "Bayar", kembali ke /bayar/selesai/. */
const bayarPalsu = async () => {
  await h.waitForURL('**/v1/bayar/palsu/**')
  await h.getByRole('link', { name: 'Bayar', exact: true }).click()
  await h.waitForURL('**/bayar/selesai/**')
}
/** Wizard hingga langkah Pilihan (jenis lembaran kerja, Tahun 1, tema, SP 2.1.1). */
const keLangkahPilihan = async () => {
  await h.goto(`${WEB}/jana/`)
  await h.getByRole('radio', { name: /Lembaran kerja/ }).click()
  await h.locator('main .btn-utama').last().click()
  await h.getByRole('radio', { name: 'Tahun 1', exact: true }).click()
  await h.getByRole('radio', { name: /Kekeluargaan/ }).click()
  await h.getByRole('radio', { name: /Membaca/ }).click()
  await h.locator('main .btn-utama').last().click()
  await h.locator('.sp-baris').first().click()
  await h.locator('main .btn-utama').last().click()
  await h.getByRole('switch').first().waitFor()
}

await langkah('guru baharu: meter "3 daripada 3", jana 2 lembaran kerja', async () => {
  await h.goto(`${WEB}/log-masuk/`)
  await h.locator('#emel-dev').fill(emel)
  await butang('Masuk').click()
  await h.waitForURL('**/onboarding/**')
  await h.locator('#sekolah').fill('SK Taman Melati')
  await butang('Tahun 1').click()
  await butang('Mula guna').click()
  await h.getByRole('heading', { level: 1 }).filter({ hasText: 'Aina' }).waitFor()
  await h.goto(`${WEB}/profil/`)
  await h.locator('.meter-tajuk', { hasText: '3 daripada 3' }).waitFor()
  await gambar('b1-percuma-3')
  for (let i = 0; i < 2; i++) assert.equal((await jana()).status < 300, true)
})

await langkah('set terakhir digunakan di tab lain: tab lama terima 402 dan SetHabis', async () => {
  // Tab ini memuatkan wizard semasa baki ialah 1; set itu kemudian digunakan di luar tab, jadi API menolak.
  await keLangkahPilihan()
  const ketiga = await jana()
  assert.ok(ketiga.status < 300)
  const butangJana = h.getByRole('button', { name: /^Jana lembaran kerja/ })
  await butangJana.waitFor()
  assert.equal(await butangJana.isDisabled(), false, 'tab lama belum tahu baki sudah habis')
  await butangJana.click()
  const dialog = h.getByRole('dialog')
  await dialog.getByRole('heading', { name: /3 set percuma dah digunakan/ }).waitFor()
  await dialog.getByText('Pek kredit').first().waitFor()
  await gambar('b2-set-habis')
  assert.equal((await api('/v1/generations', 'POST', SAMBUNG)).status, 402)
  await dialog.locator('[data-tutup]').click()
})

await langkah('beli pek kredit melalui checkout palsu, Berjaya, meter 25, jana lagi', async () => {
  await h.goto(`${WEB}/bayar/?produk=pek`)
  await butang('Teruskan ke pembayaran').click()
  await bayarPalsu()
  await h.getByRole('heading', { name: /25 set sudah ditambah/ }).waitFor()
  // Meter: nombor besar ialah set yang boleh digunakan sekarang.
  await h.locator('.selesai .meter-tajuk').getByText('25', { exact: true }).waitFor()
  await gambar('b3-berjaya-pek')
  assert.equal((await jana()).status < 300, true)
  const saya = (await api('/v1/auth/me')).data
  assert.equal(saya.baki.jumlah, 24)
})

await langkah('Harga: beli Cikgu Plus bulanan; Pelan saya tunjuk tarikh caj seterusnya', async () => {
  await h.goto(`${WEB}/harga/`)
  await h.getByRole('link', { name: /^Pilih Cikgu Plus/ }).click()
  await h.waitForURL('**/bayar/**')
  await butang('Teruskan ke pembayaran').click()
  await bayarPalsu()
  await h.getByRole('heading', { name: /Cikgu Plus sudah aktif/ }).waitFor()
  await gambar('b4-berjaya-plus')
  await h.goto(`${WEB}/pelan/`) // dialihkan ke /profil/#pelan
  await h.waitForURL('**/profil/#pelan')
  const kotak = h.locator('#pelan .pelan-kotak')
  await kotak.getByText(/^Caj seterusnya: RM[\d.,]+ pada \d{1,2} \S+ \d{4}/).waitFor()
  await gambar('b5-pelan-saya')
})

await langkah('batal auto-baharu: akses kekal hingga tarikh tamat', async () => {
  await butang('Batal auto-baharu').click()
  await h.getByRole('alertdialog').getByText('Batal auto-baharu?').waitFor()
  await butang('Ya, batal auto-baharu').click()
  await h.locator('#pelan .pelan-kotak').getByText(/Auto-baharu dibatalkan\. Cikgu Plus kekal aktif hingga \d{1,2} \S+ \d{4}/).waitFor()
  await h.getByRole('link', { name: 'Mulakan semula' }).waitFor()
  await gambar('b6-batal')
  const saya = (await api('/v1/auth/me')).data
  assert.equal(saya.pelan.status, 'batal')
  assert.ok(saya.baki.jumlah > 24, 'set bulanan ditambah')
})

await pelayar.close()
if (ralat.length) {
  console.log(`GAGAL ralat pelayar:\n${[...new Set(ralat)].join('\n')}`)
  process.exit(1)
}
console.log('Semua langkah lulus.')
