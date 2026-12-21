import { HalamanTeks } from '../../komponen/HalamanTeks.tsx'

export const metadata = { title: 'Terma · Bahan Cikgu' }

export default function Terma() {
  return (
    <HalamanTeks tajuk="Terma" bahagian={[
      { tajuk: 'Tujuan', isi: <p>Bahan Cikgu membantu guru menyediakan bahan pengajaran Bahasa Melayu berpandukan DSKP. Ia bukan produk rasmi Kementerian Pendidikan Malaysia.</p> },
      { tajuk: 'Semak sebelum guna', isi: <p>Bahan dijana oleh AI dan mungkin mengandungi kesilapan. Sila baca dan semak setiap bahan serta skema jawapannya sebelum digunakan di dalam kelas.</p> },
      { tajuk: 'Penggunaan bahan', isi: <p>Anda boleh mencetak, menyunting dan menggunakan bahan yang anda jana untuk pengajaran anda.</p> },
      { tajuk: 'Had penggunaan', isi: <p>Setiap akaun mempunyai kuota janaan harian. Had ini boleh berubah.</p> },
      { tajuk: 'Penggunaan yang tidak dibenarkan', isi: <p>Jangan gunakan perkhidmatan ini untuk menghasilkan kandungan yang menyalahi undang-undang atau tidak sesuai untuk murid.</p> },
    ]} />
  )
}
