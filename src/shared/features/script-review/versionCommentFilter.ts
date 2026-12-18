import type { ScriptCommentDto } from '@/services/chapter.service';

export type VersionCommentKind = 'open' | 'resolved';

export function matchesVersionCommentFilter(
  comment: ScriptCommentDto,
  versionId: string,
  kind: VersionCommentKind,
): boolean {
  if (comment.withdrawnAt) return false;
  return kind === 'open'
    ? comment.scriptVersionId === versionId &&
        (comment.status === 'Open' || comment.status === 'Reopened')
    : comment.resolvedInVersionId === versionId && comment.resolution === 'Fixed';
}

export function filterCommentsByVersion(
  comments: readonly ScriptCommentDto[],
  versionId: string,
  kind: VersionCommentKind,
): ScriptCommentDto[] {
  return comments.filter((c) => matchesVersionCommentFilter(c, versionId, kind));
}

export function countVersionComments(
  comments: readonly ScriptCommentDto[],
  versionId: string,
): { openCount: number; resolvedCount: number } {
  let openCount = 0;
  let resolvedCount = 0;
  for (const c of comments) {
    if (matchesVersionCommentFilter(c, versionId, 'open')) openCount += 1;
    if (matchesVersionCommentFilter(c, versionId, 'resolved')) resolvedCount += 1;
  }
  return { openCount, resolvedCount };
}
