import type { PageDto } from '@/services/page.service';
import type { BibleEntryDto } from '@/services/bible.service';
import type { ChapterScriptLineDto } from '@/services/scriptLine.service';
import type { PanelDto } from '@/types/pipeline';
import { getCharacterStatusTone, BIBLE_STATUS_STYLES } from '@/shared/lib/bibleColoring';
import type { buildCastVariantLookup } from '@/shared/lib/castVariant';
import type { ScriptLineItem } from './types';

const CHARACTER_COLORS = [
  // Màu dữ liệu truyện, không thuộc bộ UI.
  '#F97316',
  '#06B6D4',
  '#8B5CF6',
  '#10B981',
  '#E11D48',
  '#D97706',
  '#2563EB',
];

export function getDeterministicColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return CHARACTER_COLORS[Math.abs(hash) % CHARACTER_COLORS.length];
}

export interface PanelPageRef {
  pageId?: string;
  pageNumber: number;
  panelNumber: number;
}

export interface CharacterRef {
  name: string;
  color: string;
  avatarUrl?: string;
}

export const sortPanelsByReadingOrder = (panels: PanelDto[]): PanelDto[] =>
  panels.sort((a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber));

/** Ánh xạ panelId → trang/khung để gắn dòng kịch bản đúng chỗ. */
export function panelPageRefs(
  pageId: string,
  pageNumber: number,
  panels: PanelDto[],
): Record<string, PanelPageRef> {
  const refs: Record<string, PanelPageRef> = {};
  panels.forEach((pnl) => {
    refs[pnl.id] = {
      pageId,
      pageNumber,
      panelNumber: pnl.panelNumber || pnl.readingOrder || 1,
    };
  });
  return refs;
}

/** Dòng kịch bản của chương (GET /chapters/{id}/script-lines) theo thứ tự dòng. */
export function buildChapterScriptLines(lines: ChapterScriptLineDto[]): ScriptLineItem[] {
  return [...lines]
    .sort((a, b) => (a.lineOrder ?? 0) - (b.lineOrder ?? 0))
    .map((l) => ({
      id: l.id,
      pageId: l.pageId ?? undefined,
      panelNumber: l.panelNumber ?? undefined,
      pageNumber: l.pageNumber ?? undefined,
      speakerLabel: l.speakerLabel ?? null,
      characterName: l.speakerLabel ?? undefined,
      dialogueText: l.dialogueText ?? undefined,
      stageDirection: l.stageDirection ?? undefined,
      narrationMode: l.narrationMode,
      kind: l.kind ?? null,
      text: l.text ?? null,
      panelId: l.panelId || undefined,
      lineOrder: l.lineOrder,
    }));
}

/** Tra cứu người nói theo id và mã mục Bible (kèm màu và ảnh đại diện). */
export function buildCharacterLookup(entries: BibleEntryDto[]): Map<string, CharacterRef> {
  const charMap = new Map<string, CharacterRef>();
  entries
    .filter((e) => e.isActive !== false)
    .forEach((e) => {
      const color = getDeterministicColor(e.id || e.name);
      const resolvedImage =
        e.referenceImageUrl ||
        e.effectiveRevision?.referenceImageUrl ||
        e.effectiveRevision?.conceptImageUrl ||
        undefined;
      charMap.set(e.id, { name: e.name, color, avatarUrl: resolvedImage });
      if (e.code) {
        charMap.set(e.code, { name: e.name, color, avatarUrl: resolvedImage });
      }
    });
  return charMap;
}

export interface ResolveScriptLinesContext {
  pages: PageDto[];
  panelPageMap: Record<string, PanelPageRef>;
  characterById: Map<string, CharacterRef>;
  bibleEntries: BibleEntryDto[];
  castVariantOf: ReturnType<typeof buildCastVariantLookup>;
  characterFallback: string;
  narratorFallback: string;
}

