import React, { useMemo, useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { PanelDto } from '@/types/pipeline';

export interface ReopenStageTaskFormProps {
  /** Các Panel thuộc trang của ô cần mở lại (bỏ trống khi là ô cấp Chương hoặc chưa tải xong). */
  panels?: PanelDto[];
  busy?: boolean;
  errorMessage?: string | null;
  isGate3Conflict?: boolean;
  testIdPrefix?: string;
  onCancel: () => void;
  onConfirm: (reason: string, panelIds: string[]) => Promise<void> | void;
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
  onCancel,
  onConfirm,
}) => {
  const { t } = useTranslation('review');
  const [reason, setReason] = useState('');
  const [selectedPanelIds, setSelectedPanelIds] = useState<string[]>([]);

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

  const handleSubmit = () => {
    const trimmed = reason.trim();
    if (!trimmed || busy) return;
    void onConfirm(trimmed, selectedPanelIds);
  };

  return (
    <div
      data-testid={`${testIdPrefix}-form`}
      className='w-full min-w-0 box-border rounded-lg border border-amber-300 bg-amber-50/90 p-3 space-y-2.5 text-xs'
    >
      <div className='space-y-1'>
        <label
          htmlFor={`${testIdPrefix}-reason-input`}
          className='block font-semibold text-amber-950'
        >
          {t('reopenForm.reasonLabel')}{' '}
          <span aria-hidden='true' className='text-rose-600'>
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
          className='block w-full min-w-0 box-border resize-y rounded border border-amber-300 bg-studio-paper-pure px-2.5 py-1.5 text-xs leading-snug text-studio-ink focus:border-amber-500 focus:outline-none'
        />
      </div>

      {orderedPanels.length > 0 && (
        <div className='space-y-1.5' role='group' aria-label={t('reopenForm.panelsLabel')}>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-semibold text-amber-950'>{t('reopenForm.panelsLabel')}</span>
            {selectedPanelIds.length > 0 && (
              <button
                type='button'
                onClick={() => setSelectedPanelIds([])}
                className='text-xs font-medium text-amber-800 hover:underline cursor-pointer'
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
                      ? 'border-rose-500 bg-rose-50 text-rose-900'
                      : 'border-amber-200 bg-studio-paper-pure text-studio-ink-muted hover:border-amber-400'
                  }`}
                >
                  <input
                    type='checkbox'
                    checked={checked}
                    onChange={() => togglePanel(panel.id)}
                    className='accent-rose-600'
                  />
                  <span>{t('reopenForm.panelOption', { number: panelNum })}</span>
                </label>
              );
            })}
          </div>
          <p className='text-xs text-amber-900/80'>
            {selectedPanelNumbers.length > 0
              ? t('reopenForm.selectedPanelsHint', { panels: selectedPanelNumbers.join(', ') })
              : t('reopenForm.wholePageHint')}
          </p>
        </div>
      )}

      {(errorMessage || isGate3Conflict) && (
        <div
          role='alert'
          data-testid={`${testIdPrefix}-error`}
          className='flex items-start gap-1.5 rounded-md border border-rose-200 bg-rose-50 p-2 text-xs text-rose-900'
        >
          <AlertTriangle className='w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5' aria-hidden='true' />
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
          className='inline-flex items-center gap-1 shrink-0 whitespace-nowrap rounded bg-amber-700 hover:bg-amber-800 text-white px-2.5 py-1 text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer'
        >
          {busy ? (
            <Loader2 className='w-3 h-3 animate-spin' aria-hidden='true' />
          ) : (
            <RotateCcw className='w-3 h-3' aria-hidden='true' />
          )}
          <span>{busy ? t('reopenForm.submittingBtn') : t('reopenForm.confirmBtn')}</span>
        </button>
      </div>
    </div>
  );
};
