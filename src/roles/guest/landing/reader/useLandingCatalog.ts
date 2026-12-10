import { useCallback, useEffect, useRef, useState } from 'react';
import { catalogService } from '@/services/catalog.service';
import {
  fromPublicDetail,
  fromPublicSeries,
  type LandingChapter,
  type LandingSeries,
} from './landingSeries';

const FETCH_SIZE = 24;

export interface LandingCatalogState {
  series: LandingSeries[];
  loading: boolean;
  /** true khi không tải được catalog công khai (hiện khung lỗi + Thử lại, không thay bằng dữ liệu mẫu). */
  error: boolean;
  reload: () => void;
}

/** Danh sách truyện công khai cho landing (BR-24). Rỗng hoặc lỗi thì giao diện hiện khung trống, không dùng dữ liệu mẫu. */
export function useLandingCatalog(): LandingCatalogState {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({
    series: [] as LandingSeries[],
    loading: true,
    error: false,
  });

  useEffect(() => {
    let active = true;
    setState((prev) => ({ ...prev, loading: true, error: false }));
    catalogService
      .getPublicSeries({ pageIndex: 1, pageSize: FETCH_SIZE })
      .then((res) => {
        if (active)
          setState({
            series: (res.items ?? []).map(fromPublicSeries),
            loading: false,
            error: false,
          });
      })
      .catch(() => {
        if (active) setState({ series: [], loading: false, error: true });
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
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
