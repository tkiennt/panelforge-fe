import { formatWorkDeadline, workDaysRemaining } from '@/shared/lib/workDisplay';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { isLettererLot, todosFromEditions, todosFromLots } from '@/shared/lib/myTodos';

export interface DueInfo {
  days: number;
  formattedDate: string;
  label: string;
  level: 'bad' | 'warn' | 'todo';
  groupKey: 'groupOverdue' | 'groupIn3Days' | 'groupInWeek' | 'groupAfterWeek' | 'groupNoDue';
}

export interface LettererTodo {
  id: string;
  kind?: 'lot' | 'edition';
  level: 'bad' | 'warn' | 'todo';
  title: string;
  description: string;
  seriesId: string;
  seriesTitle: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle?: string | null;
  lotId?: string;
  pages?: number[];
  editionId?: string;
  languageCode?: string;
  chipLabel?: string;
  chipTone?: 'danger' | 'info' | 'success' | 'warning';
  pageNumber?: number;
  dueDate?: string | null;
  dueInfo?: DueInfo | null;
  actionLabel: string;
  targetUrl: string;
  isEditorReviewRequested?: boolean;
}

export interface LettererKpis {
  readyCount: number;
  reworkCount: number;
  reviewCount: number;
  draftEditionsCount: number;
}

export interface UseLettererTodosResult {
  todos: LettererTodo[];
  kpis: LettererKpis;
  editionTasks: EditionTaskDto[];
  lots: MyTaskLotDto[];
  seriesIdsWithWork: Set<string>;
  seriesTodoCounts: Record<string, number>;
  isLoading: boolean;
  isError: boolean;
  refetch: () => void;
  isLotsLoading: boolean;
  isLotsError: boolean;
  refetchLots: () => void;
  isEditionsLoading: boolean;
  isEditionsError: boolean;
  refetchEditions: () => void;
}

