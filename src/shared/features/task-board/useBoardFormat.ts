import { useCallback, useMemo } from 'react';
import { useTranslation } from '@/lib/i18n';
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
  const shortDate = useMemo(
    () => new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }),
    [lang],
  );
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

  const formatShort = useCallback(
    (value: string) => shortDate.format(new Date(value)),
    [shortDate],
  );
  const formatLong = useCallback((value: string) => longDate.format(new Date(value)), [longDate]);
  const statusLabel = useCallback((status: string) => t(`taskBoard.status.${status}`), [t]);

  return { t, cellLabel, formatShort, formatLong, statusLabel };
}
