import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService, type MyTaskLotDto } from '@/services/assignment.service';
import { chapterEditionService, type EditionTaskDto } from '@/services/chapter-edition.service';
import { formatPageRanges } from '@/shared/lib/pageRanges';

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

  const tFn = t || ((k: string, opts?: any) => opts?.defaultValue || k);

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

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['letterer-todos', workspaceId],
    queryFn: async () => {
      const [lots, editions] = await Promise.all([
        assignmentService.getMyTaskLots(workspaceId, { includeCompleted: false }).catch(() => []),
        chapterEditionService.getMyEditionTasks().catch(() => []),
      ]);
      return { lots, editions };
    },
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const result = useMemo(() => {
    const lots = data?.lots ?? [];
    const editions = data?.editions ?? [];

    // 1. Lọc lô công đoạn Chữ (Letterer)
    const lettererLots = lots.filter((lot) => {
      const role = String(lot.assignedRole || '').toUpperCase();
      const stage = (lot.stageName || '').toLowerCase();
      return role === 'LETTERER' || stage.includes('chữ') || stage.includes('letter');
    });

    // 2. Lọc edition theo workspace hiện tại
    const wsEditions = editions.filter((ed) => ed.workspaceId === workspaceId);

    const todos: LettererTodo[] = [];
    let readyCount = 0;
    let reworkCount = 0;
    let reviewCount = 0;
    let draftEditionsCount = 0;

    const seriesIdsWithWork = new Set<string>();
    const seriesTodoCounts: Record<string, number> = {};

    // 3. Xử lý các lô công đoạn Chữ
    for (const lot of lettererLots) {
      seriesIdsWithWork.add(lot.seriesId);

      const tasks = lot.tasks || [];
      const reworkPages: number[] = [];
      const inProgressPages: number[] = [];
      const readyPages: number[] = [];

      for (const cell of tasks) {
        const pageNum = cell.pageNumber ?? 0;
        const st = String(cell.status);

        if (st === 'ReworkRequired' || st === 'ChangesRequested') {
          reworkPages.push(pageNum);
          reworkCount++;
        } else if (st === 'InProgress') {
          inProgressPages.push(pageNum);
          readyCount++;
        } else if (st === 'Submitted' || st === 'UnderReview' || st === 'InReview') {
          reviewCount++;
        } else if (cell.isStartable || st === 'Ready') {
          readyPages.push(pageNum);
          readyCount++;
        }
      }

      const dueInfo = computeDueInfo(lot.dueDate, t);

      // Thêm dòng Bad: Sửa chữ theo yêu cầu của Editor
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
          description: `Ch.${lot.chapterNumber} · Tr.${formatPageRanges(reworkPages)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionOpenCanvas', 'Mở bàn vẽ'),
          targetUrl: `/workspaces/${workspaceId}/series/${lot.seriesId}/letterer?chapter=${lot.chapterId}&lot=${lot.id}`,
          isEditorReviewRequested: true,
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }

      // Thêm dòng Warn: Đặt chữ đang làm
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
          description: `Ch.${lot.chapterNumber} · Tr.${formatPageRanges(inProgressPages)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionOpenCanvas', 'Mở bàn vẽ'),
          targetUrl: `/workspaces/${workspaceId}/series/${lot.seriesId}/letterer?chapter=${lot.chapterId}&lot=${lot.id}`,
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }

      // Thêm dòng Todo: Trang đã duyệt bố cục — có thể đặt chữ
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
          description: `Ch.${lot.chapterNumber} · Tr.${formatPageRanges(readyPages)}`,
          seriesId: lot.seriesId,
          seriesTitle: lot.seriesTitle,
          chapterId: lot.chapterId,
          chapterNumber: lot.chapterNumber,
          chapterTitle: lot.chapterTitle,
          pageNumber: firstPage,
          dueDate: lot.dueDate,
          dueInfo,
          actionLabel: t('letterer.todos.actionOpenCanvas', 'Mở bàn vẽ'),
          targetUrl: `/workspaces/${workspaceId}/series/${lot.seriesId}/letterer?chapter=${lot.chapterId}&lot=${lot.id}`,
        };
        todos.push(todo);
        seriesTodoCounts[lot.seriesId] = (seriesTodoCounts[lot.seriesId] || 0) + 1;
      }
    }

    // 4. Xử lý các edition được giao
    for (const ed of wsEditions) {
      seriesIdsWithWork.add(ed.seriesId);
      const langName = getLanguageDisplayName(ed.languageCode, lang);

      if (ed.status === 'Draft') {
        draftEditionsCount++;
        const targetUrl = `/workspaces/${workspaceId}/series/${ed.seriesId}/chapters/${ed.chapterId}/translations/${ed.languageCode}`;

        if (ed.lastReviewComment) {
          // Bị trả về / cần sửa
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
            description: `Ch.${ed.chapterNumber} · ${ed.pageCount} trang`,
            seriesId: ed.seriesId,
            seriesTitle: ed.seriesTitle,
            chapterId: ed.chapterId,
            chapterNumber: ed.chapterNumber,
            chapterTitle: ed.chapterTitle,
            actionLabel: t('letterer.todos.actionOpenTranslation', 'Mở bản dịch'),
            targetUrl,
            isEditorReviewRequested: true,
            dueDate: null,
            dueInfo: null,
          };
          todos.push(todo);
          seriesTodoCounts[ed.seriesId] = (seriesTodoCounts[ed.seriesId] || 0) + 1;
        } else {
          // Đang dịch
          const todo: LettererTodo = {
            id: `ed-${ed.editionId}-draft`,
            kind: 'edition',
            editionId: ed.editionId,
            languageCode: ed.languageCode,
            level: 'warn',
            chipLabel: t('letterer.todos.chipDoing', 'Đang dịch'),
            chipTone: 'info',
            title: t('letterer.todos.translateEdition', {
              lang: langName,
              defaultValue: `Dịch ${langName}`,
            }),
            description: `Ch.${ed.chapterNumber} · ${ed.pageCount} trang`,
            seriesId: ed.seriesId,
            seriesTitle: ed.seriesTitle,
            chapterId: ed.chapterId,
            chapterNumber: ed.chapterNumber,
            chapterTitle: ed.chapterTitle,
            actionLabel: t('letterer.todos.actionOpenTranslation', 'Mở bản dịch'),
            targetUrl,
            dueDate: null,
            dueInfo: null,
          };
          todos.push(todo);
          seriesTodoCounts[ed.seriesId] = (seriesTodoCounts[ed.seriesId] || 0) + 1;
        }
      }
    }

    // 5. Sắp xếp: hạn gần nhất trước, không có hạn xếp cuối, cùng hạn thì bad < warn < todo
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
  }, [data, workspaceId, t, lang]);

  return {
    ...result,
    isLoading,
    isError,
    refetch,
  };
}
