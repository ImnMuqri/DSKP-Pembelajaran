import { describe, expect, it } from 'vitest'
import { bolehAmbilKunciAwam } from '../src/db/pangkalan.ts'

describe('bolehAmbilKunciAwam', () => {
  it('allows loopback and the Railway private network', () => {
    expect(bolehAmbilKunciAwam('mysql://root:root@127.0.0.1:3307/bahancikgu')).toBe(true)
    expect(bolehAmbilKunciAwam('mysql://root:p@localhost/x')).toBe(true)
    expect(bolehAmbilKunciAwam('mysql://root:p@mysql.railway.internal:3306/railway')).toBe(true)
  })
  it('refuses public hosts, including look-alikes', () => {
    expect(bolehAmbilKunciAwam('mysql://root:p@roundhouse.proxy.rlwy.net:41234/railway')).toBe(false)
    expect(bolehAmbilKunciAwam('mysql://root:p@railway.internal.evil.com/x')).toBe(false)
    expect(bolehAmbilKunciAwam('mysql://root:p@evilrailway.internal/x')).toBe(false)
  })
})
