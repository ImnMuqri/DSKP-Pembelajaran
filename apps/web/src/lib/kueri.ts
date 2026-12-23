'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { SUBJEK, type DokumenPenuh, type Jenis, type Pengguna, type PokokKurikulum, type Produk, type SenaraiDokumen } from '@bahan/kongsi'
import { RalatApi, api } from './api.ts'
import type { ItemBayar, KatalogPelan, Rujukan, SebutHarga } from './bayar.ts'

export const useSaya = (o: { tanpaAlih?: boolean } = {}) =>
  useQuery({
    queryKey: ['saya'],
    queryFn: () => api<Pengguna>('/v1/auth/me', { tanpaAlih: o.tanpaAlih }),
    retry: (n, e) => !(e instanceof RalatApi) && n < 2,
    staleTime: 30_000,
  })

/** Seluruh pokok kurikulum satu Tahun (~100 SP), dimuat sekali dan ditapis secara tempatan. */
export const useKurikulum = (tahun: number | null) =>
  useQuery({
    queryKey: ['kurikulum', tahun],
    queryFn: () => api<PokokKurikulum>(`/v1/kurikulum/${SUBJEK}/${tahun}`),
    enabled: tahun !== null,
    staleTime: Infinity,
    gcTime: Infinity,
  })

/** Dokumen penuh. Ditinjau setiap dua saat semasa kerja berjalan atau blok sedang dijana semula. */
export const useDokumen = (id: string | null) =>
  useQuery({
    queryKey: ['dokumen', id],
    queryFn: () => api<DokumenPenuh>(`/v1/generations/${encodeURIComponent(id!)}`),
    enabled: !!id,
    retry: (n, e) => !(e instanceof RalatApi) && n < 2,
    refetchInterval: (q) => {
      const d = q.state.data
      if (!d) return false
      return d.status === 'queued' || d.status === 'running' || d.blokMenunggu.length > 0 ? 2000 : false
    },
  })

export interface TapisPustaka { jenis?: Jenis; tahun?: number; tema?: string; cari?: string; saiz?: number; halaman?: number }

export const useSenarai = (t: TapisPustaka) =>
  useQuery({
    queryKey: ['senarai', t],
    queryFn: () => {
      const q = new URLSearchParams()
      for (const [k, v] of Object.entries(t)) if (v !== undefined && v !== '') q.set(k, String(v))
      return api<SenaraiDokumen>(`/v1/generations?${q}`)
    },
    placeholderData: (lama) => lama,
  })

/** Katalog pelan: awam, jadi tiada lencongan log masuk. Harga mengikut versi harga pengguna. */
export const usePelanKatalog = () =>
  useQuery({ queryKey: ['pelan'], queryFn: () => api<KatalogPelan>('/v1/pelan', { tanpaAlih: true }), staleTime: 60_000 })

/**
 * Sebut harga sebelum bayar (harga promo, tarikh mula, notis rantaian). Tanpa sesi: 401 tanpa alih ke log masuk, dan halaman
 * memakai harga katalog. Ralat 4xx (cth. kod promo tidak sah) tidak dicuba semula.
 */
export const useSebutHarga = (produk: Produk | null, kodPromo: string | undefined) =>
  useQuery({
    queryKey: ['sebut-harga', produk, kodPromo ?? null],
    queryFn: () => api<SebutHarga>('/v1/pembayaran/sebut-harga', { badan: { produk, ...(kodPromo ? { kodPromo } : {}) }, tanpaAlih: true }),
    enabled: produk !== null,
    retry: (n, e) => !(e instanceof RalatApi) && n < 2,
    staleTime: 30_000,
  })

export const useRujukan = () => useQuery({ queryKey: ['rujukan'], queryFn: () => api<Rujukan>('/v1/rujukan') })

export const useSejarahBayar = () => useQuery({ queryKey: ['bayar', 'sejarah'], queryFn: () => api<ItemBayar[]>('/v1/pembayaran') })

/** Kemas kini kad: belian baharu, kemudian ke halaman bayar CHIP. */
export function useKemasKad() {
  return useMutation({
    mutationFn: () => api<{ urlBayar: string }>('/v1/langganan/kad', { kaedah: 'POST', badan: {} }),
    onSuccess: ({ urlBayar }) => window.location.assign(urlBayar),
  })
}

export function useBatalLangganan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api<Pengguna['pelan']>('/v1/langganan/batal', { kaedah: 'POST', badan: {} }),
    onSuccess: (pelan) => {
      qc.setQueryData<Pengguna>(['saya'], (x) => x && { ...x, pelan })
      void qc.invalidateQueries({ queryKey: ['saya'] })
    },
  })
}
