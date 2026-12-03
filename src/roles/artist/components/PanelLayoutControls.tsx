import React, { useEffect, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  AlertTriangle,
  Check,
  CheckCircle2,
  Grid2x2,
  MousePointerClick,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_GAP,
  DEFAULT_MARGIN,
  round1,
  type AlignMode,
  type DragMode,
  type GapLabel,
  type Guide,
  type LayoutIssue,
  type Rect,
  type SplitPreset,
} from '@/shared/utils/panelLayout';
import type { PanelDto } from '@/types/pipeline';
import type { PageDto } from '@/services/page.service';
import { useTranslation } from '@/lib/i18n';

const HANDLES: Array<{
  id: Exclude<DragMode, 'move'>;
  style: React.CSSProperties;
  cursor: string;
}> = [
  { id: 'nw', style: { left: 0, top: 0 }, cursor: 'nwse-resize' },
  { id: 'n', style: { left: '50%', top: 0, marginLeft: -4 }, cursor: 'ns-resize' },
  { id: 'ne', style: { right: 0, top: 0 }, cursor: 'nesw-resize' },
  { id: 'e', style: { right: 0, top: '50%', marginTop: -4 }, cursor: 'ew-resize' },
  { id: 'se', style: { right: 0, bottom: 0 }, cursor: 'nwse-resize' },
  { id: 's', style: { left: '50%', bottom: 0, marginLeft: -4 }, cursor: 'ns-resize' },
  { id: 'sw', style: { left: 0, bottom: 0 }, cursor: 'nesw-resize' },
  { id: 'w', style: { left: 0, top: '50%', marginTop: -4 }, cursor: 'ew-resize' },
];

/** 8 tay nắm đổi kích thước hiện quanh khung đang chọn. */
export const PanelResizeHandles: React.FC<{
  onStart: (mode: Exclude<DragMode, 'move'>, e: React.PointerEvent) => void;
}> = ({ onStart }) => (
  <>
    {HANDLES.map((h) => (
      <span
        key={h.id}
        data-testid={`panel-handle-${h.id}`}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStart(h.id, e);
        }}
        className='absolute w-2 h-2 bg-studio-paper-pure border border-orange-500 rounded-sm z-30'
        style={{ ...h.style, cursor: h.cursor, touchAction: 'none' }}
      />
    ))}
  </>
);

/** Đường dóng + nhãn khoảng cách (%) phủ lên trang khi đang kéo. */
export const LayoutGuidesOverlay: React.FC<{ guides: Guide[]; gaps: GapLabel[] }> = ({
  guides,
  gaps,
}) => (
  <div className='absolute inset-0 pointer-events-none z-40' data-testid='layout-guides'>
    {guides.map((g, i) => (
      <div
        key={`g-${i}`}
        className='absolute bg-orange-500/80'
        style={
          g.axis === 'x'
            ? { left: `${g.pos}%`, top: 0, bottom: 0, width: 1 }
            : { top: `${g.pos}%`, left: 0, right: 0, height: 1 }
        }
      />
    ))}
    {gaps.map((g, i) => (
      <div
        key={`gap-${i}`}
        className='absolute flex items-center justify-center'
        style={
          g.axis === 'y'
            ? { left: `${g.at}%`, top: `${g.from}%`, height: `${g.to - g.from}%`, width: 0 }
            : { top: `${g.at}%`, left: `${g.from}%`, width: `${g.to - g.from}%`, height: 0 }
        }
      >
        <span className='bg-orange-600 text-white text-xs font-mono px-1.5 py-0.5 rounded shadow-2xs whitespace-nowrap'>
          {g.value}%
        </span>
      </div>
    ))}
  </div>
);

interface ToolbarProps {
  panelCount: number;
  selectedCount: number;
  issues: LayoutIssue[];
  busy: boolean;
  canEdit?: boolean;
  onRelayout: (preset: SplitPreset, count: number, margin: number, gap: number) => void;
  onAlign: (mode: AlignMode) => void;
  onDistribute: (axis: 'x' | 'y') => void;
  onStraighten: () => void;
  onSelectAll: () => void;
  /** Nút đặt trước nhóm công cụ (Áp dụng mẫu khung, Thêm panel). */
  leading?: React.ReactNode;
  /** Công cụ cho khung đang chọn (chia/xoá). */
  trailing?: React.ReactNode;
}

const PRESET_LABEL_KEYS: Record<SplitPreset, string> = {
  vertical: 'panelLayout.presetVertical',
  horizontal: 'panelLayout.presetHorizontal',
  grid: 'panelLayout.presetGrid',
};

