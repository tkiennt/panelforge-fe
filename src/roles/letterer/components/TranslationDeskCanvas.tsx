import React, { memo, useCallback, useRef, useState } from 'react';
import { MessageSquareWarning, RotateCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type {
  TranslationSourceElementDto,
  TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import type { TextStyleDto } from '@/services/element.service';
import { pageUnit, textStyleCss } from '@/shared/lib/lettering/textStyle';
import {
  appearanceFromStyle,
  defaultTail,
  resizeFromCorner,
  resolveAppearance,
  tailFromStyle,
  type ResizeCorner,
  type TailPoint,
} from '@/shared/lib/lettering/balloonRender';
import {
  BalloonShape,
  TailHandle,
  useFontsVersion,
} from '@/shared/features/lettering/LetteringBalloonOverlay';
import {
  cellStyle,
  textStyleOf,
  type CellFit,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';
import type { Box } from '@/roles/letterer/hooks/useTranslationDesk';
import { LETTERER_CANVAS_BASE_WIDTH } from '@/roles/letterer/components/LettererDeskCanvas';

const MIN_BOX = { width: 40, height: 30 };

const isNarration = (elementType: string) => /NARRATION|CAPTION/i.test(elementType);

interface StageProps {
  page: TranslationWorkspacePageDto;
  artUrl?: string | null;
  zoom: number;
  label?: string;
  children: React.ReactNode;
  frameRef?: React.Ref<HTMLDivElement>;
  onBackgroundClick?: () => void;
}

const Stage: React.FC<StageProps> = ({
  page,
  artUrl,
  zoom,
  label,
  children,
  frameRef,
  onBackgroundClick,
}) => {
  const W = page.widthPx || 1200;
  const H = page.heightPx || 1800;
  return (
    <figure className='m-0 flex shrink-0 flex-col gap-1'>
      {label && (
        <figcaption className='flex items-center justify-between rounded-none border border-b-0 border-studio-line-soft bg-studio-paper-warm px-3 py-1.5 text-xs font-bold text-studio-ink'>
          <span>{label}</span>
        </figcaption>
      )}
      <div
        ref={frameRef}
        data-testid='translation-page-stage'
        onClick={onBackgroundClick}
        className='pf-paper-light relative overflow-hidden ring-1 ring-studio-line/80 bg-studio-paper-pure shadow-md'
        style={{
          width: `min(${LETTERER_CANVAS_BASE_WIDTH * zoom}px, ${zoom * 100}cqw)`,
          aspectRatio: `${W} / ${H}`,
          containerType: 'inline-size',
        }}
      >
        {artUrl && (
          <img
            src={artUrl}
            alt=''
            width={W}
            height={H}
            className='absolute inset-0 h-full w-full select-none object-fill'
            draggable={false}
          />
        )}
        {children}
      </div>
    </figure>
  );
};

const place = (b: Box & { rotation?: number }, W: number, H: number): React.CSSProperties => ({
  left: `${(b.x / W) * 100}%`,
  top: `${(b.y / H) * 100}%`,
  width: `${(b.width / W) * 100}%`,
  height: `${(b.height / H) * 100}%`,
  transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined,
});

const textCss = (style: TextStyleDto, W: number): React.CSSProperties => ({
  ...textStyleCss(style),
  fontSize: pageUnit(style.fontSize, W),
});

const CORNERS: { id: ResizeCorner; position: string; cursor: string }[] = [
  { id: 'nw', position: '-top-2 -left-2', cursor: 'cursor-nwse-resize' },
  { id: 'ne', position: '-top-2 -right-2', cursor: 'cursor-nesw-resize' },
  { id: 'se', position: '-bottom-2 -right-2', cursor: 'cursor-nwse-resize' },
  { id: 'sw', position: '-bottom-2 -left-2', cursor: 'cursor-nesw-resize' },
];

type DragMode = { kind: 'move' } | { kind: 'resize'; corner: ResizeCorner } | { kind: 'rotate' };

/** Bóng đang kéo (chưa lưu): khung, góc xoay hoặc đuôi. */
interface DragDraft {
  box?: Box;
  rotation?: number;
  tail?: TailPoint;
}

interface BalloonProps {
  cell: TranslationCell;
  text: string;
  fit?: CellFit;
  draft: DragDraft | null;
  selected: boolean;
  hovered: boolean;
  /** IMP-8.5: Editor yêu cầu sửa bóng này. */
  flagged?: boolean;
  readOnly: boolean;
  activeLang?: string;
  W: number;
  H: number;
  onPointerDown: (e: React.PointerEvent, cell: TranslationCell, mode: DragMode) => void;
  onSelect: (key: string) => void;
  onTailMove: (key: string, tail: TailPoint) => void;
  onTailCommit: (cell: TranslationCell, tail: TailPoint) => void;
  onFixOverflow?: (cell: TranslationCell) => void;
  onDoubleClick?: (key: string) => void;
}

/** Một bóng dịch, vẽ cùng hình bóng / đuôi / bố cục chữ với bàn chữ gốc; chỉ render lại khi chính nó đổi. */
const TranslationBalloon = memo(function TranslationBalloon({
  cell,
  text,
  fit,
  draft,
  selected,
  hovered,
  flagged = false,
  readOnly,
  activeLang,
  W,
  H,
  onPointerDown,
  onSelect,
  onTailMove,
  onTailCommit,
  onFixOverflow,
  onDoubleClick,
}: BalloonProps) {
  const { t } = useTranslation();
  const el = cell.element;
  const box = draft?.box ? { ...el, ...draft.box } : el;
  const rotation = draft?.rotation ?? el.rotation;
  const style = textStyleOf(el.style);
  const shape = resolveAppearance(el.elementType, appearanceFromStyle(style)).shape;
  const tail =
    draft?.tail ??
    tailFromStyle(style) ??
    defaultTail(Math.round(box.width), Math.round(box.height));
  const isEmpty = !text.trim();
  // Chưa dịch: hiện chữ gốc trong bóng (viền đỏ đứt vẫn báo chưa dịch)
  const sourceText = cell.source?.text?.trim() ?? '';
  const overflowLines = fit && fit.overflow ? Math.max(1, fit.lines - fit.capacity) : 0;
  const badgeAbove = box.y + box.height > H * 0.85;
  const shapeElement = {
    elementId: cell.key,
    elementType: el.elementType,
    style,
    width: box.width,
    height: box.height,
    content: isEmpty ? sourceText : text,
  };
  return (
    <div
      role='button'
      tabIndex={-1}
      aria-label={t('production.lettererTranslate.balloonAria', { n: cell.order })}
      data-testid={`translation-balloon-${cell.key}`}
      onPointerDown={(e) => onPointerDown(e, cell, { kind: 'move' })}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(cell.key);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.(cell.key);
      }}
      className={cn(
        'absolute select-none',
        // Bóng không có hình (SFX, chữ trơn) vẫn cần khung để thấy và kéo được khi đang sửa
        shape === 'none' &&
          !readOnly &&
          'rounded-none border border-dotted border-studio-line-control/70',
        isEmpty && 'ring-2 ring-dashed ring-studio-danger',
        overflowLines > 0 && 'ring-2 ring-studio-accent',
        flagged && !hovered && !selected && 'ring-[3px] ring-studio-danger ring-offset-1',
        hovered && !selected && 'ring-2 ring-studio-ink/60',
        selected && 'ring-[3px] ring-studio-accent',
        !readOnly && 'cursor-move touch-none',
      )}
      style={{
        ...place({ ...box, rotation }, W, H),
        zIndex: selected ? 1000 : el.zIndex + 1,
      }}
    >
      <BalloonShape
        element={shapeElement}
        activeLang={activeLang}
        pageWidth={W}
        tailOverride={draft?.tail ?? null}
      />
      {isEmpty && !sourceText && (
        <span className='pointer-events-none absolute inset-0 flex items-center justify-center text-xs italic text-studio-danger'>
          {t('production.lettererTranslate.untranslatedMark')}
        </span>
      )}
      {(!readOnly || selected || hovered) && (
        <span
          aria-hidden='true'
          className='absolute -left-2 -top-2 z-10 flex h-5 min-w-5 items-center justify-center rounded-none bg-studio-ink px-1 text-xs font-bold text-studio-paper-pure shadow-xs'
        >
          {cell.order}
        </span>
      )}
      {flagged && (
        <span
          aria-hidden='true'
          data-testid={`translation-balloon-flag-${cell.key}`}
          className='absolute -right-2 -top-2 z-10 flex h-5 w-5 items-center justify-center rounded-none bg-studio-danger text-studio-paper-pure'
        >
          <MessageSquareWarning className='h-3.5 w-3.5' />
        </span>
      )}
      {overflowLines > 0 &&
        (!readOnly && onFixOverflow ? (
          <button
            type='button'
            data-testid={`translation-overflow-badge-${cell.key}`}
            title={t('production.lettererTranslate.fixOverflowOne')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onFixOverflow(cell);
            }}
            className={cn(
              'absolute left-1/2 z-10 -translate-x-1/2 cursor-pointer whitespace-nowrap rounded-none bg-studio-accent px-1.5 py-0.5 text-xs font-bold text-studio-paper-pure shadow-xs hover:bg-studio-accent',
              badgeAbove ? 'bottom-full mb-0.5' : 'top-full mt-0.5',
            )}
          >
            {t('production.lettererTranslate.overflowMark', { n: overflowLines })}
          </button>
        ) : (
          <span
            className={cn(
              'absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-none bg-studio-accent px-1.5 py-0.5 text-xs font-bold text-studio-paper-pure',
              badgeAbove ? 'bottom-full mb-0.5' : 'top-full mt-0.5',
            )}
          >
            {t('production.lettererTranslate.overflowMark', { n: overflowLines })}
          </span>
        ))}
      {!readOnly && selected && (
        <>
          {CORNERS.map((c) => (
            <span
              key={c.id}
              aria-hidden='true'
              data-testid={`translation-resize-${c.id}-${cell.key}`}
              title={t('production.lettererTranslate.resizeHandle')}
              onPointerDown={(e) => onPointerDown(e, cell, { kind: 'resize', corner: c.id })}
              className={cn(
                'absolute z-20 h-4 w-4 touch-none rounded-none border-2 border-studio-accent bg-studio-paper-pure',
                c.position,
                c.cursor,
              )}
            />
          ))}
          <span
            aria-hidden='true'
            data-testid={`translation-rotate-${cell.key}`}
            title={t('production.lettererTranslate.rotateHandle')}
            onPointerDown={(e) => onPointerDown(e, cell, { kind: 'rotate' })}
            className='absolute -top-8 left-1/2 z-20 flex h-5 w-5 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-none border-2 border-studio-accent bg-studio-paper-pure text-studio-accent-text'
          >
            <RotateCw className='h-3 w-3' />
          </span>
          {shape === 'oval' && (
            <TailHandle
              element={{ elementId: cell.key, width: box.width, height: box.height }}
              tail={tail}
              title={t('production.lettererTranslate.tailHandle')}
              onMove={(next) => onTailMove(cell.key, next)}
              onCommit={(next) => onTailCommit(cell, next)}
            />
          )}
        </>
      )}
    </div>
  );
});

