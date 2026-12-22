import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { panelService } from '@/services/panel.service';
import { Spinner, Textarea } from '@/shared/ui';
import type { PanelDto } from '@/types/pipeline';
import { getPanelChangeItemsIssue, type PanelCommentDraft } from './panelChangeItems';

export interface PanelChangeItemsPickerProps {
  /** Khung của trang; bỏ trống thì tự tải theo pageId. */
  panels?: PanelDto[];
  pageId?: string | null;
  value: PanelCommentDraft[];
  onChange: (next: PanelCommentDraft[]) => void;
  disabled?: boolean;
  testIdPrefix?: string;
}

const panelNumberOf = (panel: PanelDto, idx: number) =>
  panel.panelNumber || panel.readingOrder || idx + 1;

/**
 * Bộ chọn khung khi trả sửa ô cấp trang: người duyệt phải tự chọn ít nhất một khung
 * và nhập nhận xét cho từng khung. Không tự chọn khung thay người dùng.
 */
export const PanelChangeItemsPicker: React.FC<PanelChangeItemsPickerProps> = ({
  panels,
  pageId,
  value,
  onChange,
  disabled = false,
  testIdPrefix = 'change-items',
}) => {
  const { t } = useTranslation('review');
  const [loadedPanels, setLoadedPanels] = useState<PanelDto[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const shouldLoad = panels === undefined && Boolean(pageId);

  useEffect(() => {
    if (!shouldLoad || !pageId) return;
    let cancelled = false;
    setLoadedPanels(null);
    setLoadFailed(false);
    panelService
      .getPanelsByPage(pageId)
      .then((list) => {
        if (!cancelled) setLoadedPanels(list ?? []);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadedPanels([]);
          setLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [shouldLoad, pageId]);

  const loading = panels === undefined && shouldLoad && loadedPanels === null;

  const orderedPanels = useMemo(
    () =>
      [...(panels ?? (shouldLoad ? (loadedPanels ?? []) : []))].sort(
        (a, b) => (a.panelNumber || a.readingOrder || 0) - (b.panelNumber || b.readingOrder || 0),
      ),
    [panels, shouldLoad, loadedPanels],
  );

  const numberById = useMemo(
    () => new Map(orderedPanels.map((p, idx) => [p.id, panelNumberOf(p, idx)])),
    [orderedPanels],
  );

  const togglePanel = (panelId: string) => {
    onChange(
      value.some((d) => d.panelId === panelId)
        ? value.filter((d) => d.panelId !== panelId)
        : [...value, { panelId, comment: '' }],
    );
  };

  const setComment = (panelId: string, comment: string) => {
    onChange(value.map((d) => (d.panelId === panelId ? { ...d, comment } : d)));
  };

  const issue = getPanelChangeItemsIssue(value);
  const noPanels = !loading && orderedPanels.length === 0;
  const hint = loading
    ? null
    : loadFailed
      ? t('changeItemsPicker.loadFailed')
      : noPanels
        ? t('changeItemsPicker.noPanels')
        : issue?.code === 'NO_FRAME'
          ? t('changeItemsPicker.needFrame')
          : issue?.code === 'MISSING_COMMENT'
            ? t('changeItemsPicker.needComment', { count: issue.count })
            : null;

  return (
    <div
      className='space-y-1.5 text-xs'
      role='group'
      aria-label={t('changeItemsPicker.label')}
      data-testid={`${testIdPrefix}-picker`}
    >
      <span className='block font-semibold text-studio-ink'>
        {t('changeItemsPicker.label')}{' '}
        <span aria-hidden='true' className='text-studio-danger'>
          *
        </span>
      </span>

      {loading ? (
        <span className='inline-flex items-center gap-1.5 text-studio-ink-muted'>
          <Spinner size='sm' tone='current' />
          {t('changeItemsPicker.loading')}
        </span>
      ) : (
        orderedPanels.length > 0 && (
          <div className='flex flex-wrap gap-1.5'>
            {orderedPanels.map((panel, idx) => {
              const checked = value.some((d) => d.panelId === panel.id);
              return (
                <label
                  key={panel.id}
                  data-testid={`${testIdPrefix}-panel-${panel.id}`}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold select-none transition-colors ${
                    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                  } ${
                    checked
                      ? 'border-studio-danger bg-studio-danger-soft text-studio-danger'
                      : 'border-studio-line bg-studio-paper-pure text-studio-ink-muted hover:border-studio-danger/30'
                  }`}
                >
                  <input
                    type='checkbox'
                    checked={checked}
                    disabled={disabled}
                    onChange={() => togglePanel(panel.id)}
                    className='accent-studio-danger'
                  />
                  <span>
                    {t('changeItemsPicker.panelOption', { number: panelNumberOf(panel, idx) })}
                  </span>
                </label>
              );
            })}
          </div>
        )
      )}

      {value.map((draft) => {
        const number = numberById.get(draft.panelId) ?? '?';
        return (
          <Textarea
            key={draft.panelId}
            rows={2}
            disabled={disabled}
            value={draft.comment}
            onChange={(e) => setComment(draft.panelId, e.target.value)}
            aria-label={t('changeItemsPicker.commentLabel', { number })}
            placeholder={t('changeItemsPicker.commentPlaceholder', { number })}
            data-testid={`${testIdPrefix}-comment-${draft.panelId}`}
            className='text-xs'
          />
        );
      })}

      {hint && (
        <p
          data-testid={`${testIdPrefix}-blocker`}
          className='flex items-start gap-1 text-studio-warning'
        >
          <AlertTriangle className='w-3.5 h-3.5 shrink-0 mt-px' aria-hidden='true' />
          <span>{hint}</span>
        </p>
      )}
    </div>
  );
};
