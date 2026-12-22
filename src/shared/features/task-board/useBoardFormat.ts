import { useCallback, useMemo } from 'react';
import { useTranslation } from '@/lib/i18n';
import { formatWorkDayMonth, formatWorkDeadline } from '@/shared/lib/workDisplay';
import type { SurfaceTone } from '@/shared/ui';
import type { BibleWorkCellDto, SeriesActiveTaskDto } from '@/types/pipeline';

export const STATUS_TONES: Record<string, SurfaceTone> = {
  Unassigned: 'neutral',
  Assigned: 'info',
  InProgress: 'info',
  Submitted: 'warning',
  UnderReview: 'warning',
  ReworkRequired: 'danger',
  Approved: 'success',
  Cancelled: 'neutral',
};

export function useBoardFormat() {
  const { t, lang } = useTranslation('workspace');
  const longDate = useMemo(
    () => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  );

  const cellLabel = useCallback(
    (
      task: Pick<SeriesActiveTaskDto, 'chapterNumber' | 'pageNumber'> & {
        bibleCell?: BibleWorkCellDto;
      },
    ) =>
      task.bibleCell && task.bibleCell.kind !== 'GateBlock'
        ? `${task.bibleCell.entryName ?? ''}${task.bibleCell.stageName ? ` · ${task.bibleCell.stageName}` : ''}`
        : task.pageNumber != null
          ? t('taskBoard.cell.chapterPage', { chapter: task.chapterNumber, page: task.pageNumber })
          : t('taskBoard.cell.chapter', { chapter: task.chapterNumber }),
    [t],
  );

  // Cùng định dạng hạn với mọi màn khác (dd/MM/yyyy theo múi giờ studio).
  const formatShort = useCallback((value: string) => formatWorkDeadline(value, lang), [lang]);
  /** Trên thẻ hẹp: chỉ ngày/tháng, năm nằm ở gợi ý khi rê chuột. */
  const formatDayMonth = useCallback((value: string) => formatWorkDayMonth(value, lang), [lang]);
  const formatLong = useCallback((value: string) => longDate.format(new Date(value)), [longDate]);
  const statusLabel = useCallback((status: string) => t(`taskBoard.status.${status}`), [t]);

  return { t, cellLabel, formatShort, formatDayMonth, formatLong, statusLabel };
}
