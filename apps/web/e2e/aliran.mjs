/**
 * Aliran penuh dalam pelayar sebenar terhadap API, pekerja dan web yang sedang berjalan (penulis "contoh").
 *   npm run e2e -w apps/web [-- <folder tangkapan skrin>]
 */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const WEB = process.env.URL_WEB ?? 'http://localhost:3000'
const folder = process.argv[2]
if (folder) mkdirSync(folder, { recursive: true })

const pelayar = await chromium.launch()
const ktx = await pelayar.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true })
const h = await ktx.newPage()
h.setDefaultTimeout(15_000)
const ralat = []
h.on('pageerror', (e) => ralat.push(`pageerror: ${e.message}`))
h.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) ralat.push(`console: ${m.text()}`) })

const gambar = async (n) => { if (folder) await h.screenshot({ path: join(folder, `${n}.png`), fullPage: true }) }
const langkah = async (nama, f) => {
  try { await f(); console.log(`ok    ${nama}`) } catch (e) { await gambar('GAGAL'); console.log(`GAGAL ${nama}`); console.log(ralat.join('\n')); await pelayar.close(); throw e }
}
/** Skrin tidak boleh lebih lebar daripada telefon. */
const tiadaLimpahan = async (nama) => {
  const [isi, skrin] = await h.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  assert.ok(isi <= skrin, `${nama}: lebar isi ${isi}px melebihi skrin ${skrin}px`)
}
const butang = (name, exact = true) => h.getByRole('button', { name, exact })
const status = (teks) => h.locator('.status-simpan', { hasText: teks }).waitFor()
const emel = `e2e-${Date.now()}@contoh.test`

await langkah('sesi tiada menghantar ke Log masuk, kemudian Onboarding', async () => {
  await h.goto(`${WEB}/`)
  await h.waitForURL('**/log-masuk/**')
  await h.locator('#emel-dev').fill(emel)
  await gambar('01-log-masuk')
  await butang('Masuk').click()
  await h.waitForURL('**/onboarding/**')
  await h.locator('#sekolah').fill('SK Taman Melati')
  await butang('Tahun 1').click()
  await gambar('02-onboarding')
  await butang('Mula guna').click()
  await h.getByRole('heading', { level: 1 }).filter({ hasText: 'Aina' }).waitFor()
})

await langkah('Pustaka kosong', async () => {
  await h.goto(`${WEB}/pustaka/`)
  await h.getByText('Pustaka cikgu masih kosong').waitFor()
  await gambar('10a-pustaka-kosong')
})

await langkah('wizard: jenis, tema, kemahiran, SP, pilihan', async () => {
  await h.goto(`${WEB}/jana/`)
  await h.getByRole('radio', { name: /Lembaran kerja/ }).click()
  await gambar('04-jenis')
  await h.locator('main .btn-utama').last().click()
  // Dua ketikan berturut-turut tanpa jeda: tiada pilihan boleh hilang.
  await h.getByRole('radio', { name: /Kekeluargaan/ }).waitFor()
  await h.evaluate(async () => {
    const ketik = (t) => [...document.querySelectorAll('[role=radio]')].find((x) => x.textContent.includes(t)).click()
    ketik('Kekeluargaan')
    await new Promise((r) => setTimeout(r)) // peristiwa berasingan, tanpa jeda
    ketik('Membaca')
  })
  for (const n of [/Kekeluargaan/, /Membaca/]) assert.equal(await h.getByRole('radio', { name: n }).getAttribute('aria-checked'), 'true')
  await h.goBack()
  await h.getByRole('radio', { name: /Lembaran kerja/ }).waitFor()
  await h.goForward()
  await h.getByRole('radio', { name: 'Tahun 1', exact: true }).click()
  await h.getByRole('radio', { name: /Kekeluargaan/ }).click()
  await h.getByRole('radio', { name: /Membaca/ }).click()
  await gambar('05-asas')
  await h.locator('main .btn-utama').last().click()
  await h.locator('.sp-baris').first().click()
  await gambar('06-sp')
  await h.reload()
  await h.locator('.sp-baris[aria-checked=true]').first().waitFor() // pilihan kekal selepas muat semula
  await h.locator('main .btn-utama').last().click()
  await h.getByRole('switch').first().waitFor()
  await gambar('07-pilihan')
  await h.locator('main .btn-utama').last().click()
  await h.waitForURL('**/menjana/**')
  await gambar('08-menjana')
})

