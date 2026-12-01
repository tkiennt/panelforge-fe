import { useEffect, useRef } from 'react';
import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr';
import { notifyChapterHubChanged } from './useChapterProductionHub';

/**
 * ASG-05: nghe `ChapterChanged` từ `/api/hubs/production` cho một chương. Mỗi sự kiện phát lại
 * `notifyChapterHubChanged` để các màn đã nghe sự kiện nội bộ (readiness, bảng việc) tự tải lại, và gọi `onChange`
 * (gộp các sự kiện dồn dập trong 500 ms). Hub lỗi thì bỏ qua: màn hình vẫn chạy như trước, chỉ không tự cập nhật.
 */
const hubUrl = () => {
  const apiBase =
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:5044/api';
  return `${apiBase.replace(/\/$/, '')}/hubs/production`;
};

export function useChapterLiveUpdates(chapterId?: string | null, onChange?: () => void) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!chapterId || typeof window === 'undefined') return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const token = localStorage.getItem('token') || localStorage.getItem('pf_token');
    const connection: HubConnection = new HubConnectionBuilder()
      .withUrl(hubUrl(), {
        accessTokenFactory: () => token || '',
        withCredentials: true,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(LogLevel.Warning)
      .build();

    connection.on('ChapterChanged', (event: { chapterId?: string }) => {
      if (event?.chapterId && event.chapterId !== chapterId) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        notifyChapterHubChanged({ chapterId });
        onChangeRef.current?.();
      }, 500);
    });
    connection.onreconnected(() => {
      connection.invoke('JoinChapter', chapterId).catch(() => undefined);
    });

    connection
      .start()
      .then(() => (disposed ? undefined : connection.invoke('JoinChapter', chapterId)))
      .catch(() => undefined);

    return () => {
      disposed = true;
      clearTimeout(timer);
      if (connection.state !== HubConnectionState.Disconnected) {
        connection.stop().catch(() => undefined);
      }
    };
  }, [chapterId]);
}