/** Đồng bộ dòng kịch bản với Trang, Khung và Tên/Màu nhân vật từ Hồ sơ truyện. */
export function resolveScriptLines(
  source: ScriptLineItem[],
  ctx: ResolveScriptLinesContext,
): ScriptLineItem[] {
  const { pages, panelPageMap, characterById, bibleEntries, castVariantOf } = ctx;
  return source.map((line): ScriptLineItem => {
    const fromPanel = line.panelId ? panelPageMap[line.panelId] : undefined;
    const resolvedPageId = fromPanel?.pageId ?? line.pageId;
    const resolvedPageNum =
      fromPanel?.pageNumber ??
      line.pageNumber ??
      (resolvedPageId ? pages.find((p) => p.id === resolvedPageId)?.pageNumber : undefined);
    const resolvedPanelNum = fromPanel?.panelNumber ?? line.panelNumber;

    // Phân tích người nói và nội dung hội thoại
    const rawKind = String(line.kind ?? line.narrationMode ?? '').toLowerCase();
    const isActionOrSfxOnly =
      rawKind === '1' ||
      rawKind === 'action' ||
      rawKind === '5' ||
      rawKind === 'sfx' ||
      (!line.dialogueText &&
        Boolean(line.stageDirection) &&
        !line.speakerCharacterId &&
        !line.speakerLabel);
    const rawText = (line.dialogueText || line.text || line.stageDirection || '').trim();
    let speaker = (line.characterName || line.speakerLabel || '').trim();
    if (speaker && characterById.has(speaker)) {
      speaker = characterById.get(speaker)!.name;
    }
    let cleanText = rawText;

    // 1. Tra cứu theo speakerCharacterId trong bản đồ nhân vật
    if (!speaker && line.speakerCharacterId && characterById.has(line.speakerCharacterId)) {
      speaker = characterById.get(line.speakerCharacterId)!.name;
    }

    if (!isActionOrSfxOnly) {
      // 2. Tách cú pháp @TênNhânVật: "Lời thoại" hoặc @Tên: Lời thoại
      const atMatch = rawText.match(/^@([a-zA-ZÀ-ỹ0-9_\s]{2,30})\s*:\s*["“]?(.*?)["”]?$/);
      if (atMatch) {
        if (!speaker) speaker = atMatch[1].trim();
        cleanText = atMatch[2].trim();
      } else {
        // 3. Tách cú pháp Tên: "Lời thoại" hoặc Tên: Lời thoại
        const colonMatch = rawText.match(
          /^([A-ZÀ-Ỹ][a-zA-ZÀ-ỹ0-9_\s]{1,25})\s*:\s*["“]?(.*?)["”]?$/,
        );
        if (colonMatch) {
          const prefix = colonMatch[1].trim();
          if (!speaker) speaker = prefix;
          cleanText = colonMatch[2].trim();
        } else {
          // 4. Tách cú pháp [Tên] Lời thoại
          const bracketMatch = rawText.match(/^\[([a-zA-ZÀ-ỹ0-9_\s]{2,25})\]\s*["“]?(.*?)["”]?$/);
          if (bracketMatch) {
            if (!speaker) speaker = bracketMatch[1].trim();
            cleanText = bracketMatch[2].trim();
          } else {
            // 5. Nếu có ngoặc kép "..." mà chưa rõ người nói
            const quotedMatch = rawText.match(/^["“](.*?)["”]$/);
            if (quotedMatch) {
              if (!speaker) speaker = ctx.characterFallback;
              cleanText = quotedMatch[1].trim();
            } else if (!speaker && line.dialogueText) {
              speaker = ctx.characterFallback;
            }
          }
        }
      }
    }

    const resolvedCharName = isActionOrSfxOnly
      ? speaker || undefined
      : speaker || ctx.narratorFallback;
    const resolvedCharColor = resolvedCharName
      ? bibleEntries.length > 0
        ? BIBLE_STATUS_STYLES[getCharacterStatusTone(resolvedCharName, bibleEntries, null)]
            .textColor
        : line.characterColor ||
          (line.speakerCharacterId && characterById.get(line.speakerCharacterId)?.color) ||
          getDeterministicColor(resolvedCharName)
      : undefined;

    const resolvedStageDirection =
      line.stageDirection ||
      (rawKind === '1' || rawKind === 'action' ? line.text || undefined : undefined);
    const resolvedDialogueText =
      line.dialogueText !== undefined
        ? cleanText || line.dialogueText
        : isActionOrSfxOnly
          ? undefined
          : cleanText || line.text || undefined;

    return {
      ...line,
      pageId: resolvedPageId,
      pageNumber: resolvedPageNum,
      panelNumber: resolvedPanelNum,
      characterName: resolvedCharName,
      characterColor: resolvedCharColor,
      stageDirection: resolvedStageDirection,
      dialogueText: resolvedDialogueText,
      characterAvatarUrl:
        (line.speakerCharacterId && characterById.get(line.speakerCharacterId)?.avatarUrl) ||
        undefined,
      characterVariant: castVariantOf({
        entryId: line.speakerCharacterId,
        name: resolvedCharName,
        panelId: line.panelId,
      }),
    };
  });
}
