/** Pintu bayar: pembalut nipis di sekeliling CHIP supaya pembangunan dan ujian boleh guna yang palsu. */
export interface BelianChip {
  id: string
  /** Status CHIP, cth. 'paid'. */
  status: string
  amaunSen: number
  rujukan: string
  kaedah: string | null
  tokenBerulang: boolean
  kadAkhir4: string | null
  kadTamat: string | null
}

export interface PintuBayar {
  ciptaBelian(a: {
    rujukan: string
    amaunSen: number
    emel: string
    produk: string
    simpanKad: boolean
    urlBerjaya: string
    urlGagal: string
    urlPanggilan: string
  }): Promise<{ id: string; urlBayar: string }>
  dapatBelian(id: string): Promise<BelianChip>
  caj(tokenId: string, a: { rujukan: string; amaunSen: number; produk: string }): Promise<BelianChip>
  sahkanPanggilan(badanMentah: Buffer, tandatangan: string | undefined): boolean
}