/** Chế độ xem SFX (plan 14 §4.3): chỉ gốc, như độc giả thấy, hoặc gốc mờ 35% dưới bản dịch. */
export type SfxViewMode = 'original' | 'translated' | 'overlay';

const isSfxElement = (type: string) => type.toUpperCase().includes('SOUND');

export interface TranslationDeskCanvasProps {
  page: TranslationWorkspacePageDto;
  cells: TranslationCell[];
  drafts: Record<string, string>;
  fits: Map<string, CellFit>;
  artUrl?: string | null;
  zoom: number;
  selectedKey: string | null;
  hoveredKey: string | null;
  /** IMP-8.5: khoá ô các bóng Editor yêu cầu sửa (viền đỏ). */
  flaggedKeys?: ReadonlySet<string>;
  readOnly: boolean;
  /** Mã ngôn ngữ đích để áp dụng quy tắc hoa/thường khi vẽ chữ. */
  activeLang?: string;
  /** Phím `\`: hiện chữ gốc mờ ngay trên trang dịch. */
  showSourceText: boolean;
  sideBySide: boolean;
  /** Mặc định 'translated'. */
  sfxView?: SfxViewMode;
  originalLabel: string;
  translationLabel: string;
  onSelect: (key: string | null) => void;
  onCommitBox: (cell: TranslationCell, box: Box) => void;
  onCommitRotation: (cell: TranslationCell, degrees: number) => void;
  onCommitTail: (cell: TranslationCell, tail: TailPoint) => void;
  /** Kéo chú thích SFX giữ gốc tới chỗ mới (px trang, tâm cạnh trên). */
  onCommitGloss?: (cell: TranslationCell, pos: { x: number; y: number }) => void;
  onFixOverflow?: (cell: TranslationCell) => void;
  onDoubleClickBalloon?: (key: string) => void;
}

