import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// Pekerja sebenar dijalankan dengan tsx, yang menyusun JSX secara berbeza daripada vitest.
it('komponen blok boleh dilukis di bawah tsx seperti dalam pekerja', () => {
  const kod = `
    import { createElement } from 'react'
    import { renderToStaticMarkup } from 'react-dom/server'
    import { BlokPaparan } from '@bahan/blok'
    const blok = { id: 'k1', jenis: 'betul_salah', sp: ['2.1.1'], tp: null, markah: null, imej: null, pernyataan: 'Langit biru.', jawapan: true }
    console.log(renderToStaticMarkup(createElement(BlokPaparan, { blok, salinan: 'murid', no: 1, baris: 1 })))`
  const keluaran = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', kod], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8', stdio: 'pipe' })
  expect(keluaran).toContain('Langit biru.')
})