const ALIGN_BUTTONS: Array<{ mode: AlignMode; labelKey: string; Icon: React.ElementType }> = [
  { mode: 'left', labelKey: 'panelLayout.alignLeft', Icon: AlignStartVertical },
  { mode: 'centerX', labelKey: 'panelLayout.alignCenterX', Icon: AlignCenterVertical },
  { mode: 'right', labelKey: 'panelLayout.alignRight', Icon: AlignEndVertical },
  { mode: 'top', labelKey: 'panelLayout.alignTop', Icon: AlignStartHorizontal },
  { mode: 'centerY', labelKey: 'panelLayout.alignCenterY', Icon: AlignCenterHorizontal },
  { mode: 'bottom', labelKey: 'panelLayout.alignBottom', Icon: AlignEndHorizontal },
];

/**
 * Thanh điều khiển phía trên Canvas của Bàn vẽ:
 * Chỉ hiện khi bật "Sửa bố cục": công cụ bố cục, căn chỉnh và trạng thái cân đối.
 */
export const PanelLayoutToolbar: React.FC<ToolbarProps> = ({
  panelCount,
  selectedCount,
  issues,
  busy,
  canEdit = true,
  onRelayout,
  onAlign,
  onDistribute,
  onStraighten,
  onSelectAll,
  leading,
  trailing,
}) => {
  const { t } = useTranslation('artist');
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(Math.max(panelCount, 1));
  const [preset, setPreset] = useState<SplitPreset>('vertical');
  const [margin, setMargin] = useState(DEFAULT_MARGIN);
  const [gap, setGap] = useState(DEFAULT_GAP);

  useEffect(() => {
    setCount((c) => Math.max(c, panelCount, 1));
  }, [panelCount]);

  const canAlign = canEdit && selectedCount >= 2 && !busy;
  const canDistribute = canEdit && selectedCount >= 3 && !busy;

  return (
    <div
      className='bg-studio-paper-pure/95 border border-studio-line-soft rounded-xl p-1.5 shadow-xs space-y-1'
      data-testid='panel-layout-toolbar'
    >
      {/* Hàng 1 — "Công cụ" */}
      <div className='flex items-center justify-between gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar flex-nowrap min-w-0'>
        {/* Trái: nhóm Bố cục + nhóm Căn chỉnh */}
        <div className='flex items-center gap-1.5 shrink-0 flex-nowrap'>
          {leading}
          {canEdit && (
            <>
              <button
                type='button'
                data-testid='layout-relayout-toggle'
                onClick={() => setOpen((v) => !v)}
                disabled={busy}
                className='px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-studio-accent-soft text-orange-900 border border-orange-200/80 hover:bg-orange-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors shadow-2xs'
                title={t('panelLayout.relayoutTitle')}
              >
                <Grid2x2 className='w-3.5 h-3.5 text-orange-600' />
                <span>{t('panelLayout.relayoutBtn')}</span>
              </button>
              <button
                type='button'
                onClick={onSelectAll}
                className='px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-paper-warm cursor-pointer transition-colors shadow-2xs'
                title={t('panelLayout.selectAllTitle')}
              >
                {t('panelLayout.selectAllBtn')}
              </button>
              <span className='w-px h-5 bg-[#E7E7E7] mx-0.5' />
            </>
          )}

          {/* Nhóm Căn chỉnh */}
          {ALIGN_BUTTONS.map(({ mode, labelKey, Icon }) => {
            const label = t(labelKey);
            return (
              <button
                key={mode}
                type='button'
                title={`${label}${!canAlign ? t('panelLayout.minTwoPanelsHint') : ''}`}
                aria-label={label}
                disabled={!canAlign}
                onClick={() => onAlign(mode)}
                className='p-1.5 rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-2xs'
              >
                <Icon className='w-3.5 h-3.5' />
              </button>
            );
          })}
          <span className='w-px h-5 bg-[#E7E7E7] mx-0.5' />
          <button
            type='button'
            title={`${t('panelLayout.distributeX')}${!canDistribute ? t('panelLayout.minThreePanelsHint') : ''}`}
            aria-label={t('panelLayout.distributeX')}
            disabled={!canDistribute}
            onClick={() => onDistribute('x')}
            className='p-1.5 rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-2xs'
          >
            <AlignHorizontalSpaceBetween className='w-3.5 h-3.5' />
          </button>
          <button
            type='button'
            title={`${t('panelLayout.distributeY')}${!canDistribute ? t('panelLayout.minThreePanelsHint') : ''}`}
            aria-label={t('panelLayout.distributeY')}
            disabled={!canDistribute}
            onClick={() => onDistribute('y')}
            className='p-1.5 rounded-lg border border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors shadow-2xs'
          >
            <AlignVerticalSpaceBetween className='w-3.5 h-3.5' />
          </button>
        </div>

        {trailing}
        {/* Phải: Dòng trạng thái ngắn + Huy hiệu */}
        <div className='flex items-center gap-2 shrink-0 flex-nowrap ml-auto'>
          <span className='text-xs text-studio-ink-subtle font-medium'>
            {t('panelLayout.selectedCountHint', { count: selectedCount })}
          </span>
          {panelCount >= 2 &&
            (issues.length === 0 ? (
              <span
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs whitespace-nowrap'
                data-testid='layout-ok'
              >
                <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' />
                {t('panelLayout.layoutBalanced')}
              </span>
            ) : (
              <span
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 shadow-2xs whitespace-nowrap'
                data-testid='layout-issues-badge'
              >
                <AlertTriangle className='w-3.5 h-3.5 text-amber-600' />
                {t('panelLayout.layoutIssues', { count: issues.length })}
              </span>
            ))}
        </div>
      </div>

      {/* Form chia lại N khung */}
      {open && canEdit && (
        <div
          className='p-3.5 bg-studio-accent-soft/40 border border-orange-200/80 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs'
          data-testid='layout-relayout-form'
        >
          <label className='flex flex-col gap-1'>
            <span className='text-studio-ink-muted font-semibold'>
              {t('panelLayout.panelCountLabel', { count: panelCount })}
            </span>
            <input
              type='number'
              min={Math.max(panelCount, 1)}
              max={12}
              value={count}
              data-testid='layout-count'
              onChange={(e) => setCount(parseInt(e.target.value, 10) || panelCount || 1)}
              className='px-2.5 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg font-mono text-xs focus:outline-none focus:border-orange-500'
            />
          </label>
          <label className='flex flex-col gap-1'>
            <span className='text-studio-ink-muted font-semibold'>
              {t('panelLayout.splitTypeLabel')}
            </span>
            <select
              value={preset}
              data-testid='layout-preset'
              onChange={(e) => setPreset(e.target.value as SplitPreset)}
              className='px-2.5 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg text-xs font-medium focus:outline-none focus:border-orange-500'
            >
              {(Object.keys(PRESET_LABEL_KEYS) as SplitPreset[]).map((k) => (
                <option key={k} value={k}>
                  {t(PRESET_LABEL_KEYS[k])}
                </option>
              ))}
            </select>
          </label>
          <label className='flex flex-col gap-1'>
            <span className='text-studio-ink-muted font-semibold'>
              {t('panelLayout.marginLabel')}
            </span>
            <input
              type='number'
              step={0.5}
              min={0}
              max={15}
              value={margin}
              onChange={(e) => setMargin(Math.max(0, parseFloat(e.target.value) || 0))}
              className='px-2.5 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg font-mono text-xs focus:outline-none focus:border-orange-500'
            />
          </label>
          <label className='flex flex-col gap-1'>
            <span className='text-studio-ink-muted font-semibold'>{t('panelLayout.gapLabel')}</span>
            <input
              type='number'
              step={0.5}
              min={0}
              max={10}
              value={gap}
              onChange={(e) => setGap(Math.max(0, parseFloat(e.target.value) || 0))}
              className='px-2.5 py-1.5 bg-studio-paper-pure border border-studio-line-soft rounded-lg font-mono text-xs focus:outline-none focus:border-orange-500'
            />
          </label>
          <p className='col-span-1 sm:col-span-2 text-xs text-studio-ink-subtle'>
            {t('panelLayout.relayoutNote')}
          </p>
          <button
            type='button'
            data-testid='layout-relayout-apply'
            disabled={busy || count < panelCount}
            onClick={() => onRelayout(preset, count, margin, gap)}
            className='col-span-1 sm:col-span-2 py-2 rounded-xl bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink font-semibold text-xs shadow-soft-sm disabled:opacity-50 cursor-pointer transition-all'
          >
            {busy ? t('panelLayout.applying') : t('panelLayout.applyRelayout', { count })}
          </button>
        </div>
      )}

      {/* Danh sách cảnh báo lệch (nếu có) */}
      {panelCount >= 2 && issues.length > 0 && (
        <div
          className='p-2.5 bg-amber-50/80 border border-amber-200 rounded-xl space-y-1.5'
          data-testid='layout-issues'
        >
          {issues.map((i, idx) => (
            <p key={idx} className='text-xs text-amber-800 flex items-start gap-1 font-medium'>
              <AlertTriangle className='w-3.5 h-3.5 mt-px shrink-0 text-amber-600' /> {i.message}
            </p>
          ))}
          {canEdit && (
            <button
              type='button'
              data-testid='layout-straighten'
              onClick={onStraighten}
              disabled={busy}
              className='mt-1 px-2.5 py-1 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors shadow-2xs'
              title={t('panelLayout.straightenTitle')}
            >
              <Wand2 className='w-3.5 h-3.5' /> {t('panelLayout.straightenBtn')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** Vị trí, kích thước và lề của khung đang chọn (hiện trong Chi tiết → Khung). */
export const PanelReadout: React.FC<{
  selectedPanel?: PanelDto | null;
  selectedPage?: PageDto | null;
  panelRect?: Rect | null;
}> = ({ selectedPanel, selectedPage, panelRect }) => {
  const { t } = useTranslation('artist');
  return selectedPanel && panelRect && selectedPage ? (
    (() => {
      const pw = selectedPage.widthPx || 1200;
      const ph = selectedPage.heightPx || 1800;
      const px = (v: number, total: number) => Math.round((v / 100) * total);
      const left = round1(panelRect.x);
      const rightM = round1(100 - panelRect.x - panelRect.w);
      const topM = round1(panelRect.y);
      const bottomM = round1(100 - panelRect.y - panelRect.h);
      const diffM = round1(Math.abs(left - rightM));
      const symmetric = diffM <= 0.2;

      return (
        <div
          className='bg-studio-paper-pure sm:bg-studio-paper-warm border border-studio-line-soft rounded-xl p-1.5 shadow-2xs flex flex-col gap-1 text-xs'
          data-testid='panel-readout'
        >
          <div className='flex items-center justify-between gap-2 flex-wrap'>
            <div className='flex items-center gap-1.5'>
              <span className='px-1.5 py-0.2 rounded-md bg-orange-100/80 text-orange-900 border border-orange-200/80 font-bold text-xs shadow-2xs'>
                {t('panelLayout.panelNumberBadge', { number: selectedPanel.panelNumber })}
              </span>
              {selectedPanel.sceneId && (
                <span className='text-xs text-studio-ink-subtle font-medium'>
                  {t('panelLayout.sceneAssigned')}
                </span>
              )}
            </div>
            <div className='flex items-center gap-2 flex-wrap'>
              <div>
                <span className='text-studio-ink-subtle font-medium'>
                  {t('panelLayout.positionLabel')}
                </span>
                <span className='text-studio-ink font-medium font-mono'>
                  X {left}%{' '}
                  <span className='text-studio-ink-subtle font-normal'>
                    ({px(panelRect.x, pw)}px)
                  </span>{' '}
                  · Y {topM}%{' '}
                  <span className='text-studio-ink-subtle font-normal'>
                    ({px(panelRect.y, ph)}px)
                  </span>
                </span>
              </div>
              <span className='text-studio-ink-faint'>•</span>
              <div>
                <span className='text-studio-ink-subtle font-medium'>
                  {t('panelLayout.sizeLabel')}
                </span>
                <span className='text-studio-ink font-medium font-mono'>
                  {round1(panelRect.w)}% × {round1(panelRect.h)}%{' '}
                  <span className='text-studio-ink-subtle font-normal'>
                    ({px(panelRect.w, pw)} × {px(panelRect.h, ph)}px)
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className='pt-1 border-t border-studio-line-soft flex items-center justify-between flex-wrap gap-2 text-xs'>
            <div className='flex items-center gap-1.5 flex-wrap'>
              <span className='font-mono text-studio-ink-muted'>
                {t('panelLayout.marginLeftRight', { left, right: rightM })}
              </span>
              {symmetric ? (
                <span className='inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-medium'>
                  <Check className='w-3 h-3 text-emerald-600' /> {t('panelLayout.centered')}
                </span>
              ) : (
                <span className='inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 border border-amber-200 text-xs font-medium'>
                  {t('panelLayout.offset', { diff: diffM })}
                </span>
              )}
            </div>
            <div className='font-mono text-studio-ink-muted'>
              {t('panelLayout.marginTopBottom', { top: topM, bottom: bottomM })}
            </div>
          </div>
        </div>
      );
    })()
  ) : (
    <div
      className='bg-studio-paper-warm/80 border border-dashed border-studio-line-soft rounded-xl p-2 flex items-center justify-center text-xs text-studio-ink-faint'
      data-testid='panel-readout'
    >
      <span className='flex items-center gap-2 text-studio-ink-subtle font-medium'>
        <MousePointerClick className='w-4 h-4 text-studio-ink-faint shrink-0' />
        {t('panelLayout.selectPanelHint')}
      </span>
    </div>
  );
};
