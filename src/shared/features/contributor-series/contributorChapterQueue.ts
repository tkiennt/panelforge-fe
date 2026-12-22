import {
  buildArtistDeskUrl,
  buildChapterProductionUrl,
  buildLettererDeskUrl,
  buildScriptEditorUrl,
} from '@/app/routePaths';
import type { ChapterDto } from '@/services/chapter.service';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  type ContributorRole,
} from '@/shared/features/production/contributorChapterConfig';
import { isMine, type BoardTask } from '@/shared/features/task-board/taskBoardModel';
import { isLettererLot, sortTodosForList, type MyTodo } from '@/shared/lib/myTodos';
import { chapterStatusToPhase } from '@/shared/lib/productionPhase';
import { workDeadlineBucket } from '@/shared/lib/workDisplay';
import {
  APPROVED_CHAPTER_STATUSES,
  buildChapterRows,
  earliestChapterDue,
} from './contributorSeriesModel';

type ActionKind =
  | 'write'
  | 'draw'
  | 'letter'
  | 'translate'
  | 'viewScript'
  | 'viewProgress'
  | 'viewEditions'
  | 'viewWork'
  | 'read'
  | 'viewChapter';

interface ChapterQueueOptions {
  workspaceId: string;
  seriesId: string;
  viewerId?: string | null;
  role: ContributorRole;
  now: number;
  /** Không gian viết riêng không có sản xuất: mọi chương mở trình soạn. */
  personal?: boolean;
}

const isOpenPage = (task: BoardTask) =>
  !['Unassigned', 'Approved', 'Cancelled', 'Submitted', 'UnderReview'].includes(task.status);

function deskAction(
  todo: MyTodo,
  chapter: ChapterDto,
  tasks: readonly BoardTask[],
  viewerId?: string | null,
): { kind: ActionKind; href: string } | null {
  if (todo.waitingReview) return null;

  const phase = chapterStatusToPhase(chapter.status);
  const frozen = chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen';
  if (
    todo.kind === 'script' &&
    todo.isStartable &&
    !frozen &&
    chapter.scriptStatus !== 'InReview' &&
    phase === 'preProduction'
  ) {
    return { kind: 'write', href: todo.href };
  }
  if (todo.role === 'WRITER') return null;
  if (todo.edition) {
    // Bản nháp có thể vẫn bị khóa ở mọi trang. Chỉ mở bàn trực tiếp khi có một trang làm được.
    const languageCode = todo.edition.languageCode.toLowerCase();
    const ready = tasks.some(
      (task) =>
        task.languageCode?.toLowerCase() === languageCode &&
        isMine(task, viewerId) &&
        isOpenPage(task) &&
        !task.awaitingStageName,
    );
    return ready ? { kind: 'translate', href: todo.href } : null;
  }
  const lot = todo.lot;
  if (!lot || phase !== 'production' || (todo.role === 'ARTIST' && !frozen)) return null;
  const { rework, inProgress, ready } = todo.pagesByState;
  const page = [...rework, ...inProgress, ...ready].find((number) => {
    const task = tasks.find(
      (item) =>
        item.pageNumber === number &&
        item.pipelineStageId === lot.pipelineStageId &&
        isMine(item, viewerId),
    );
    return !task || (isOpenPage(task) && !task.awaitingStageName);
  });
  if (page === undefined) return null;
  const letter = isLettererLot(lot);
  const href = letter
    ? buildLettererDeskUrl(todo.workspaceId, todo.seriesId, { chapterId: chapter.id, page })
    : buildArtistDeskUrl(todo.workspaceId, todo.seriesId, {
        chapterId: chapter.id,
        page,
        stageId: lot.pipelineStageId,
      });
  return { kind: letter ? 'letter' : 'draw', href };
}

