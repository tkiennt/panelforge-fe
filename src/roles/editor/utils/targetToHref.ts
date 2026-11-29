import type { EditorQueueTarget } from '@/types/editorDashboard';

/**
 * Chuyển đổi EditorQueueTarget thành URL điều hướng theo spec §1.2:
 * - E05 (Bible): /workspaces/:wid/series/:sid/bible (?entry=&rev=)
 * - E08 (Script): /workspaces/:wid/series/:sid/chapters/:cid/script/review
 * - E11 (Layout/Page/Resubmitted/Dispute): /workspaces/:wid/series/:sid/chapters/:cid/review/:taskId (hoặc scroll)
 * - E12 (Translation): /workspaces/:wid/series/:sid/chapters/:cid/reader (?lang=)
 */
export function targetToHref(
  target?: EditorQueueTarget | null,
  workspaceId?: string,
  seriesId?: string,
): string {
  const wid = workspaceId || '';
  if (!wid) return '/workspaces';

  const sid = seriesId || '';
  if (!sid || !target) {
    return `/workspaces/${encodeURIComponent(wid)}/overview`;
  }

  const baseSeries = `/workspaces/${encodeURIComponent(wid)}/series/${encodeURIComponent(sid)}`;

  switch (target.screen) {
    case 'E05': {
      const q = new URLSearchParams();
      if (target.entryId) q.set('entry', target.entryId);
      if (target.revisionId) q.set('rev', target.revisionId);
      const qStr = q.toString();
      return `${baseSeries}/bible${qStr ? `?${qStr}` : ''}`;
    }

    case 'E08': {
      if (target.chapterId) {
        return `${baseSeries}/chapters/${encodeURIComponent(target.chapterId)}/script/review`;
      }
      return `${baseSeries}/bible`;
    }

    case 'E11': {
      if (target.chapterId && target.taskId) {
        return `${baseSeries}/chapters/${encodeURIComponent(target.chapterId)}/review/${encodeURIComponent(target.taskId)}`;
      }
      if (target.chapterId) {
        const qStr = target.page ? `?pageId=${encodeURIComponent(String(target.page))}` : '';
        return `${baseSeries}/chapters/${encodeURIComponent(target.chapterId)}/review/scroll${qStr}`;
      }
      return baseSeries;
    }

    case 'E12': {
      if (target.chapterId) {
        const qStr = target.lang ? `?lang=${encodeURIComponent(target.lang)}` : '';
        return `${baseSeries}/chapters/${encodeURIComponent(target.chapterId)}/reader${qStr}`;
      }
      return baseSeries;
    }

    default:
      return baseSeries;
  }
}