/** Cỡ và điểm neo chú thích, khớp `SfxGloss` ở BE (ảnh xuất và kiểm vùng cấm dùng cùng công thức). */
const glossFontSize = (pageH: number) => Math.max(14, Math.round(pageH * 0.012));
const glossAnchor = (el: TranslationCell['element']) => ({
  x: el.glossX ?? el.x + el.width / 2,
  y: el.glossY ?? el.y + el.height + 4,
});

/** Trang dịch L12: bản dịch đặt đúng chỗ bóng gốc, số thứ tự đọc khớp mã K ở cột phải. */
export const TranslationDeskCanvas: React.FC<TranslationDeskCanvasProps> = ({
  page,
  cells,
  drafts,
  fits,
  artUrl,
  zoom,
  selectedKey,
  hoveredKey,
  flaggedKeys,
  readOnly,
  activeLang,
  showSourceText,
  sideBySide,
  sfxView = 'translated',
  originalLabel,
  translationLabel,
  onSelect,
  onCommitBox,
  onCommitRotation,
  onCommitTail,
  onCommitGloss,
  onFixOverflow,
  onDoubleClickBalloon,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [glossDrag, setGlossDrag] = useState<{ key: string; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<{ key: string; draft: DragDraft } | null>(null);
  const W = page.widthPx || 1200;
  const H = page.heightPx || 1800;
  useFontsVersion();

  const startDrag = (e: React.PointerEvent, cell: TranslationCell, mode: DragMode) => {
    if (readOnly || e.button !== 0) return;
    e.stopPropagation();
    onSelect(cell.key);
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = W / rect.width;
    const origin = { x: e.clientX, y: e.clientY };
    const el = cell.element;
    const start: Box = { x: el.x, y: el.y, width: el.width, height: el.height };
    // Tâm bóng trên màn hình: góc xoay đo từ tâm tới con trỏ
    const center = {
      x: rect.left + ((el.x + el.width / 2) / W) * rect.width,
      y: rect.top + ((el.y + el.height / 2) / H) * rect.height,
    };
    let latestDraft: DragDraft | null = null;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - origin.x) * scale;
      const dy = (ev.clientY - origin.y) * scale;
      if (mode.kind === 'move') {
        latestDraft = {
          box: { ...start, x: Math.round(start.x + dx), y: Math.round(start.y + dy) },
        };
      } else if (mode.kind === 'resize') {
        const r = resizeFromCorner(
          { x: start.x, y: start.y, w: start.width, h: start.height },
          mode.corner,
          dx,
          dy,
          { w: MIN_BOX.width, h: MIN_BOX.height },
          { width: W, height: H },
        );
        latestDraft = { box: { x: r.x, y: r.y, width: r.w, height: r.h } };
      } else {
        const raw = (Math.atan2(ev.clientY - center.y, ev.clientX - center.x) * 180) / Math.PI + 90;
        const step = ev.shiftKey ? 15 : 1;
        let deg = Math.round(raw / step) * step;
        if (deg > 180) deg -= 360;
        latestDraft = { rotation: deg === -180 ? 180 : deg };
      }
      setDrag({ key: cell.key, draft: latestDraft });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      const done = latestDraft as DragDraft | null;
      if (!done) return;
      if (done.box) onCommitBox(cell, done.box);
      else if (done.rotation !== undefined && done.rotation !== (el.rotation ?? 0))
        onCommitRotation(cell, done.rotation);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const commitTail = (cell: TranslationCell, tail: TailPoint) => {
    setDrag(null);
    onCommitTail(cell, tail);
  };

  const latest = useRef({ startDrag, onSelect, commitTail });
  latest.current = { startDrag, onSelect, commitTail };
  const onBalloonPointerDown = useCallback(
    (e: React.PointerEvent, cell: TranslationCell, mode: DragMode) =>
      latest.current.startDrag(e, cell, mode),
    [],
  );
  const onBalloonSelect = useCallback((key: string) => latest.current.onSelect(key), []);
  const onTailMove = useCallback(
    (key: string, tail: TailPoint) => setDrag({ key, draft: { tail } }),
    [],
  );
  const onTailCommit = useCallback(
    (cell: TranslationCell, tail: TailPoint) => latest.current.commitTail(cell, tail),
    [],
  );

  /** Chữ gốc mờ đè lên trang dịch (phím `\`): chỉ để đối chiếu, không bắt chuột. */
  const ghostBalloon = (src: TranslationSourceElementDto) => (
    <div
      key={`ghost-${src.elementId}`}
      aria-hidden='true'
      className={cn(
        'pointer-events-none absolute flex items-center justify-center overflow-hidden border border-dashed border-studio-line-control bg-studio-paper-pure/60 px-[4%] text-center opacity-70',
        isNarration(src.elementType) ? 'rounded-none' : 'rounded-[40%]',
      )}
      style={{ ...place(src, W, H), zIndex: src.zIndex + 1 }}
    >
      <span className='whitespace-pre-wrap break-words' style={textCss(cellStyle(src), W)}>
        {src.text}
      </span>
    </div>
  );

  /** Bóng gốc ở chế độ song song: cùng hình bóng, đuôi, góc xoay như bàn chữ gốc. */
  const sourceBalloon = (src: TranslationSourceElementDto, opacity = 1) => (
    <div
      key={`src-${src.elementId}`}
      className='pointer-events-none absolute'
      style={{ ...place(src, W, H), zIndex: opacity < 1 ? 0 : src.zIndex + 1, opacity }}
    >
      <BalloonShape
        element={{
          elementId: src.elementId,
          elementType: src.elementType,
          style: textStyleOf(src.style),
          width: src.width,
          height: src.height,
          content: src.text ?? '',
        }}
        pageWidth={W}
      />
    </div>
  );

  const startGlossDrag = (e: React.PointerEvent, cell: TranslationCell) => {
    if (readOnly || !onCommitGloss || e.button !== 0) return;
    e.stopPropagation();
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = W / rect.width;
    const start = glossAnchor(cell.element);
    const origin = { x: e.clientX, y: e.clientY };
    let last: { x: number; y: number } | null = null;
    const move = (ev: PointerEvent) => {
      last = {
        x: Math.round(start.x + (ev.clientX - origin.x) * scale),
        y: Math.round(start.y + (ev.clientY - origin.y) * scale),
      };
      setGlossDrag({ key: cell.key, ...last });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setGlossDrag(null);
      if (last) onCommitGloss(cell, last);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const glossLabel = (cell: TranslationCell) => {
    const el = cell.element;
    const pos = glossDrag?.key === cell.key ? glossDrag : glossAnchor(el);
    const fs = glossFontSize(H);
    return (
      <div
        key={`gloss-${cell.key}`}
        data-testid='sfx-gloss-label'
        onPointerDown={(e) => startGlossDrag(e, cell)}
        className={cn(
          'absolute -translate-x-1/2 whitespace-nowrap font-studio text-studio-ink',
          !readOnly && onCommitGloss && 'cursor-move',
        )}
        style={{
          left: `${(pos.x / W) * 100}%`,
          top: `${(pos.y / H) * 100}%`,
          fontSize: pageUnit(fs, W),
          zIndex: 999,
          WebkitTextStroke: '3px white',
          paintOrder: 'stroke fill',
        }}
      >
        {el.gloss}
      </div>
    );
  };

  const translated = (
    <Stage
      page={page}
      artUrl={artUrl}
      zoom={zoom}
      label={sideBySide ? translationLabel : undefined}
      frameRef={frameRef}
      onBackgroundClick={() => onSelect(null)}
    >
      {showSourceText && page.sourceElements.map(ghostBalloon)}
      {sfxView !== 'translated' &&
        page.sourceElements
          .filter((src) => isSfxElement(src.elementType))
          .map((src) => sourceBalloon(src, sfxView === 'overlay' ? 0.35 : 1))}
      {cells
        .filter(
          (cell) =>
            sfxView !== 'original' &&
            cell.element.disposition === 'KeepOriginal' &&
            cell.element.gloss,
        )
        .map(glossLabel)}
      {cells
        .filter((cell) => sfxView !== 'original' || !isSfxElement(cell.element.elementType))
        .map((cell) => (
          <TranslationBalloon
            key={cell.key}
            cell={cell}
            text={drafts[cell.key] ?? cell.element.text ?? ''}
            fit={fits.get(cell.key)}
            draft={drag?.key === cell.key ? drag.draft : null}
            selected={selectedKey === cell.key}
            hovered={hoveredKey === cell.key}
            flagged={flaggedKeys?.has(cell.key) ?? false}
            readOnly={readOnly}
            activeLang={activeLang}
            W={W}
            H={H}
            onPointerDown={onBalloonPointerDown}
            onSelect={onBalloonSelect}
            onTailMove={onTailMove}
            onTailCommit={onTailCommit}
            onFixOverflow={onFixOverflow}
            onDoubleClick={onDoubleClickBalloon}
          />
        ))}
    </Stage>
  );

  if (!sideBySide) return translated;
  return (
    <div
      className='flex flex-wrap items-start justify-center gap-4'
      data-testid='translation-side-by-side'
    >
      <Stage page={page} artUrl={artUrl} zoom={zoom} label={originalLabel}>
        {page.sourceElements.map((src) => sourceBalloon(src))}
      </Stage>
      {translated}
    </div>
  );
};
