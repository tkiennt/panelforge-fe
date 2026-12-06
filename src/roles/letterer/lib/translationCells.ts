import type {
  EditionBalloonChangeRequestDto,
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

/** Bóng gốc chưa có trên lớp dịch (trang đã rẽ nhánh): chiếu thành lớp ảo, khoá = id bóng gốc, như BE làm với trang chưa rẽ nhánh. */
const virtualFromSource = (src: TranslationSourceElementDto): TranslationElementDto => ({
  elementId: src.elementId,
  sourceElementId: src.elementId,
  elementType: src.elementType,
  x: src.x,
  y: src.y,
  width: src.width,
  height: src.height,
  rotation: src.rotation,
  zIndex: src.zIndex,
  text: null,
  style: src.style ?? null,
  scriptLineId: src.scriptLineId ?? null,
  sourceText: src.text ?? null,
  isSourceChanged: false,
  overflowAckReason: null,
  version: 0,
});

/** Mọi bóng gốc thành một ô theo thứ tự đọc (kể cả bóng chưa có lớp dịch); bóng thêm riêng ở bản dịch xếp theo zIndex của nó. */
export function buildCells(page: TranslationWorkspacePageDto): TranslationCell[] {
  const sourceById = new Map(page.sourceElements.map((s) => [s.elementId, s]));
  const covered = new Set(page.elements.map(cellKeyOf));
  const uncovered = page.untranslatedSourceElementIds
    .filter((id) => !covered.has(id))
    .map((id) => sourceById.get(id))
    .filter((s): s is TranslationSourceElementDto => Boolean(s))
    .map(virtualFromSource);
  return [...page.elements, ...uncovered]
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

/**
 * IMP-8.5: yêu cầu sửa của Editor theo khoá ô dịch. Bóng gốc chưa dịch giữ khoá = id bóng gốc, nên khi người dịch
 * thêm bản dịch cho câu bị sót, yêu cầu vẫn nằm đúng ô.
 */
export function balloonRequestsByCell(
  page: TranslationWorkspacePageDto,
): Map<string, EditionBalloonChangeRequestDto[]> {
  const keyByElementId = new Map(page.elements.map((el) => [el.elementId, cellKeyOf(el)]));
  const result = new Map<string, EditionBalloonChangeRequestDto[]>();
  for (const request of page.balloonRequests ?? []) {
    const key =
      request.sourceElementId ??
      (request.elementId ? (keyByElementId.get(request.elementId) ?? request.elementId) : null);
    if (!key) continue;
    result.set(key, [...(result.get(key) ?? []), request]);
  }
  return result;
}

export const findCellElement = (page: TranslationWorkspacePageDto | undefined, key: string) =>
  page ? (buildCells(page).find((c) => c.key === key)?.element ?? null) : null;

/** BE trả `TextStyle` (fontFamily, fontSize…) nhưng DTO ấn bản khai báo lỏng: chỉ nhận khi đủ hai trường bắt buộc. */
/**
 * TASK-14.1: zIndex mới khi đưa bóng lên trên cùng / xuống dưới cùng so với các bóng khác của trang.
 * Trả null khi bóng đã ở vị trí đó, để không tạo version thừa.
 */
export function layerZIndex(
  cells: Pick<TranslationCell, 'key' | 'element'>[],
  key: string,
  direction: 'front' | 'back',
): number | null {
  const self = cells.find((c) => c.key === key);
  const others = cells.filter((c) => c.key !== key).map((c) => c.element.zIndex);
  if (!self || others.length === 0) return null;
  const z = self.element.zIndex;
  if (direction === 'front') {
    const top = Math.max(...others);
    return z > top ? null : top + 1;
  }
  const bottom = Math.min(...others);
  if (z < bottom) return null;
  return bottom > 0 ? bottom - 1 : null;
}

export const textStyleOf = (style: EditionTextStyleDto | null | undefined): TextStyleDto | null =>
  style && typeof style.fontFamily === 'string' && typeof style.fontSize === 'number'
    ? { ...style, fontFamily: style.fontFamily, fontSize: style.fontSize }
    : null;

/** Dáng chữ SFX chép được giữa bản gốc và bản dịch (plan 14 §3.3 mục 3); null = chữ thẳng. */
export type SfxShape = Pick<TextStyleDto, 'warp' | 'warpAmount' | 'skew' | 'taper'>;

export const sfxShapeOf = (style: EditionTextStyleDto | null | undefined): SfxShape => {
  const s = textStyleOf(style);
  return { warp: s?.warp ?? null, warpAmount: s?.warpAmount ?? null, skew: s?.skew ?? null, taper: s?.taper ?? null };
};

/** Bóng dịch đã cùng dáng và góc xoay với SFX gốc chưa (để ẩn nút "Lấy dáng từ bản gốc"). */
export const sameShapeAsSource = (cell: Pick<TranslationCell, 'element' | 'source'>): boolean => {
  if (!cell.source) return true;
  const a = sfxShapeOf(cell.element.style);
  const b = sfxShapeOf(cell.source.style);
  return (
    a.warp === b.warp &&
    a.warpAmount === b.warpAmount &&
    a.skew === b.skew &&
    a.taper === b.taper &&
    cell.element.rotation === cell.source.rotation
  );
};

export const toEditionStyle = (style: TextStyleDto | null): EditionTextStyleDto | null =>
  style ? { ...style } : null;

export const cellStyle = (el: Pick<TranslationElementDto, 'elementType' | 'style'>) =>
  resolveTextStyle({ elementType: el.elementType, style: textStyleOf(el.style) });

export interface CellFit {
  lines: number;
  capacity: number;
  /** QĐ 6: chữ bị cắt khỏi bóng ở cỡ chữ đã lưu. Một định nghĩa cho canvas, đồng hồ, "ô chưa xong" và chặn nộp. */
  overflow: boolean;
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
  return {
    lines: layout.lines.length,
    capacity: Math.max(1, Math.floor(layout.area.h / layout.lineHeightPx)),
    overflow: layout.overflow,
    fontSize: style.fontSize,
    chars: Array.from(text).length,
  };
}

const lastFit = new WeakMap<object, { text: string; fit: CellFit }>();

/** Như `measureCell`, nhưng giữ kết quả theo đối tượng bóng: gõ một ô không đo lại các ô khác, và `fit` giữ nguyên tham chiếu. */
export function measureCellCached(text: string, el: TranslationElementDto): CellFit {
  const hit = lastFit.get(el);
  if (hit && hit.text === text) return hit.fit;
  const fit = measureCell(text, el);
  lastFit.set(el, { text, fit });
  return fit;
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

/** LTD-19: khung SFX được nới tối đa 40% mỗi chiều khi chữ đã ở cỡ sàn mà vẫn lố. */
export const SFX_MAX_BOX_GROWTH = 1.4;
const SFX_BOX_STEP = 0.1;

type FitElement = Pick<
  TranslationElementDto,
  'elementType' | 'style' | 'width' | 'height' | 'x' | 'y'
>;

export interface OverflowFix {
  fontSize: number;
  /** Khung mới (giữ tâm) khi phải nới khung SFX; không có = giữ khung. */
  box?: Pick<TranslationElementDto, 'x' | 'y' | 'width' | 'height'>;
  /** Còn lố sau khi sửa (cần sửa tay). */
  overflow: boolean;
}

/**
 * "Sửa lố" một ô (LTD-19): bóng thoại chỉ thu cỡ chữ cho vừa; SFX thu chữ trước,
 * đến cỡ sàn vẫn lố thì nới khung từng 10% quanh tâm, tối đa `SFX_MAX_BOX_GROWTH`.
 */
export function planOverflowFix(text: string, el: FitElement, isSfx: boolean): OverflowFix {
  const fontSize = fitCellFontSize(text, el);
  const sized = { ...el, style: { ...cellStyle(el), fontSize, preset: null } } as FitElement;
  if (!measureCell(text, sized).overflow) return { fontSize, overflow: false };
  if (!isSfx) return { fontSize, overflow: true };
  let box: OverflowFix['box'];
  for (let factor = 1 + SFX_BOX_STEP; factor <= SFX_MAX_BOX_GROWTH + 1e-9; factor += SFX_BOX_STEP) {
    const width = Math.round(el.width * factor);
    const height = Math.round(el.height * factor);
    box = {
      x: Math.round(el.x - (width - el.width) / 2),
      y: Math.round(el.y - (height - el.height) / 2),
      width,
      height,
    };
    const grownFont = fitCellFontSize(text, { ...sized, width, height });
    const grown = {
      ...sized,
      width,
      height,
      style: { ...sized.style, fontSize: grownFont },
    } as FitElement;
    if (!measureCell(text, grown).overflow) return { fontSize: grownFont, box, overflow: false };
  }
  return { fontSize, box, overflow: true };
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

export type SubmitBlock = 'saving' | 'saveError' | 'conflict' | 'untranslated' | 'overflow';

/**
 * Lý do chặn nộp trang dịch, theo thứ tự ưu tiên hiển thị (chỉ báo lý do đầu tiên).
 * Câu gốc đổi không chặn nộp: bản dịch làm độc lập với chữ gốc.
 */
export function submitBlockOf(state: {
  saveKind: 'idle' | 'saving' | 'saved' | 'error';
  conflicts: number;
  untranslated: number;
  overflow: number;
}): SubmitBlock | null {
  if (state.saveKind === 'saving') return 'saving';
  if (state.saveKind === 'error') return 'saveError';
  if (state.conflicts > 0) return 'conflict';
  if (state.untranslated > 0) return 'untranslated';
  if (state.overflow > 0) return 'overflow';
  return null;
}
