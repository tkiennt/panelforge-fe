import type { ChapterDto } from '@/services/chapter.service';

export type ScriptSaveErrorKind = 'conflict' | 'forbidden' | 'validation' | 'server' | 'unknown';

export function classifyScriptSaveError(err: any): ScriptSaveErrorKind {
  const status = typeof err?.status === 'number' ? err.status : undefined;
  if (status === 409 || err?.code === 'CONFLICT' || err?.code === 'SCRIPT_FROZEN')
    return 'conflict';
  if (status === 403 || err?.code === 'FORBIDDEN') return 'forbidden';
  if (status === 400 || err?.code === 'VALIDATION') return 'validation';
  if (status !== undefined && status >= 500) return 'server';
  return 'unknown';
}

/** Gate 1 khoá kịch bản vĩnh viễn; chương đã duyệt/phát hành cũng không sửa được nữa. */
export function isChapterScriptLocked(
  chapter: Pick<ChapterDto, 'isScriptFrozen' | 'scriptStatus' | 'status'> | null | undefined,
): boolean {
  if (!chapter) return false;
  return (
    chapter.isScriptFrozen === true ||
    chapter.scriptStatus === 'Frozen' ||
    chapter.status === 'ChapterApproved' ||
    chapter.status === 'HandedOffAndPublished'
  );
}
