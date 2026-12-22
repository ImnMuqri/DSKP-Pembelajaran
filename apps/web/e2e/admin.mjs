/** Skrin admin terhadap API sebenar: penggunaan, maklum balas ke soalan tepat, pratonton import kurikulum. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const WEB = process.env.WEB_URL ?? 'http://localhost:3000'
const API = process.env.API_URL ?? 'http://localhost:4000'
const folder = process.argv[2]
if (folder) mkdirSync(folder, { recursive: true })
const akar = resolve(import.meta.dirname, '../../..')

const pelayar = await chromium.launch()
try {
  const ktx = await pelayar.newContext({ viewport: { width: 1280, height: 900 } })
  const h = await ktx.newPage()
  h.setDefaultTimeout(20_000)
  const ralat = []
  h.on('pageerror', (e) => ralat.push(e.message))
  const gambar = async (n) => { if (folder) await h.screenshot({ path: join(folder, `${n}.png`), fullPage: true }) }
  const emel = `admin-${Date.now()}@contoh.test`

  await h.goto(`${API}/v1/auth/dev?${new URLSearchParams({ emel, nama: 'Admin Ujian', kembali: '/' })}`)
  // Permintaan dibuat dari halaman web supaya melalui CORS dan kuki sebenar.
  const api = (laluan, kaedah = 'GET', badan) => h.evaluate(async ([u, method, b]) => {
    const r = await fetch(u, { method, credentials: 'include', headers: b ? { 'content-type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined })
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`)
    return r.json()
  }, [API + laluan, kaedah, badan])
  await api('/v1/me', 'PATCH', { onboarding: true })
  const { id } = await api('/v1/generations', 'POST', {
    jenis: 'lembaran_kerja', subjek: 'BM_SK', tahun: 1, kemahiran: 2, tema: ['Kekeluargaan'], sp: ['2.1.1'],
    pilihan: { bilSoalan: 4, aras: 'mudah', latihan: [], skema: true, kepala: true },
  })
  let d
  for (let i = 0; i < 60 && d?.status !== 'done'; i++) { await h.waitForTimeout(250); d = await api(`/v1/generations/${id}`) }
  assert.equal(d.status, 'done')
  const blokId = d.kandungan.bahagian[0].blok[0].id
  const komen = `Laporan ${Date.now()}`
  await api(`/v1/generations/${id}/feedback`, 'POST', { komen, blokId })
  execFileSync(process.execPath, ['--import', 'tsx', '--env-file-if-exists=.env', 'src/skrip/jadi-admin.ts', emel], { cwd: join(akar, 'apps/api'), stdio: 'pipe' })

  await h.goto(`${WEB}/admin/?tab=guna`)
  await h.getByRole('heading', { name: 'Penggunaan' }).waitFor()
  await h.locator('.jadual-admin tbody tr').first().waitFor()
  await gambar('12-admin-guna')
  console.log('ok    penggunaan')

  await h.getByRole('button', { name: 'Maklum balas' }).click()
  const baris = h.locator('tr', { hasText: komen })
  await baris.waitFor()
  await gambar('12-admin-maklum')
  await baris.getByRole('link').click()
  await h.locator(`.kertas .blok-dilapor[data-blok="${blokId}"]`).waitFor()
  await gambar('12-admin-dokumen')
  console.log('ok    maklum balas membuka soalan yang tepat')

  await h.goto(`${WEB}/admin/`)
  await h.locator('#fail').setInputFiles(join(akar, 'data/kurikulum/KSSR2017/BM_SK/tahun-1.json'))
  await h.getByText(/0 SP baharu, 0 berubah/).waitFor()
  await gambar('12-admin-kurikulum')
  await h.locator('#fail').setInputFiles({ name: 'rosak.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await h.getByText('bukan JSON yang sah').waitFor()
  console.log('ok    pratonton import kurikulum')
  assert.deepEqual(ralat, [])
} finally {
  await pelayar.close()
}
