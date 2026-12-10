import type { EditorQueueTarget } from '@/types/editorDashboard';
import { buildChapterProductionUrl, buildScriptEditorUrl } from '@/app/routePaths';

/**
 * Chuyển đổi EditorQueueTarget thành URL điều hướng theo spec §1.2:
 * - E05 (Bible): /workspaces/:wid/series/:sid/bible (?entry=&rev=)
 * - E08 (Script): /workspaces/:wid/series/:sid/chapters/:cid/script/review
 * - E11: ô lưới V3 → production?chapter=&tab=review&page=; assignment V2 → chapters/:cid/review/:assignmentId
 * - E12 (Translation): /workspaces/:wid/series/:sid/production?chapter=&tab=translations&lang=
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
        return buildScriptEditorUrl(wid, sid, { chapterId: target.chapterId });
      }
      return `${baseSeries}/bible`;
    }

    case 'E11': {
      if (!target.chapterId) return baseSeries;
      if (target.source === 'assignment' && target.assignmentId) {
        return `${baseSeries}/chapters/${encodeURIComponent(target.chapterId)}/review/${encodeURIComponent(target.assignmentId)}`;
      }
      return buildChapterProductionUrl(wid, sid, {
        chapterId: target.chapterId,
        tab: 'review',
        page: target.page,
      });
    }

    case 'E12': {
      if (target.chapterId) {
        return buildChapterProductionUrl(wid, sid, {
          chapterId: target.chapterId,
          tab: 'translations',
          lang: target.lang,
        });
      }
      return baseSeries;
    }

    default:
      return baseSeries;
  }
}