await langkah('dokumen siap dan dibuka dalam editor', async () => {
  await h.waitForURL('**/dokumen/**', { timeout: 30_000 })
  await h.locator('.kertas .blok-bungkus').first().waitFor()
  await gambar('09-pratonton-murid')
})
const urlDokumen = h.url()

await langkah('salinan Guru menunjukkan skema; Murid tidak', async () => {
  assert.equal(await h.locator('.kertas .ck-skema').count(), 0)
  await butang('Guru').click()
  await h.locator('.kertas .ck-skema').first().waitFor()
  await gambar('09b-pratonton-guru')
})

await langkah('sunting dalam teks, simpan automatik, kekal selepas muat semula', async () => {
  await h.locator('.kertas .blok-bungkus').first().click()
  await butang('Sunting').click()
  const medan = h.locator('.kertas .bk-sunting').first()
  await medan.click()
  await h.keyboard.press('End')
  await h.keyboard.type(' ujian')
  await gambar('09c-sunting')
  await butang('Selesai menyunting').click()
  await status('Disimpan')
  await h.reload()
  await h.locator('.kertas .blok-bungkus').first().waitFor()
  assert.match(await h.locator('.kertas').first().innerText(), /ujian/)
})

await langkah('alih blok', async () => {
  const id = () => h.locator('.kertas .blok-bungkus').evaluateAll((x) => x.slice(0, 2).map((y) => y.dataset.blok))
  const [a, b] = await id()
  await h.locator('.kertas .blok-bungkus').first().click()
  await butang('Alih ke bawah').click()
  assert.deepEqual(await id(), [b, a])
  await status('Disimpan')
})

await langkah('jana semula satu blok', async () => {
  await h.locator('.kertas .blok-bungkus').first().click()
  await butang('Jana semula').click()
  await gambar('09d-jana-semula')
  await butang('Lebih mudah').click()
  await h.locator('.blok-bungkus.menunggu').first().waitFor()
  await h.locator('.blok-bungkus.menunggu').first().waitFor({ state: 'detached', timeout: 30_000 })
  await h.locator('.notis-editor').getByText(/dijana semula/).waitFor()
})

await langkah('luar talian: suntingan beratur dan dihantar apabila kembali', async () => {
  await ktx.setOffline(true)
  await h.getByText('Cikgu sedang luar talian').waitFor()
  await h.locator('.kertas .blok-bungkus').first().click()
  await butang('Alih ke bawah').click()
  await status('Luar talian')
  await gambar('09e-luar-talian')
  await ktx.setOffline(false)
  await status('Disimpan')
})

await langkah('dua tab: konflik ditanya, bukan ditulis ganti', async () => {
  const h2 = await ktx.newPage()
  const sunting = async (p, teks) => {
    await p.locator('.kertas .blok-bungkus').first().click()
    await p.getByRole('button', { name: 'Sunting', exact: true }).click()
    await p.locator('.kertas .bk-sunting').first().click()
    await p.keyboard.press('End')
    await p.keyboard.type(teks)
  }
  await h2.goto(urlDokumen)
  await h2.locator('.kertas .blok-bungkus').first().waitFor()
  await sunting(h2, ' tabdua')
  await h2.locator('.status-simpan', { hasText: 'Menyimpan' }).waitFor()
  await h2.locator('.status-simpan', { hasText: 'Disimpan' }).waitFor()
  await sunting(h, ' tabsatu')
  await h.getByRole('dialog', { name: /berubah di tempat lain/ }).waitFor()
  await gambar('09f-konflik')
  await butang('Simpan suntingan saya').click()
  await status('Disimpan')
  await h2.close()
  await h.reload()
  assert.match(await h.locator('.kertas').first().innerText(), /tabsatu/)
})

