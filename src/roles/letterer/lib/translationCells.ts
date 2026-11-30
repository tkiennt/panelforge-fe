import type {
  TextStyleDto as EditionTextStyleDto,
  TranslationElementDto,
  TranslationSourceElementDto,
  TranslationWorkspaceDto,
  TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import type { TextStyleDto } from '@/services/element.service';
import type { BibleEntryDto } from '@/services/bible.service';
import {
  appearanceFromStyle,
  fitFontSize,
  layoutText,
  resolveAppearance,
} from '@/shared/lib/lettering/balloonRender';
import { resolveTextStyle } from '@/shared/lib/lettering/textStyle';
import { MIN_LETTERING_FONT_PX } from '@/shared/lib/lettering/letteringPrimitives';

export const TEXT_OVERFLOW = 'TEXT_OVERFLOW';

/** Một ô dịch của trang: một bóng trên lớp bản dịch, theo thứ tự đọc. */
export interface TranslationCell {
  /** Khoá ổn định qua lần rẽ nhánh lớp dịch: id bóng gốc, hoặc id bóng tự thêm. */
  key: string;
  /** Mã K theo thứ tự đọc của trang (1-based). */
  order: number;
  element: TranslationElementDto;
  source: TranslationSourceElementDto | null;
  speakerId: string | null;
  isSfx: boolean;
  /** Lớp ảo: trang chưa rẽ nhánh, id bóng = id bóng gốc, version 0. */
  isVirtual: boolean;
}

export const cellKeyOf = (el: TranslationElementDto) => el.sourceElementId ?? el.elementId;

const isSfxType = (elementType: string) => /SFX|SOUND/i.test(elementType);

export function buildCells(page: TranslationWorkspacePageDto): TranslationCell[] {
  const sourceById = new Map(page.sourceElements.map((s) => [s.elementId, s]));
  return [...page.elements]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((element, i) => {
      const source = element.sourceElementId
        ? (sourceById.get(element.sourceElementId) ?? null)
        : null;
      return {
        key: cellKeyOf(element),
        order: i + 1,
        element,
        source,
        speakerId: source?.speakerId ?? null,
        isSfx: isSfxType(element.elementType),
        isVirtual: element.version === 0 && element.elementId === element.sourceElementId,
      };
    });
}

/** BE trả `TextStyle` (fontFamily, fontSize…) nhưng DTO ấn bản khai báo lỏng: chỉ nhận khi đủ hai trường bắt buộc. */
export const textStyleOf = (style: EditionTextStyleDto | null | undefined): TextStyleDto | null =>
  style && typeof style.fontFamily === 'string' && typeof style.fontSize === 'number'
    ? { ...style, fontFamily: style.fontFamily, fontSize: style.fontSize }
    : null;

export const toEditionStyle = (style: TextStyleDto | null): EditionTextStyleDto | null =>
  style ? { ...style } : null;

export const cellStyle = (el: Pick<TranslationElementDto, 'elementType' | 'style'>) =>
  resolveTextStyle({ elementType: el.elementType, style: textStyleOf(el.style) });

export interface CellFit {
  lines: number;
  capacity: number;
  overflow: boolean;
  /** Đã ở cỡ nhỏ nhất cho phép mà vẫn lố. */
  hardOverflow: boolean;
  fontSize: number;
  chars: number;
}

/** Đồng hồ vừa bóng: số dòng ở cỡ chữ đã chọn so với sức chứa của bóng (cùng quy tắc với canvas và bản xuất). */
export function measureCell(
  text: string,
  el: Pick<TranslationElementDto, 'elementType' | 'style' | 'width' | 'height'>,
): CellFit {
  const style = cellStyle(el);
  const shape = resolveAppearance(el.elementType, appearanceFromStyle(style)).shape;
  const layout = layoutText(text, style, shape, el.width, el.height);
  const capacity = Math.max(1, Math.floor(layout.area.h / layout.lineHeightPx));
  const hardOverflow =
    layout.overflow &&
    layoutText(text, style, shape, el.width, el.height, undefined, MIN_LETTERING_FONT_PX).overflow;
  return {
    lines: layout.lines.length,
    capacity,
    overflow: layout.overflow,
    hardOverflow,
    fontSize: style.fontSize,
    chars: Array.from(text).length,
  };
}

/** "Vừa bóng": cỡ chữ lớn nhất còn vừa, không nhỏ hơn sàn chung của bàn chữ. */
export function fitCellFontSize(
  text: string,
  el: Pick<TranslationElementDto, 'elementType' | 'style' | 'width' | 'height'>,
): number {
  const style = cellStyle(el);
  const shape = resolveAppearance(el.elementType, appearanceFromStyle(style)).shape;
  return Math.max(MIN_LETTERING_FONT_PX, fitFontSize(text, style, shape, el.width, el.height));
}

const normalize = (text: string | null | undefined) =>
  (text ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();

/** Bộ nhớ dịch trong chương: câu gốc trùng hệt (sau chuẩn hoá khoảng trắng) đã dịch ở trang khác. */
export function buildChapterMemory(ws: TranslationWorkspaceDto | null | undefined) {
  const memory = new Map<string, { text: string; pageNumber: number; pageId: string }>();
  for (const page of ws?.pages ?? []) {
    for (const el of page.elements) {
      const source = normalize(el.sourceText);
      const text = el.text?.trim();
      if (!source || !text || memory.has(source)) continue;
      memory.set(source, { text, pageNumber: page.pageNumber, pageId: page.pageId });
    }
  }
  return {
    lookup: (sourceText: string | null | undefined, pageId: string) => {
      const hit = memory.get(normalize(sourceText));
      return hit && hit.pageId !== pageId ? hit : null;
    },
  };
}

const isTerminology = (entry: BibleEntryDto) =>
  String(entry.category).toLowerCase() === 'terminology' && entry.isActive !== false;

/** Thuật ngữ Bible có xuất hiện trong câu gốc của trang (không phân biệt hoa thường). */
export function pageTerminology(entries: BibleEntryDto[], sourceTexts: string[]): BibleEntryDto[] {
  const haystack = sourceTexts.map(normalize).join('\n');
  if (!haystack) return [];
  return entries.filter((e) => isTerminology(e) && e.name && haystack.includes(normalize(e.name)));
}
