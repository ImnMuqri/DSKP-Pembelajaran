/** Pembahagian muka surat. Pelayar dan Chromium pekerja mengukur ketinggian, kemudian memanggil fungsi yang sama. */
export interface ItemAliran {
  tinggi: number
  /** Kekal bersama item seterusnya (tajuk bahagian, petikan dengan soalan pertamanya). */
  ikutSeterusnya?: boolean
  mulaHalaman?: boolean
}

export function bahagiHalaman(item: ItemAliran[], tinggiHalaman: number): number[][] {
  const hal: number[][] = []
  let semasa: number[] = []
  let guna = 0
  const tutup = () => {
    if (semasa.length) hal.push(semasa)
    semasa = []
    guna = 0
  }
  for (let i = 0; i < item.length; ) {
    let j = i
    while (item[j]!.ikutSeterusnya && j + 1 < item.length && !item[j + 1]!.mulaHalaman) j++
    const kumpulan = Array.from({ length: j - i + 1 }, (_, k) => i + k)
    const jumlah = kumpulan.reduce((s, k) => s + item[k]!.tinggi, 0)
    if (item[i]!.mulaHalaman) tutup()
    if (jumlah <= tinggiHalaman) {
      if (guna + jumlah > tinggiHalaman) tutup()
      semasa.push(...kumpulan)
      guna += jumlah
    } else {
      // Kumpulan lebih tinggi daripada satu halaman: letak satu demi satu.
      for (const k of kumpulan) {
        if (guna > 0 && guna + item[k]!.tinggi > tinggiHalaman) tutup()
        semasa.push(k)
        guna += item[k]!.tinggi
      }
    }
    i = j + 1
  }
  tutup()
  return hal.length ? hal : [[]]
}