export const getLanguageDisplayName = (code: string, lang = 'vi'): string => {
  const map: Record<string, { vi: string; en: string }> = {
    vi: { vi: 'Tiếng Việt', en: 'Vietnamese' },
    en: { vi: 'Tiếng Anh', en: 'English' },
    ja: { vi: 'Tiếng Nhật', en: 'Japanese' },
    ko: { vi: 'Tiếng Hàn', en: 'Korean' },
    zh: { vi: 'Tiếng Trung', en: 'Chinese' },
    fr: { vi: 'Tiếng Pháp', en: 'French' },
    es: { vi: 'Tiếng Tây Ban Nha', en: 'Spanish' },
    de: { vi: 'Tiếng Đức', en: 'German' },
  };
  const item = map[code.toLowerCase()];
  if (item) return lang === 'en' ? item.en : item.vi;
  try {
    const dn = new Intl.DisplayNames([lang], { type: 'language' });
    return dn.of(code) || code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
};

export { isLettererLot };

export function computeDueInfo(
  dueDate?: string | null,
  t?: (key: string, opts?: any) => string,
): DueInfo | null {
  if (!dueDate) return null;
  const d = new Date(dueDate);
  if (Number.isNaN(d.getTime())) return null;

  const diffDays = workDaysRemaining(d);
  const formattedDate = formatWorkDeadline(d);

  let level: 'bad' | 'warn' | 'todo' = 'todo';
  let groupKey: DueInfo['groupKey'] = 'groupNoDue';
  let label = '';

  const tFn =
    t ||
    ((k: string, opts?: any) =>
      opts && typeof opts === 'object' && opts.defaultValue ? opts.defaultValue : k);

  if (diffDays < 0) {
    level = 'bad';
    groupKey = 'groupOverdue';
    label = `${tFn('letterer.todos.overdueDays', { days: -diffDays, defaultValue: `Quá hạn ${-diffDays} ngày` })} · ${formattedDate}`;
  } else if (diffDays === 0) {
    level = 'warn';
    groupKey = 'groupIn3Days';
    label = `${tFn('letterer.todos.dueToday', { defaultValue: 'Hạn hôm nay' })} · ${formattedDate}`;
  } else if (diffDays === 1) {
    level = 'warn';
    groupKey = 'groupIn3Days';
    label = `${tFn('letterer.todos.dueTomorrow', { defaultValue: 'Hạn ngày mai' })} · ${formattedDate}`;
  } else if (diffDays <= 3) {
    level = 'warn';
    groupKey = 'groupIn3Days';
    label = `${tFn('letterer.todos.daysLeft', { days: diffDays, defaultValue: `Còn ${diffDays} ngày` })} · ${formattedDate}`;
  } else if (diffDays <= 7) {
    level = 'todo';
    groupKey = 'groupInWeek';
    label = `${tFn('letterer.todos.daysLeft', { days: diffDays, defaultValue: `Còn ${diffDays} ngày` })} · ${formattedDate}`;
  } else {
    level = 'todo';
    groupKey = 'groupAfterWeek';
    label = `${tFn('letterer.todos.daysLeft', { days: diffDays, defaultValue: `Còn ${diffDays} ngày` })} · ${formattedDate}`;
  }

  return { days: diffDays, formattedDate, level, groupKey, label };
}

export function useLettererTodos(workspaceId: string): UseLettererTodosResult {
  const { t, lang } = useTranslation('workspace');

  const lotsQuery = useQuery({
    queryKey: ['letterer-task-lots', workspaceId],
    queryFn: () => assignmentService.getMyTaskLots(workspaceId, { includeCompleted: false }),
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const editionsQuery = useQuery({
    queryKey: ['letterer-edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const result = useMemo(() => {
    const lots = lotsQuery.data ?? [];
    const editions = editionsQuery.data ?? [];
    const lettererLots = lots.filter(isLettererLot);
    const wsEditions = editions.filter((ed) => ed.workspaceId === workspaceId);

    // CTR-02: đọc chung mô hình việc với Bàn việc của tôi; ở đây chỉ tách mỗi lô thành dòng theo trạng thái trang.
    const shared = [
      ...todosFromLots(workspaceId, '', lettererLots),
      ...todosFromEditions(wsEditions).filter((item) => item.edition?.status === 'Draft'),
    ];

    const todos: LettererTodo[] = [];
    let readyCount = 0;
    let reworkCount = 0;
    let reviewCount = 0;
    const seriesIdsWithWork = new Set<string>(
      [...lettererLots, ...wsEditions].map((item) => item.seriesId),
    );
    const seriesTodoCounts: Record<string, number> = {};
    const push = (todo: LettererTodo) => {
      todos.push(todo);
      seriesTodoCounts[todo.seriesId] = (seriesTodoCounts[todo.seriesId] || 0) + 1;
    };

    for (const item of shared) {
      const base = {
        seriesId: item.seriesId,
        seriesTitle: item.seriesTitle,
        chapterId: item.chapterId,
        chapterNumber: item.chapterNumber,
        chapterTitle: item.chapterTitle,
        dueDate: item.dueDate,
        dueInfo: computeDueInfo(item.dueDate, t),
      };

      if (item.kind === 'edition' && item.edition) {
        const ed = item.edition;
        const langName = getLanguageDisplayName(ed.languageCode, lang);
        const rework = item.bucket === 'rework';
        push({
          ...base,
          id: `ed-${ed.editionId}-${rework ? 'rework' : 'draft'}`,
          kind: 'edition',
          editionId: ed.editionId,
          languageCode: ed.languageCode,
          level: rework ? 'bad' : 'warn',
          chipLabel: rework
            ? t('letterer.todos.chipRework', 'Cần sửa')
            : t('letterer.todos.chipDoing', 'Đang làm'),
          chipTone: rework ? 'danger' : 'info',
          title: rework
            ? t('letterer.todos.reworkEdition', {
                lang: langName,
                defaultValue: `Sửa bản dịch ${langName} theo Editor`,
              })
            : t('letterer.todos.translateEdition', {
                lang: langName,
                defaultValue: `Dịch ${langName}`,
              }),
          description: `Ch.${ed.chapterNumber} · ${ed.pageCount} ${t('letterer.todos.pages', 'trang')}`,
          actionLabel: t('letterer.todos.actionOpenTranslation', 'Mở bàn dịch'),
          targetUrl: buildLettererDeskUrl(workspaceId, ed.seriesId, {
            chapterId: ed.chapterId,
            lang: ed.languageCode,
          }),
          isEditorReviewRequested: rework || undefined,
        });
        continue;
      }

      if (item.kind !== 'lot' || !item.lot) continue;
      const lotId = item.lot.id;
      const { rework, inProgress, ready, review } = item.pagesByState;
      readyCount += inProgress.length + ready.length;
      reworkCount += rework.length;
      reviewCount += review.length;

      const rows: Array<{
        pages: number[];
        suffix: string;
        level: LettererTodo['level'];
        chipLabel: string;
        chipTone: LettererTodo['chipTone'];
        title: string;
        actionLabel: string;
        isEditorReviewRequested?: boolean;
      }> = [
        {
          pages: rework,
          suffix: 'rework',
          level: 'bad',
          chipLabel: t('letterer.todos.chipRework', 'Cần sửa'),
          chipTone: 'danger',
          title: t('letterer.todos.reworkLettering', 'Sửa chữ theo yêu cầu của Editor'),
          actionLabel: t('letterer.todos.actionOpen', 'Mở'),
          isEditorReviewRequested: true,
        },
        {
          pages: inProgress,
          suffix: 'inprogress',
          level: 'warn',
          chipLabel: t('letterer.todos.chipDoing', 'Đang làm'),
          chipTone: 'info',
          title: t('letterer.todos.inProgressLettering', 'Đặt chữ đang làm'),
          actionLabel: t('letterer.todos.actionContinue', 'Làm tiếp'),
        },
        {
          pages: ready,
          suffix: 'ready',
          level: 'todo',
          chipLabel: t('letterer.todos.chipReady', 'Sẵn sàng'),
          chipTone: 'success',
          title: t('letterer.todos.readyLettering', 'Trang đã duyệt bố cục — có thể đặt chữ'),
          actionLabel: t('letterer.todos.actionStart', 'Bắt đầu'),
        },
      ];

      for (const row of rows) {
        if (row.pages.length === 0) continue;
        const firstPage = row.pages[0];
        push({
          ...base,
          id: `lot-${lotId}-${row.suffix}`,
          kind: 'lot',
          lotId,
          pages: row.pages,
          level: row.level,
          chipLabel: row.chipLabel,
          chipTone: row.chipTone,
          title: row.title,
          description: `Ch.${item.chapterNumber} · ${formatPageRange(row.pages, lang)}`,
          pageNumber: firstPage,
          actionLabel: row.actionLabel,
          targetUrl: buildLettererDeskUrl(workspaceId, item.seriesId, {
            chapterId: item.chapterId,
            page: firstPage,
          }),
          ...(row.isEditorReviewRequested ? { isEditorReviewRequested: true } : {}),
        });
      }
    }
    const draftEditionsCount = shared.filter((item) => item.kind === 'edition').length;
    const levelOrder: Record<string, number> = { bad: 0, warn: 1, todo: 2 };
    todos.sort((a, b) => {
      const aDays = a.dueInfo ? a.dueInfo.days : 999999;
      const bDays = b.dueInfo ? b.dueInfo.days : 999999;
      if (aDays !== bDays) {
        return aDays - bDays;
      }
      return levelOrder[a.level] - levelOrder[b.level];
    });

    return {
      todos,
      kpis: {
        readyCount,
        reworkCount,
        reviewCount,
        draftEditionsCount,
      },
      editionTasks: wsEditions,
      lots: lettererLots,
      seriesIdsWithWork,
      seriesTodoCounts,
    };
  }, [lotsQuery.data, editionsQuery.data, workspaceId, t, lang]);

  return {
    ...result,
    isLoading: lotsQuery.isLoading || editionsQuery.isLoading,
    isError: lotsQuery.isError || editionsQuery.isError,
    refetch: () => {
      void lotsQuery.refetch();
      void editionsQuery.refetch();
    },
    isLotsLoading: lotsQuery.isLoading,
    isLotsError: lotsQuery.isError,
    refetchLots: () => {
      void lotsQuery.refetch();
    },
    isEditionsLoading: editionsQuery.isLoading,
    isEditionsError: editionsQuery.isError,
    refetchEditions: () => {
      void editionsQuery.refetch();
    },
  };
}
