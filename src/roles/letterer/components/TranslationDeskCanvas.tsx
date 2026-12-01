import React, { memo, useCallback, useRef, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type {
  TranslationSourceElementDto,
  TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import type { TextStyleDto } from '@/services/element.service';
import { pageUnit, textStyleCss } from '@/shared/lib/lettering/textStyle';
import {
  cellStyle,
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
      {label && <figcaption className='text-xs font-semibold text-stone-600'>{label}</figcaption>}
      <div
        ref={frameRef}
        data-testid='translation-page-stage'
        onClick={onBackgroundClick}
        className='relative overflow-hidden rounded-sm border border-stone-300/80 bg-white shadow-md'
        style={{
          width: LETTERER_CANVAS_BASE_WIDTH * zoom,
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

type DragMode = 'move' | 'resize';

interface BalloonProps {
  cell: TranslationCell;
  text: string;
  fit?: CellFit;
  dragBox: Box | null;
  selected: boolean;
  hovered: boolean;
  readOnly: boolean;
  W: number;
  H: number;
  onPointerDown: (e: React.PointerEvent, cell: TranslationCell, mode: DragMode) => void;
  onSelect: (key: string) => void;
}

/** Một bóng dịch; chỉ render lại khi chữ, khung, cỡ hay trạng thái chọn của chính nó đổi. */
const TranslationBalloon = memo(function TranslationBalloon({
  cell,
  text,
  fit,
  dragBox,
  selected,
  hovered,
  readOnly,
  W,
  H,
  onPointerDown,
  onSelect,
}: BalloonProps) {
  const { t } = useTranslation();
  const el = cell.element;
  const box = dragBox ? { ...el, ...dragBox } : el;
  const isEmpty = !text.trim();
  const overflowLines = fit && fit.overflow ? Math.max(1, fit.lines - fit.capacity) : 0;
  return (
    <div
      role='button'
      tabIndex={-1}
      aria-label={t('production.lettererTranslate.balloonAria', { n: cell.order })}
      data-testid={`translation-balloon-${cell.key}`}
      onPointerDown={(e) => onPointerDown(e, cell, 'move')}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(cell.key);
      }}
      className={cn(
        'absolute flex items-center justify-center border bg-white px-[4%] text-center',
        isNarration(el.elementType) ? 'rounded-sm' : 'rounded-[40%]',
        cell.isSfx && 'border-dotted',
        isEmpty && 'border-dashed border-rose-400',
        overflowLines > 0 && 'border-2 border-rose-500',
        !isEmpty && overflowLines === 0 && 'border-stone-800',
        hovered && 'border-2',
        selected && 'border-orange-500 ring-2 ring-orange-400',
        !readOnly && 'cursor-move touch-none',
      )}
      style={{ ...place(box, W, H), zIndex: el.zIndex + 1 }}
    >
      <span
        aria-hidden='true'
        className='absolute -left-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-violet-600 px-1 text-xs font-bold text-white'
      >
        {cell.order}
      </span>
      <span className='overflow-hidden'>
        {isEmpty ? (
          <span className='text-xs italic text-rose-500'>
            {t('production.lettererTranslate.untranslatedMark')}
          </span>
        ) : (
          <span className='whitespace-pre-wrap break-words' style={textCss(cellStyle(el), W)}>
            {text}
          </span>
        )}
      </span>
      {overflowLines > 0 && (
        <span className='absolute left-1/2 top-full mt-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-rose-600 px-1 text-xs font-bold text-white'>
          {t('production.lettererTranslate.overflowMark', { n: overflowLines })}
        </span>
      )}
      {!readOnly && selected && (
        <span
          aria-hidden='true'
          title={t('production.lettererTranslate.resizeHandle')}
          onPointerDown={(e) => onPointerDown(e, cell, 'resize')}
          className='absolute bottom-0 right-0 h-3 w-3 cursor-se-resize rounded-sm bg-orange-500'
        />
      )}
    </div>
  );
});

export interface TranslationDeskCanvasProps {
  page: TranslationWorkspacePageDto;
  cells: TranslationCell[];
  drafts: Record<string, string>;
  fits: Map<string, CellFit>;
  artUrl?: string | null;
  zoom: number;
  selectedKey: string | null;
  hoveredKey: string | null;
  readOnly: boolean;
  /** Phím `\`: hiện chữ gốc mờ ngay trên trang dịch. */
  showSourceText: boolean;
  sideBySide: boolean;
  originalLabel: string;
  translationLabel: string;
  onSelect: (key: string | null) => void;
  onCommitBox: (cell: TranslationCell, box: Box) => void;
}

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
  readOnly,
  showSourceText,
  sideBySide,
  originalLabel,
  translationLabel,
  onSelect,
  onCommitBox,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ key: string; box: Box } | null>(null);
  const W = page.widthPx || 1200;
  const H = page.heightPx || 1800;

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
    let latest = start;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - origin.x) * scale;
      const dy = (ev.clientY - origin.y) * scale;
      latest =
        mode === 'move'
          ? { ...start, x: Math.round(start.x + dx), y: Math.round(start.y + dy) }
          : {
              ...start,
              width: Math.max(MIN_BOX.width, Math.round(start.width + dx)),
              height: Math.max(MIN_BOX.height, Math.round(start.height + dy)),
            };
      setDrag({ key: cell.key, box: latest });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (latest !== start) onCommitBox(cell, latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const latest = useRef({ startDrag, onSelect });
  latest.current = { startDrag, onSelect };
  const onBalloonPointerDown = useCallback(
    (e: React.PointerEvent, cell: TranslationCell, mode: DragMode) =>
      latest.current.startDrag(e, cell, mode),
    [],
  );
  const onBalloonSelect = useCallback((key: string) => latest.current.onSelect(key), []);

  const sourceBalloon = (src: TranslationSourceElementDto, ghost: boolean) => (
    <div
      key={`src-${src.elementId}`}
      aria-hidden={ghost ? 'true' : undefined}
      className={cn(
        'absolute flex items-center justify-center overflow-hidden border px-[4%] text-center',
        isNarration(src.elementType) ? 'rounded-sm' : 'rounded-[40%]',
        ghost
          ? 'pointer-events-none border-dashed border-stone-400 bg-white/60 opacity-70'
          : 'border-stone-800 bg-white',
      )}
      style={{ ...place(src, W, H), zIndex: src.zIndex + 1 }}
    >
      <span className='whitespace-pre-wrap break-words' style={textCss(cellStyle(src), W)}>
        {src.text}
      </span>
    </div>
  );

  const translated = (
    <Stage
      page={page}
      artUrl={artUrl}
      zoom={zoom}
      label={sideBySide ? translationLabel : undefined}
      frameRef={frameRef}
      onBackgroundClick={() => onSelect(null)}
    >
      {showSourceText && page.sourceElements.map((src) => sourceBalloon(src, true))}
      {cells.map((cell) => (
        <TranslationBalloon
          key={cell.key}
          cell={cell}
          text={drafts[cell.key] ?? cell.element.text ?? ''}
          fit={fits.get(cell.key)}
          dragBox={drag?.key === cell.key ? drag.box : null}
          selected={selectedKey === cell.key}
          hovered={hoveredKey === cell.key}
          readOnly={readOnly}
          W={W}
          H={H}
          onPointerDown={onBalloonPointerDown}
          onSelect={onBalloonSelect}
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
        {page.sourceElements.map((src) => sourceBalloon(src, false))}
      </Stage>
      {translated}
    </div>
  );
};
