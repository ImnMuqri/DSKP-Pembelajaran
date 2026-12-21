import type { CSSProperties, ReactNode } from 'react'

/** Pose daripada helaian watak yang diluluskan. Tiada pose baharu dilukis secara ad hoc. */
export type Pose = 'melambai' | 'berfikir' | 'ibu-jari' | 'membentang' | 'avatar'

const ALT: Record<Pose, string> = {
  melambai: 'Cikgu Aiman melambai',
  berfikir: 'Cikgu Aiman sedang berfikir',
  'ibu-jari': 'Cikgu Aiman menunjukkan ibu jari',
  membentang: 'Cikgu Aiman membentang',
  avatar: 'Cikgu Aiman',
}

export function Maskot({ pose, lebar, gaya, hiasan }: { pose: Pose; lebar: number; gaya?: CSSProperties; hiasan?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/maskot/aiman-${pose}.png`} alt={hiasan ? '' : ALT[pose]} width={lebar} style={{ height: 'auto', ...gaya }} />
}

/** Tip Cikgu Aiman: avatar bersama satu atau dua ayat. */
export function Tip({ children, ralat, tindakan }: { children: ReactNode; ralat?: boolean; tindakan?: ReactNode }) {
  return (
    <div className={`tip${ralat ? ' tip-ralat' : ''}`} role={ralat ? 'alert' : undefined}>
      <Maskot pose="avatar" lebar={56} hiasan />
      <p style={{ flex: 1 }}>{children}</p>
      {tindakan}
    </div>
  )
}

/** Keadaan ralat: penerangan dalam suara maskot, dengan butang cuba lagi. */
export function RalatAiman({ mesej, cubaLagi }: { mesej: string; cubaLagi?: () => void }) {
  return (
    <Tip ralat tindakan={cubaLagi && <button className="btn btn-garis" onClick={cubaLagi}>Cuba lagi</button>}>
      <strong>Alamak, cikgu.</strong> {mesej}
    </Tip>
  )
}
