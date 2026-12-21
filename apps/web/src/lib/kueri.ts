'use client'
import { useQuery } from '@tanstack/react-query'
import { SUBJEK, type DokumenPenuh, type Jenis, type Pengguna, type PokokKurikulum, type SenaraiDokumen } from '@bahan/kongsi'
import { RalatApi, api } from './api.ts'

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
