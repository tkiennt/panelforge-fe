import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { buildArtistDeskUrl } from '@/app/routePaths';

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

export const isLettererLot = (lot: Pick<MyTaskLotDto, 'assignedRole' | 'stageName'>) => {
  const role = String(lot.assignedRole || '').toUpperCase();
  const stage = (lot.stageName || '').toLowerCase();
  return role === 'LETTERER' || stage.includes('chữ') || stage.includes('letter');
};

export function computeDueInfo(
  dueDate?: string | null,
  t?: (key: string, opts?: any) => string,
): DueInfo | null {
  if (!dueDate) return null;
  const d = new Date(dueDate.length === 10 ? `${dueDate}T00:00:00` : dueDate);
  if (Number.isNaN(d.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  const dayStr = String(d.getDate()).padStart(2, '0');
  const monthStr = String(d.getMonth() + 1).padStart(2, '0');
  const formattedDate = `${dayStr}/${monthStr}`;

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

    const todos: LettererTodo[] = [];
    let readyCount = 0;
    let reworkCount = 0;
    let reviewCount = 0;
    let draftEditionsCount = 0;

    const seriesIdsWithWork = new Set<string>();
    const seriesTodoCounts: Record<string, number> = {};

    for (const lot of lettererLots) {
      seriesIdsWithWork.add(lot.seriesId);

      const tasks = lot.tasks || [];
      const reworkPages: number[] = [];
      const inProgressPages: number[] = [];
      const readyPages: number[] = [];

      for (const cell of tasks) {
        if (cell.pageNumber == null || cell.pageNumber <= 0) continue;
        const pageNum = cell.pageNumber;
        const st = cell.status;

        if (st === 'ReworkRequired') {
          reworkPages.push(pageNum);
          reworkCount++;
        } else if (st === 'InProgress') {
          inProgressPages.push(pageNum);
          readyCount++;
        } else if (st === 'Submitted' || st === 'UnderReview') {
          reviewCount++;
        } else if (cell.isStartable) {
          readyPages.push(pageNum);
          readyCount++;
        }
      }

      const dueInfo = computeDueInfo(lot.dueDate, t);

      if (reworkPages.length > 0) {
        const firstPage = reworkPages[0];
        const todo: LettererTodo = {
          id: `lot-${lot.id}-rework`,
          kind: 'lot',
          lotId: lot.id,
          pages: reworkPages,
          level: 'bad',
          chipLabel: t('letterer.todos.chipRework', 'Cần sửa'),
          chipTone: 'danger',
          title: t('letterer.todos.reworkLettering', 'Sửa chữ theo yêu cầu của Editor'),
          description: `Ch.${lot.chapterNumber} · ${formatPageRange(reworkPages, lang)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionOpen', 'Mở'),
          targetUrl: buildArtistDeskUrl(workspaceId, lot.seriesId, {
            chapterId: lot.chapterId,
            page: firstPage,
            tab: 'lettering',
          }),
          isEditorReviewRequested: true,
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }

      if (inProgressPages.length > 0) {
        const firstPage = inProgressPages[0];
        const todo: LettererTodo = {
          id: `lot-${lot.id}-inprogress`,
          kind: 'lot',
          lotId: lot.id,
          pages: inProgressPages,
          level: 'warn',
          chipLabel: t('letterer.todos.chipDoing', 'Đang làm'),
          chipTone: 'info',
          title: t('letterer.todos.inProgressLettering', 'Đặt chữ đang làm'),
          description: `Ch.${lot.chapterNumber} · ${formatPageRange(inProgressPages, lang)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionContinue', 'Làm tiếp'),
          targetUrl: buildArtistDeskUrl(workspaceId, lot.seriesId, {
            chapterId: lot.chapterId,
            page: firstPage,
            tab: 'lettering',
          }),
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }

      if (readyPages.length > 0) {
        const firstPage = readyPages[0];
        const todo: LettererTodo = {
          id: `lot-${lot.id}-ready`,
          kind: 'lot',
          lotId: lot.id,
          pages: readyPages,
          level: 'todo',
          chipLabel: t('letterer.todos.chipReady', 'Sẵn sàng'),
          chipTone: 'success',
          title: t('letterer.todos.readyLettering', 'Trang đã duyệt bố cục — có thể đặt chữ'),
          description: `Ch.${lot.chapterNumber} · ${formatPageRange(readyPages, lang)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionStart', 'Bắt đầu'),
          targetUrl: buildArtistDeskUrl(workspaceId, lot.seriesId, {
            chapterId: lot.chapterId,
            page: firstPage,
            tab: 'lettering',
          }),
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }
    }

    for (const ed of wsEditions) {
      seriesIdsWithWork.add(ed.seriesId);
      const langName = getLanguageDisplayName(ed.languageCode, lang);

      if (ed.status === 'Draft') {
        draftEditionsCount++;
        const targetUrl = `/workspaces/${workspaceId}/series/${ed.seriesId}/chapters/${ed.chapterId}/translate/${ed.languageCode}`;

        if (ed.lastReviewComment) {
          const todo: LettererTodo = {
            id: `ed-${ed.editionId}-rework`,
            kind: 'edition',
            editionId: ed.editionId,
            languageCode: ed.languageCode,
            level: 'bad',
            chipLabel: t('letterer.todos.chipRework', 'Cần sửa'),
            chipTone: 'danger',
            title: t('letterer.todos.reworkEdition', {
              lang: langName,
              defaultValue: `Sửa bản dịch ${langName} theo Editor`,
            }),
            description: `Ch.${ed.chapterNumber} · ${ed.pageCount} ${t('letterer.todos.pages', 'trang')}`,
            seriesId: ed.seriesId,
            seriesTitle: ed.seriesTitle,
            chapterId: ed.chapterId,
            chapterNumber: ed.chapterNumber,
            chapterTitle: ed.chapterTitle,
            actionLabel: t('letterer.todos.actionOpenTranslation', 'Mở bàn dịch'),
            targetUrl,
            isEditorReviewRequested: true,
            dueDate: null,
            dueInfo: null,
          };
          todos.push(todo);
          seriesTodoCounts[ed.seriesId] = (seriesTodoCounts[ed.seriesId] || 0) + 1;
        } else {
          const todo: LettererTodo = {
            id: `ed-${ed.editionId}-draft`,
            kind: 'edition',
            editionId: ed.editionId,
            languageCode: ed.languageCode,
            level: 'warn',
            chipLabel: t('letterer.todos.chipDoing', 'Đang làm'),
            chipTone: 'info',
            title: t('letterer.todos.translateEdition', {
              lang: langName,
              defaultValue: `Dịch ${langName}`,
            }),
            description: `Ch.${ed.chapterNumber} · ${ed.pageCount} ${t('letterer.todos.pages', 'trang')}`,
            seriesId: ed.seriesId,
            seriesTitle: ed.seriesTitle,
            chapterId: ed.chapterId,
            chapterNumber: ed.chapterNumber,
            chapterTitle: ed.chapterTitle,
            actionLabel: t('letterer.todos.actionOpenTranslation', 'Mở bàn dịch'),
            targetUrl,
            dueDate: null,
            dueInfo: null,
          };
          todos.push(todo);
          seriesTodoCounts[ed.seriesId] = (seriesTodoCounts[ed.seriesId] || 0) + 1;
        }
      }
    }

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
