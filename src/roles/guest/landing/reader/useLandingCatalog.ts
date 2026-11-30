import { useCallback, useEffect, useRef, useState } from 'react';
import { catalogService } from '@/services/catalog.service';
import {
  fromPublicDetail,
  fromPublicSeries,
  LANDING_MOCK_SERIES,
  mockChapters,
  type LandingChapter,
  type LandingSeries,
} from './landingSeries';

const FETCH_SIZE = 24;

export interface LandingCatalogState {
  series: LandingSeries[];
  loading: boolean;
  /** true khi đang hiện truyện mẫu vì catalog công khai lỗi hoặc chưa có truyện. */
  usingSamples: boolean;
}

/** Danh sách truyện công khai cho landing (BR-24); lỗi hoặc rỗng thì dùng truyện mẫu. */
export function useLandingCatalog(): LandingCatalogState {
  const [state, setState] = useState<LandingCatalogState>({
    series: [],
    loading: true,
    usingSamples: false,
  });

  useEffect(() => {
    let active = true;
    catalogService
      .getPublicSeries({ pageIndex: 1, pageSize: FETCH_SIZE })
      .then((res) => res.items ?? [])
      .catch(() => [])
      .then((items) => {
        if (!active) return;
        setState(
          items.length
            ? { series: items.map(fromPublicSeries), loading: false, usingSamples: false }
            : { series: LANDING_MOCK_SERIES, loading: false, usingSamples: true },
        );
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}

export interface SeriesChaptersState {
  series: LandingSeries | null;
  chapters: LandingChapter[];
  loading: boolean;
  error: boolean;
}

const EMPTY: SeriesChaptersState = { series: null, chapters: [], loading: false, error: false };

/** Chi tiết + danh sách chương của một bộ; chỉ nhận kết quả của lần mở mới nhất. */
export function useSeriesChapters() {
  const [state, setState] = useState<SeriesChaptersState>(EMPTY);
  const seq = useRef(0);

  const load = useCallback(async (base: LandingSeries): Promise<LandingChapter[]> => {
    const id = ++seq.current;
    if (base.source === 'mock') {
      const chapters = mockChapters(base.id);
      setState({ series: base, chapters, loading: false, error: false });
      return chapters;
    }
    setState({ series: base, chapters: [], loading: true, error: false });
    try {
      const detail = await catalogService.getPublicSeriesDetail(base.id);
      const next = fromPublicDetail(base, detail);
      if (id === seq.current) setState({ ...next, loading: false, error: false });
      return next.chapters;
    } catch {
      if (id === seq.current) setState({ series: base, chapters: [], loading: false, error: true });
      return [];
    }
  }, []);

  const clear = useCallback(() => {
    seq.current++;
    setState(EMPTY);
  }, []);

  return { ...state, load, clear };
}
