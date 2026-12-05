import type { EditorDashboardCountsByKind, EditorQueueItem } from '@/types/editorDashboard';
import type { NeedsYouItem } from '@/shared/features/needs-you/NeedsYouPanel';
import { formatRelativeWait } from '@/shared/ui/dashboard/format';
import { describeQueueItem, type QueueTranslateFn } from '@/roles/editor/hooks/editorQueueText';
import { targetToHref } from './targetToHref';

/** Chờ quá 48 giờ thì lên mức gấp như tranh luận. */
export const LONG_WAIT_MS = 48 * 60 * 60 * 1000;

export interface QueueNeedsYouOptions {
  t: QueueTranslateFn;
  lang: string;
  workspaceId: string;
  now: number;
  actionLabel: string;
  /** Cấp Studio ghi tên series ở dòng mô tả; cấp Series thì không cần. */
  withSeriesTitle?: boolean;
}

/** Hàng đợi Editor → dòng của NeedsYouPanel (rose: tranh luận hoặc chờ > 48h, amber: chờ duyệt). */
export function queueToNeedsYouItems(
  queue: EditorQueueItem[],
  { t, lang, workspaceId, now, actionLabel, withSeriesTitle = true }: QueueNeedsYouOptions,
): NeedsYouItem[] {
  return queue.map((item, idx) => {
    const desc = describeQueueItem(item, t, lang);
    const waitedMs = item.waitingSince ? now - new Date(item.waitingSince).getTime() : 0;
    const waitText = item.waitingSince
      ? formatRelativeWait(item.waitingSince, new Date(now), lang)
      : '';
    return {
      id: item.id ?? `do-now-${idx}`,
      severity: item.kind === 'Dispute' || waitedMs > LONG_WAIT_MS ? 'bad' : 'warn',
      title: desc.title,
      description: [withSeriesTitle ? item.seriesTitle : null, desc.subtitle, waitText]
        .filter(Boolean)
        .join(' · '),
      actionLabel,
      href: targetToHref(item.target, workspaceId, item.seriesId),
    };
  });
}

/** Đếm theo loại việc (khoá chữ thường như countsByKind của BE) cho vòng tròn KPI. */
export function countQueueByKind(queue: EditorQueueItem[]): EditorDashboardCountsByKind {
  const counts: EditorDashboardCountsByKind = {
    bible: 0,
    script: 0,
    pencil: 0,
    page: 0,
    resubmitted: 0,
    dispute: 0,
    translation: 0,
  };
  for (const item of queue) {
    const key = item.kind.toLowerCase();
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