await langkah('muat turun PDF dan DOCX', async () => {
  for (const [nama, akhiran] of [['PDF Murid', '.pdf'], ['PDF Guru', '.pdf'], ['DOCX Guru', '.docx']]) {
    await butang('Muat turun').click()
    const [f] = await Promise.all([h.waitForEvent('download', { timeout: 20_000 }), butang(nama).click()])
    assert.ok(f.suggestedFilename().endsWith(akhiran), f.suggestedFilename())
    if (folder) await f.saveAs(join(folder, `muat-turun-${nama.replace(' ', '-')}${akhiran}`))
  }
})

await langkah('penilaian dan laporan', async () => {
  await butang('Bagus').click()
  await h.getByText('Terima kasih, cikgu!').waitFor()
  await butang('Laporkan kesilapan').click()
  await h.locator('#komen').fill('Ujian laporan')
  await butang('Hantar').click()
  await h.getByText('Terima kasih, cikgu. Laporan ini').waitFor()
  await butang('Tutup').click()
})

await langkah('namakan semula, gandakan, padam', async () => {
  await butang('Lagi').click()
  await butang('Namakan semula').click()
  await h.locator('#tajuk').fill('Tajuk ujian')
  await butang('Simpan').click()
  await h.getByRole('heading', { level: 1, name: 'Tajuk ujian', exact: true }).waitFor()
  await butang('Lagi').click()
  await butang('Gandakan').click()
  await h.getByRole('heading', { level: 1, name: 'Salinan Tajuk ujian' }).waitFor()
  await butang('Lagi').click()
  await butang('Padam').click()
  await h.getByRole('dialog').getByRole('button', { name: 'Padam', exact: true }).click()
  await h.waitForURL('**/pustaka/**')
  await h.getByText('Tajuk ujian', { exact: true }).waitFor()
  assert.equal(await h.getByText('Salinan Tajuk ujian').count(), 0)
  await gambar('10-pustaka')
})

await langkah('Utama, Profil, halaman awam', async () => {
  await h.goto(`${WEB}/`)
  await h.getByText('Tajuk ujian').first().waitFor()
  await gambar('03-utama')
  for (const [l, t] of [['profil', 'Profil'], ['terma', 'Terma'], ['privasi', 'Dasar Privasi']]) {
    await h.goto(`${WEB}/${l}/`)
    await h.getByRole('heading', { level: 1, name: new RegExp(t) }).waitFor()
  }
})

await langkah('admin ditutup kepada guru', async () => {
  await h.goto(`${WEB}/admin/`)
  await h.getByText('Halaman ini untuk admin sahaja').waitFor()
})

await langkah('telefon: tiada limpahan, bar blok menjadi lembaran bawah', async () => {
  await h.setViewportSize({ width: 375, height: 812 })
  for (const l of ['', 'jana/', 'pustaka/', 'profil/']) {
    await h.goto(`${WEB}/${l}`)
    await h.locator('main').waitFor()
    await h.waitForLoadState('networkidle')
    await tiadaLimpahan(`/${l}`)
    await gambar(`telefon-${l.replace('/', '') || 'utama'}`)
  }
  await h.goto(urlDokumen)
  await h.locator('.kertas .blok-bungkus').first().click()
  const kotak = await h.locator('.bar-blok').boundingBox()
  assert.ok(Math.abs(kotak.y + kotak.height - 812) < 2, 'bar blok di bawah skrin')
  await tiadaLimpahan('/dokumen/')
  if (folder) await h.screenshot({ path: join(folder, 'telefon-dokumen.png') })
  await butang('Sunting').click()
  await h.locator('.kertas .bk-sunting').first().click()
})

await pelayar.close()
if (ralat.length) {
  console.log(`GAGAL ralat pelayar:\n${[...new Set(ralat)].join('\n')}`)
  process.exit(1)
}
console.log('Semua langkah lulus.')
