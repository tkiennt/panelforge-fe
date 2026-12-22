import React, { useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';
import { ArtworkCanvas, type Box } from '@/roles/editor/views/artwork-review/ArtworkCanvas';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { Spinner } from '@/shared/ui';

/** Vùng khoanh khi mở lại: luôn thuộc một Panel của trang (TASK-16.13). */
export interface ReopenRegion {
  panelId: string;
  box: Box;
}

/** Panel chứa tâm vùng khoanh; null khi tâm nằm ngoài mọi Panel. */
export function panelAtBoxCenter(box: Box, panels: PanelDto[]): PanelDto | null {
  const cx = (box.x + box.w / 2) * 100;
  const cy = (box.y + box.h / 2) * 100;
  return (
    panels.find((p) => {
      if (!p.boundingBox) return false;
      try {
        const b = parseBoundingBox(p.boundingBox);
        return (
          cx >= b.percentX &&
          cx <= b.percentX + b.percentW &&
          cy >= b.percentY &&
          cy <= b.percentY + b.percentH
        );
      } catch {
        return false;
      }
    }) ?? null
  );
}

export interface ReopenStageTaskFormProps {
  /** Các Panel thuộc trang của ô cần mở lại (bỏ trống khi là ô cấp Chương hoặc chưa tải xong). */
  panels?: PanelDto[];
  busy?: boolean;
  errorMessage?: string | null;
  isGate3Conflict?: boolean;
  testIdPrefix?: string;
  /** Ảnh trang để khoanh vùng cần sửa; bỏ trống = chỉ chọn Panel như trước. */
  pageImageUrl?: string | null;
  onCancel: () => void;
  /** panelIds đã gồm Panel của các vùng khoanh. */
  onConfirm: (reason: string, panelIds: string[], regions: ReopenRegion[]) => Promise<void> | void;
}

export function isReopenConflictError(err: unknown): boolean {
  const e = err as { status?: number; code?: string; response?: { status?: number } } | null;
  return e?.status === 409 || e?.response?.status === 409 || e?.code === 'CONFLICT';
}

/**
 * REV-09 (Q27): Form mở lại ô đã duyệt (Editor/Producer) — bắt buộc nhập lý do, cho phép chọn một hoặc nhiều Panel lỗi
 * (bỏ trống = mở lại cả trang). Xử lý thông báo 409 khi chương đã qua Gate 3 cần Producer mở lại chương.
 */
export const ReopenStageTaskForm: React.FC<ReopenStageTaskFormProps> = ({
  panels = [],
  busy = false,
  errorMessage = null,
  isGate3Conflict = false,
  testIdPrefix = 'reopen-stage-task',
  pageImageUrl = null,
  onCancel,
  onConfirm,
}) => {
  const { t } = useTranslation('review');
  const [reason, setReason] = useState('');
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);
  const [regions, setRegions] = useState<ReopenRegion[]>([]);
  const [regionError, setRegionError] = useState<string | null>(null);

  const orderedPanels = useMemo(
    () =>
      [...panels].sort(
        (a, b) => (a.panelNumber || a.readingOrder || 0) - (b.panelNumber || b.readingOrder || 0),
      ),
    [panels],
  );

  const togglePanel = (panelId: string) => {
    setSelectedPanelIds((prev) =>
      prev.includes(panelId) ? prev.filter((id) => id !== panelId) : [...prev, panelId],
    );
  };

  const selectedPanelNumbers = useMemo(
    () =>
      orderedPanels
        .filter((p) => selectedPanelIds.includes(p.id))
        .map((p, idx) => p.panelNumber || p.readingOrder || idx + 1),
    [orderedPanels, selectedPanelIds],
  );

  const panelNumberOf = (panelId: string) => {
    const idx = orderedPanels.findIndex((p) => p.id === panelId);
    const panel = orderedPanels[idx];
    return panel ? panel.panelNumber || panel.readingOrder || idx + 1 : '?';
  };

  const handleRegionDrawn = (box: Box) => {
    const panel = panelAtBoxCenter(box, orderedPanels);
    if (!panel) {
      setRegionError(t('reopenForm.regionOutsidePanel'));
      return;
    }
    setRegionError(null);
    setRegions((prev) => [...prev, { panelId: panel.id, box }]);
  };

  const handleSubmit = () => {
    const trimmed = reason.trim();
    if (!trimmed || busy) return;
    const panelIds = [...new Set([...selectedPanelIds, ...regions.map((r) => r.panelId)])];
    void onConfirm(trimmed, panelIds, regions);
  };

  return (
    <div
      data-testid={`${testIdPrefix}-form`}
      className='w-full min-w-0 box-border rounded-lg border border-studio-warning-line bg-studio-warning-soft p-3 space-y-2.5 text-xs'
    >
      <div className='space-y-1'>
        <label
          htmlFor={`${testIdPrefix}-reason-input`}
          className='block font-semibold text-studio-warning'
        >
          {t('reopenForm.reasonLabel')}{' '}
          <span aria-hidden='true' className='text-studio-danger'>
            *
          </span>
        </label>
        <textarea
          id={`${testIdPrefix}-reason-input`}
          data-testid={`${testIdPrefix}-reason-input`}
          aria-label={t('reopenForm.reasonLabel')}
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t('reopenForm.reasonPlaceholder')}
          className='block w-full min-w-0 box-border resize-y rounded border border-studio-warning-line bg-studio-paper-pure px-2.5 py-1.5 text-xs leading-snug text-studio-ink focus:border-studio-warning focus:outline-none'
        />
      </div>

      {orderedPanels.length > 0 && (
        <div className='space-y-1.5' role='group' aria-label={t('reopenForm.panelsLabel')}>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-semibold text-studio-warning'>{t('reopenForm.panelsLabel')}</span>
            {selectedPanelIds.length > 0 && (
              <button
                type='button'
                onClick={() => setSelectedPanelIds([])}
                className='text-xs font-medium text-studio-warning hover:underline cursor-pointer'
              >
                {t('reopenForm.clearPanelsBtn')}
              </button>
            )}
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {orderedPanels.map((panel, idx) => {
              const panelNum = panel.panelNumber || panel.readingOrder || idx + 1;
              const checked = selectedPanelIds.includes(panel.id);
              return (
                <label
                  key={panel.id}
                  data-testid={`${testIdPrefix}-panel-${panel.id}`}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold cursor-pointer select-none transition-colors ${
                    checked
                      ? 'border-studio-danger bg-studio-danger-soft text-studio-danger'
                      : 'border-studio-warning-line bg-studio-paper-pure text-studio-ink-muted hover:border-studio-warning-line'
                  }`}
                >
                  <input
                    type='checkbox'
                    checked={checked}
                    onChange={() => togglePanel(panel.id)}
                    className='accent-studio-danger'
                  />
                  <span>{t('reopenForm.panelOption', { number: panelNum })}</span>
                </label>
              );
            })}
          </div>
          <p className='text-xs text-studio-warning/80'>
            {selectedPanelNumbers.length > 0
              ? t('reopenForm.selectedPanelsHint', { panels: selectedPanelNumbers.join(', ') })
              : t('reopenForm.wholePageHint')}
          </p>
        </div>
      )}

      {pageImageUrl && orderedPanels.length > 0 && (
        <div className='space-y-1.5' data-testid={`${testIdPrefix}-regions`}>
          <span className='font-semibold text-studio-warning'>{t('reopenForm.regionsLabel')}</span>
          <p className='text-xs text-studio-warning/80'>{t('reopenForm.regionsHint')}</p>
          <div className='max-h-80 overflow-auto rounded border border-studio-warning-line bg-studio-paper-pure'>
            <ArtworkCanvas
              currentUrl={pageImageUrl}
              currentCaption={t('reopenForm.regionsCanvasCaption')}
              zoom={0.45}
              canDraw={!busy}
              regions={regions.map((r, i) => ({
                id: `reopen-region-${i}`,
                box: r.box,
                label: `M${i + 1}`,
                kind: 'draft' as const,
              }))}
              activeRegionId={null}
              onSelectRegion={() => {}}
              onDrawn={handleRegionDrawn}
              emptyText={t('reopenForm.regionsCanvasCaption')}
            />
          </div>
          {regionError && (
            <p role='alert' className='text-xs text-studio-danger'>
              {regionError}
            </p>
          )}
          {regions.length > 0 && (
            <ul className='flex flex-wrap gap-1.5'>
              {regions.map((r, i) => (
                <li
                  key={`${r.panelId}-${i}`}
                  className='inline-flex items-center gap-1 rounded-md border border-studio-accent-border bg-studio-accent-soft px-2 py-0.5 text-xs font-semibold text-studio-accent-text'
                >
                  <span>
                    {t('reopenForm.regionItem', { index: i + 1, panel: panelNumberOf(r.panelId) })}
                  </span>
                  <button
                    type='button'
                    aria-label={t('reopenForm.removeRegion', { index: i + 1 })}
                    onClick={() => setRegions((prev) => prev.filter((_, j) => j !== i))}
                    className='cursor-pointer rounded p-0.5 hover:bg-studio-accent-soft'
                  >
                    <X className='w-3.5 h-3.5' aria-hidden='true' />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(errorMessage || isGate3Conflict) && (
        <div
          role='alert'
          data-testid={`${testIdPrefix}-error`}
          className='flex items-start gap-1.5 rounded-md border border-studio-danger/30 bg-studio-danger-soft p-2 text-xs text-studio-danger'
        >
          <AlertTriangle
            className='w-3.5 h-3.5 text-studio-danger shrink-0 mt-0.5'
            aria-hidden='true'
          />
          <div className='space-y-0.5'>
            {isGate3Conflict && <p className='font-semibold'>{t('reopenForm.gate3Conflict')}</p>}
            {errorMessage && <p>{errorMessage}</p>}
          </div>
        </div>
      )}

      <div className='flex flex-wrap items-center justify-end gap-1.5 pt-0.5'>
        <button
          type='button'
          data-testid={`${testIdPrefix}-cancel-btn`}
          disabled={busy}
          onClick={onCancel}
          className='shrink-0 whitespace-nowrap rounded border border-studio-line bg-studio-paper-pure px-2.5 py-1 text-xs font-medium text-studio-ink-muted cursor-pointer disabled:opacity-50'
        >
          {t('reopenForm.cancelBtn')}
        </button>
        <button
          type='button'
          data-testid={`${testIdPrefix}-confirm-btn`}
          disabled={busy || !reason.trim()}
          onClick={handleSubmit}
          className='inline-flex items-center gap-1 shrink-0 whitespace-nowrap rounded bg-studio-warning hover:opacity-90 text-studio-paper-pure px-2.5 py-1 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer'
        >
          {busy ? (
            <Spinner size='xs' tone='current' />
          ) : (
            <RotateCcw className='w-3 h-3' aria-hidden='true' />
          )}
          <span>{busy ? t('reopenForm.submittingBtn') : t('reopenForm.confirmBtn')}</span>
        </button>
      </div>
    </div>
  );
};