/** Mỗi chương có một đích tác nghiệp ưu tiên hoặc một tab đọc trạng thái. */
export function buildChapterQueue(
  chapters: readonly ChapterDto[],
  tasks: readonly BoardTask[],
  todos: readonly MyTodo[],
  { workspaceId, seriesId, viewerId, role, now, personal }: ChapterQueueOptions,
) {
  const chaptersById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const todosByChapter = new Map<string, MyTodo[]>();
  const editionChapters = new Set<string>();
  for (const todo of sortTodosForList(todos.filter((item) => item.role === role))) {
    const items = todosByChapter.get(todo.chapterId) ?? [];
    items.push(todo);
    todosByChapter.set(todo.chapterId, items);
    if (todo.kind === 'edition' && role === 'LETTERER') editionChapters.add(todo.chapterId);
  }

  return buildChapterRows(chapters, tasks, viewerId, now, editionChapters, role === 'WRITER')
    .map((row) => {
      const chapter = chaptersById.get(row.chapterId)!;
      const chapterTasks = tasks.filter((task) => task.chapterId === row.chapterId);
      const chapterTodos = todosByChapter.get(row.chapterId) ?? [];
      const openTab = (kind: ActionKind, tab?: string) => ({
        kind,
        href: buildChapterProductionUrl(workspaceId, seriesId, { chapterId: row.chapterId, tab }),
      });

      const directAction = chapterTodos
        .map((todo) => deskAction(todo, chapter, chapterTasks, viewerId))
        .find((action) => action !== null);
      // Kịch bản viết theo từng chương, cả khi chương đã sang Sản xuất: còn việc kịch bản của tôi
      // thì chương là lượt của tôi, giống khối "Tới lượt bạn" (W2).
      const hasScriptTodo = chapterTodos.some((todo) => todo.kind === 'script');
      const scriptPhase = chapterStatusToPhase(chapter.status) === 'preProduction' || hasScriptTodo;
      const scriptInReview =
        role === 'WRITER' &&
        scriptPhase &&
        (chapter.scriptStatus === 'InReview' ||
          chapterTodos.some((todo) => todo.kind === 'script' && todo.waitingReview));
      const draft =
        role === 'WRITER' &&
        scriptPhase &&
        chapter.scriptStatus === 'Draft' &&
        !chapter.isScriptFrozen &&
        !scriptInReview;
      let waiting = row.waiting;
      if (directAction || draft) {
        waiting = { kind: 'mine' };
      } else if (
        scriptInReview ||
        (['none', 'script'].includes(row.waiting.kind) &&
          chapterTodos.some((todo) => todo.waitingReview))
      ) {
        waiting = { kind: 'review', reviewers: [] };
      }

      let action = directAction;
      if (!action && draft) {
        action = {
          kind: 'write',
          href: buildScriptEditorUrl(workspaceId, seriesId, { chapterId: row.chapterId }),
        };
      }
      if (!action) {
        if (role === 'WRITER' && (personal || waiting.kind === 'script' || scriptInReview)) {
          action = {
            kind: 'viewScript',
            href: buildScriptEditorUrl(workspaceId, seriesId, { chapterId: row.chapterId }),
          };
        } else if (editionChapters.has(row.chapterId) && waiting.kind !== 'mine')
          action = openTab('viewEditions', 'loc');
        else if (waiting.kind === 'script' || scriptInReview)
          action = openTab('viewScript', 'script');
        else if (
          waiting.kind === 'stage' ||
          waiting.kind === 'start' ||
          waiting.kind === 'review'
        ) {
          action = openTab('viewProgress', 'pipe');
        } else if (waiting.kind === 'mine') {
          action = openTab('viewWork', CONTRIBUTOR_ROLE_CONFIG[role].mineTab);
        } else if (APPROVED_CHAPTER_STATUSES.has(row.status)) action = openTab('read', 'read');
        else action = openTab('viewChapter');
      }

      const personalDate = earliestChapterDue([
        ...chapterTodos.map((todo) => todo.dueDate),
        row.dueIsMine ? row.dueDate : null,
      ]);
      const dueDate = personalDate ?? row.dueDate;
      const hasMyScriptTodo =
        role === 'WRITER' &&
        (draft || scriptInReview || chapterTodos.some((todo) => todo.kind === 'script'));
      const hasMyEdition = editionChapters.has(row.chapterId);
      const isRelevant =
        waiting.kind === 'mine' ||
        row.myOpenCount > 0 ||
        hasMyScriptTodo ||
        hasMyEdition ||
        (waiting.kind === 'review' && scriptInReview);

      const priority =
        waiting.kind === 'mine'
          ? 0
          : isRelevant && waiting.kind === 'stage'
            ? 1
            : isRelevant && waiting.kind === 'review'
              ? 2
              : isRelevant
                ? 3
                : 4;

      return {
        ...row,
        waiting,
        action,
        isRelevant,
        priority,
        dueDate,
        dueIsMine: Boolean(personalDate),
        isOverdue: workDeadlineBucket(dueDate, new Date(now)) === 'overdue',
      };
    })
    .sort((a, b) => a.priority - b.priority || a.chapterNumber - b.chapterNumber);
}
