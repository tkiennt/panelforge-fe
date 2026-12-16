import {
  chapterService,
  type ChapterDto,
  type ScriptWorkingCopyDto,
} from '@/services/chapter.service';
import { scriptLineService, type ChapterScriptLineDto } from '@/services/scriptLine.service';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';

export const memberScriptKey = (chapter?: ChapterDto | null) => [
  'member-script',
  chapter?.id,
  chapter?.scriptStatus,
  chapter?.isScriptFrozen,
  chapter?.lastSubmittedVersionId,
];

export async function readMemberScript(chapter: ChapterDto): Promise<ScriptWorkingCopyDto | null> {
  if (chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen')
    return chapterService.getScriptWorkingCopy(chapter.id);
  if (!chapter.lastSubmittedVersionId) return null;
  const { version, rows } = await chapterService.getScriptVersion(
    chapter.id,
    chapter.lastSubmittedVersionId,
  );
  return { rows, contentHash: version.contentHash, lineCount: version.lineCount };
}

export async function readMemberScriptLines(chapter: ChapterDto): Promise<ChapterScriptLineDto[]> {
  if (chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen')
    return scriptLineService.getChapterScriptLines(chapter.id);
  const script = await readMemberScript(chapter);
  return (script?.rows ?? []).flatMap((row, index) => {
    const id = rowLineId(row);
    return id
      ? [
          {
            id,
            lineOrder: index + 1,
            kind: row.type,
            speakerLabel: row.label,
            text: row.text,
            pageNumber: row.page,
            panelNumber: row.panel,
          },
        ]
      : [];
  });
}
