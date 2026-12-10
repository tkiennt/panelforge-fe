import type { EditionTaskDto } from '@/services/chapter-edition.service';
import type { MyTaskLotDto } from '@/types/pipeline';
import type { ChapterDto } from '@/services/chapter.service';

export const isOpenWorkCell = (cell: Pick<MyTaskLotDto['tasks'][number], 'status'>) =>
  cell.status !== 'Approved' && cell.status !== 'Cancelled';

export const isOpenTaskLot = (lot: Pick<MyTaskLotDto, 'status' | 'tasks'>) =>
  lot.status === 'Active' && lot.tasks.some(isOpenWorkCell);

export function writableChapters(chapters: readonly ChapterDto[]) {
  return chapters
    .filter((chapter) => !chapter.isScriptFrozen && chapter.scriptStatus !== 'Frozen')
    .sort(
      (a, b) =>
        (a.targetReleaseDate ?? '9999').localeCompare(b.targetReleaseDate ?? '9999') ||
        a.chapterNumber - b.chapterNumber,
    );
}

/** Ấn bản dịch còn việc: đang dịch hoặc đã nộp chờ duyệt. */
export const isOpenEditionTask = (task: Pick<EditionTaskDto, 'status'>) =>
  task.status === 'Draft' || task.status === 'InReview';
