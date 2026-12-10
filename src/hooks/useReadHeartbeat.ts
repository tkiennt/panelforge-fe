import { useEffect, useRef } from 'react';
import { catalogService } from '@/services/catalog.service';

export const HEARTBEAT_INTERVAL_MS = 15_000;

const newSessionId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

interface Options {
  chapterId?: string | null;
  language?: string | null;
  /** Trang đang xem, đếm từ 0. */
  pageIndex: number;
  totalPages: number;
  /** Chỉ gửi khi người xem thực sự đọc được chương (đã tải xong, không bị paywall chặn toàn bộ). */
  enabled: boolean;
  /** Continuous readers report actual completion. Legacy readers infer it from pagination. */
  completed?: boolean;
}

/**
 * RDR-03 (BR-32): gửi beacon đọc cho một phiên mở chương — khi mở, mỗi 15 giây lúc tab đang hiển thị, ngay khi tới
 * trang cuối, và lần cuối khi ẩn tab / rời chương. Thời gian đọc chỉ đếm lúc tab hiển thị và gửi dạng lũy kế,
 * nên beacon trễ hoặc mất không làm sai số liệu. Lỗi mạng bị bỏ qua: đây là số liệu thống kê, không chặn việc đọc.
 */
export function useReadHeartbeat({
  chapterId,
  language,
  pageIndex,
  totalPages,
  enabled,
  completed,
}: Options) {
  const state = useRef({
    chapterId: null as string | null,
    language: undefined as string | undefined,
    sessionId: '',
    dwellMs: 0,
    visibleSince: 0,
    maxPage: 0,
    completed: false,
    sentCompleted: false,
  });
  const send = useRef((keepalive: boolean) => {
    const s = state.current;
    const id = s.chapterId;
    if (!id || !s.sessionId) return;
    const now = Date.now();
    if (s.visibleSince) {
      s.dwellMs += now - s.visibleSince;
      s.visibleSince = document.visibilityState === 'visible' ? now : 0;
    }
    catalogService
      .sendReadHeartbeat(
        id,
        {
          sessionId: s.sessionId,
          pageIndex: s.maxPage,
          dwellSeconds: Math.round(s.dwellMs / 1000),
          completed: s.completed,
          platform: 'web',
          languageCode: s.language,
        },
        keepalive,
      )
      .catch(() => undefined);
  });

  // Phiên mới cho mỗi (chương, ngôn ngữ); rời đi thì gửi beacon cuối của phiên cũ.
  useEffect(() => {
    if (!enabled || !chapterId) return;
    state.current = {
      chapterId,
      language: language ?? undefined,
      sessionId: newSessionId(),
      dwellMs: 0,
      visibleSince: document.visibilityState === 'visible' ? Date.now() : 0,
      maxPage: 0,
      completed: false,
      sentCompleted: false,
    };
    const sender = send.current;
    sender(false);

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') sender(false);
    }, HEARTBEAT_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sender(true);
      else if (!state.current.visibleSince) state.current.visibleSince = Date.now();
    };
    const onPageHide = () => sender(true);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      sender(true);
      state.current.sessionId = '';
    };
  }, [enabled, chapterId, language]);

  // Theo dõi trang xa nhất; tới trang cuối thì báo ngay "đọc hết" một lần.
  useEffect(() => {
    const s = state.current;
    if (!enabled || !s.sessionId || totalPages <= 0) return;
    s.maxPage = Math.max(s.maxPage, Math.min(pageIndex, totalPages - 1));
    if (completed ?? s.maxPage >= totalPages - 1) s.completed = true;
    if (s.completed && !s.sentCompleted) {
      s.sentCompleted = true;
      send.current(false);
    }
  }, [enabled, pageIndex, totalPages, completed]);
}
