export interface SeriesStorageDto {
  seriesId: string;
  provider: string;
  bucket: string;
  usedGb: number;
  quotaGb: number;
}

const isMock = (): boolean => {
  return import.meta.env.VITE_PENDING_API_MOCK === 'true';
};

export const revenuePendingAdapter = {
  /**
   * GET /api/series/{id}/storage (C2a)
   */
  getSeriesStorage: async (seriesId: string): Promise<SeriesStorageDto | null> => {
    if (isMock()) {
      return {
        seriesId,
        provider: 'Cloudflare R2',
        bucket: 'pf-kiem-si-gio',
        usedGb: 38,
        quotaGb: 100,
      };
    }
    return null;
  },
};
