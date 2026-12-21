import { HalamanTeks } from '../../komponen/HalamanTeks.tsx'

export const metadata = { title: 'Dasar Privasi · Bahan Cikgu' }

export default function Privasi() {
  return (
    <HalamanTeks tajuk="Dasar Privasi" bahagian={[
      { tajuk: 'Maklumat yang kami simpan', isi: <p>Nama dan emel daripada akaun Google anda, nama sekolah jika anda mengisinya, Tahun yang anda ajar, serta bahan dan maklum balas yang anda hasilkan di sini.</p> },
      { tajuk: 'Maklumat yang tidak kami baca', isi: <p>Kami tidak meminta akses kepada Gmail atau Google Drive anda. Jangan masukkan maklumat peribadi murid ke dalam nota atau bahan.</p> },
      { tajuk: 'Penjanaan dengan AI', isi: <p>Pilihan anda, nota jana semula dan kandungan bahan dihantar kepada penyedia model AI untuk menjana dan menyemak bahan.</p> },
      { tajuk: 'Siapa yang boleh melihat', isi: <p>Hanya anda boleh membuka bahan anda. Admin boleh membuka bahan untuk menyemak laporan kesilapan.</p> },
      { tajuk: 'Kuki', isi: <p>Kami menggunakan satu kuki untuk mengekalkan sesi log masuk anda. Suntingan yang belum dihantar disimpan sementara dalam pelayar anda.</p> },
      { tajuk: 'Memadam bahan', isi: <p>Anda boleh memadam mana-mana bahan daripada menu dalam bahan tersebut. Fail yang dieksport turut dipadam.</p> },
    ]} />
  )
}
