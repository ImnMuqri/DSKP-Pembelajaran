'use client'
import type { RingkasanPelan } from '@bahan/kongsi'
import { mesejRalat } from '../lib/api.ts'
import { rm, tarikhBM } from '../lib/bayar.ts'
import { useKemasKad } from '../lib/kueri.ts'
import { Dialog } from './Dialog.tsx'
import { Tip } from './Maskot.tsx'

/** Kemas kini kad ialah satu bayaran, jadi nyatakan amaun dan untuk apa sebelum ke CHIP. */
export function DialogKad({ pelan, tutup }: { pelan: RingkasanPelan; tutup: () => void }) {
  const kad = useKemasKad()
  const gagal = pelan.status === 'gagal_bayar'
  return (
    <Dialog tajuk="Kemas kini kad" tutup={tutup}>
      <p>
        {gagal
          ? <>Anda akan bayar pembaharuan yang tertunggak, <strong>{rm(pelan.hargaSen)}</strong>, dengan kad baharu.</>
          : <>Anda akan bayar tempoh seterusnya, <strong>{rm(pelan.hargaSen)}</strong>, sekarang dengan kad baharu. Ia bermula pada {tarikhBM(pelan.tamatPada)}.</>}
      </p>
      <p className="redup" style={{ marginTop: 8 }}>Kad baharu disimpan untuk auto-baharu.</p>
      {kad.error && <div style={{ marginTop: 12 }}><Tip ralat>{mesejRalat(kad.error)}</Tip></div>}
      <div className="dialog-tindakan">
        <button type="button" className="btn btn-garis" onClick={tutup}>Batal</button>
        <button type="button" className="btn btn-utama btn-kecil" disabled={kad.isPending || kad.isSuccess} onClick={() => kad.mutate()}>
          {kad.isPending || kad.isSuccess ? 'Membawa ke pembayaran…' : `Bayar ${rm(pelan.hargaSen)}`}
        </button>
      </div>
    </Dialog>
  )
}
