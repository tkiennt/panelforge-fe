// BIB-16 / Q18, Q23: bản tạo hình của một thực thể trong chương — nguồn bản, ô chọn bản, về bản kế thừa.
import React, { useId, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Badge, Button, Select } from '@/shared/ui';
import type {
  ChapterCastAvailableRevisionDto,
  ChapterCastItemDto,
  SetChapterCastRevisionResultDto,
} from '@/services/chapterCast.service';
import { EraStatusBadge } from './EraStatusBadge';
import { useEraStatusLabel } from './eraStatus';
import { NewEraForm, type NewEraFormValues } from './NewEraForm';

const NEW_ERA_VALUE = '__new-era__';

/**
 * Bản chưa khoá đã có bản mới hơn cùng thời kỳ (vd "Mặc định v1 Draft" dưới v2 đã khoá) là bản cũ,
 * không đưa vào ô chọn. Bản khoá Canon và bản đang gắn luôn giữ lại.
 */
export function visibleRevisionOptions(
  revisions: ChapterCastAvailableRevisionDto[],
  boundRevisionId?: string | null,
): ChapterCastAvailableRevisionDto[] {
  const newestByVariant = new Map<string, number>();
  for (const rev of revisions) {
    const key = (rev.variantLabel ?? '').trim().toLowerCase();
    newestByVariant.set(key, Math.max(newestByVariant.get(key) ?? 0, rev.versionNumber));
  }
  return revisions.filter((rev) => {
    if (rev.isCanonLocked || rev.revisionId === boundRevisionId) return true;
    const key = (rev.variantLabel ?? '').trim().toLowerCase();
    return rev.versionNumber >= (newestByVariant.get(key) ?? 0);
  });
}

export interface ChapterCastEntityCardProps {
  entity: ChapterCastItemDto;
  canEdit: boolean;
  onChangeRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  /** Q23 điểm 6: xem trước ảnh hưởng (không lưu). Có thì phải xác nhận trước khi gọi onChangeRevision. */
  onPreviewRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onCreateEra?: (entryId: string, values: NewEraFormValues) => Promise<void>;
  /** Thời kỳ riêng cho Panel đang chọn trong Drawer (kéo theo con trỏ kịch bản). */
  activePanelLabel?: string | null;
  activePanelRevisionId?: string | null;
  onChangePanelRevision?: (entryId: string, revisionId: string | null) => void;
  onCreatePanelEra?: (entryId: string, values: NewEraFormValues) => Promise<void>;
  onSelect?: () => void;
}

interface PendingChange {
  revisionId: string | null;
  preview: SetChapterCastRevisionResultDto;
}

export const ChapterCastEntityCard: React.FC<ChapterCastEntityCardProps> = ({
  entity,
  canEdit,
  onChangeRevision,
  onPreviewRevision,
  onCreateEra,
  activePanelLabel,
  activePanelRevisionId,
  onChangePanelRevision,
  onCreatePanelEra,
  onSelect,
}) => {
  const { t } = useTranslation('production');
  const statusLabel = useEraStatusLabel();
  const selectId = useId();
  const panelSelectId = useId();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SetChapterCastRevisionResultDto | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [showNewEraForm, setShowNewEraForm] = useState(false);
  const [showPanelNewEraForm, setShowPanelNewEraForm] = useState(false);

  const revisionText = (rev: { variantLabel?: string | null; versionNumber: number }) =>
    `${rev.variantLabel || t('production.cast.defaultVariant', 'Mặc định')} · v${rev.versionNumber}`;
  const optionText = (rev: ChapterCastAvailableRevisionDto) =>
    `${revisionText(rev)} (${statusLabel(rev.status)})`;

  const bound = entity.boundRevision;
  const sourceLabel = entity.chosenByWriter
    ? t('production.cast.chosenByWriter', 'Writer chọn')
    : entity.inheritedFromChapterNumber != null
      ? t('production.cast.inheritedFromChapter', {
          number: entity.inheritedFromChapterNumber,
          defaultValue: `Kế thừa từ chương ${entity.inheritedFromChapterNumber}`,
        })
      : t('production.cast.autoInheritDefault', 'Kế thừa tự động (bản mặc định)');

  const change = async (revisionId: string | null) => {
    if (!onChangeRevision) return;
    setBusy(true);
    try {
      setResult(await onChangeRevision(entity.bibleEntryId, revisionId));
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const request = async (revisionId: string | null) => {
    if (!onPreviewRevision) {
      await change(revisionId);
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const preview = await onPreviewRevision(entity.bibleEntryId, revisionId);
      setPending(preview ? { revisionId, preview } : null);
    } finally {
      setBusy(false);
    }
  };

  const shown = pending?.preview ?? result;
  const affected = shown?.affectedChapterNumbers ?? [];
  const warnings = shown?.warnings ?? [];
  const affectedText =
    affected.length > 0
      ? t('production.cast.affectedChaptersInherit', {
          chapters: affected.join(', '),
          defaultValue: `Các chương phía sau sẽ kế thừa: Ch. ${affected.join(', ')}`,
        })
      : null;
  const revisionOptions = visibleRevisionOptions(entity.availableRevisions, bound?.revisionId);
  // Chương đang kế thừa vẫn có bản gắn thật: ô chọn hiện đúng bản đó, không để "-- Chọn bản --".
  const selectValue = pending
    ? (pending.revisionId ?? '')
    : bound && revisionOptions.some((rev) => rev.revisionId === bound.revisionId)
      ? bound.revisionId
      : '';

  return (
    <div
      data-testid={`chapter-cast-entity-${entity.bibleEntryId}`}
      className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-xl p-2.5 shadow-2xs space-y-2'
    >
      <div className='flex items-start justify-between gap-2'>
        <button
          type='button'
          onClick={onSelect}
          className='min-w-0 text-left font-headline-sm text-xs font-bold text-studio-ink hover:text-studio-accent-hover truncate cursor-pointer'
        >
          {entity.name}
        </button>
        {bound && <EraStatusBadge status={bound.status} className='shrink-0' />}
      </div>

      <div className='flex flex-wrap items-center gap-1.5 text-xs'>
        <span className='text-studio-ink-muted'>
          {bound
            ? revisionText(bound)
            : t('production.cast.noBoundRevision', 'Chưa gắn bản tạo hình nào')}
        </span>
        <Badge size='sm' tone={entity.chosenByWriter ? 'info' : 'neutral'}>
          {sourceLabel}
        </Badge>
      </div>

      {entity.panelRevisions.length > 0 && (
        <ul className='text-xs text-studio-ink-subtle space-y-0.5'>
          {entity.panelRevisions.map((p) => (
            <li key={p.panelId} className='flex flex-wrap items-center gap-1'>
              <span>
                {t(
                  'production.cast.pagePanelFormat',
                  { page: p.pageNumber, panel: p.panelNumber },
                  `Trang ${p.pageNumber} · Panel ${p.panelNumber}`,
                )}
                : {revisionText(p)}
              </span>
              <EraStatusBadge status={p.status} />
            </li>
          ))}
        </ul>
      )}

      {canEdit && onChangeRevision && (
        <div className='space-y-1.5 pt-1.5 border-t border-studio-line-soft/60'>
          <label htmlFor={selectId} className='block text-xs font-semibold text-studio-ink-muted'>
            {t('production.cast.changeChapterRevision', 'Đổi bản tạo hình chương:')}
          </label>
          {revisionOptions.length === 0 && !onCreateEra ? (
            <p className='text-xs text-studio-ink-subtle'>
              {t('production.cast.noRevisionsForEntity', 'Mục này chưa có bản tạo hình nào.')}
            </p>
          ) : (
            <Select
              id={selectId}
              disabled={busy || pending != null}
              value={selectValue}
              onChange={(e) => {
                if (e.target.value === NEW_ERA_VALUE) {
                  setShowNewEraForm(true);
                } else if (e.target.value && e.target.value !== selectValue) {
                  void request(e.target.value);
                }
              }}
            >
              <option value=''>
                {t('production.cast.selectRevisionPlaceholder', '-- Chọn bản --')}
              </option>
              {revisionOptions.map((rev) => (
                <option key={rev.revisionId} value={rev.revisionId}>
                  {optionText(rev)}
                </option>
              ))}
              {onCreateEra && (
                <option value={NEW_ERA_VALUE}>
                  {t('production.cast.newEraOption', '+ Thời kỳ mới…')}
                </option>
              )}
            </Select>
          )}
          {showNewEraForm && onCreateEra && (
            <NewEraForm
              onCancel={() => setShowNewEraForm(false)}
              onSubmit={async (values) => {
                await onCreateEra(entity.bibleEntryId, values);
                setShowNewEraForm(false);
              }}
            />
          )}
          {entity.chosenByWriter && !pending && (
            <Button
              size='sm'
              variant='ghost'
              disabled={busy}
              leadingIcon={<RotateCcw className='w-3.5 h-3.5' />}
              onClick={() => void request(null)}
            >
              {t('production.cast.resetToInherited', 'Về bản kế thừa')}
            </Button>
          )}
        </div>
      )}

      {canEdit && activePanelLabel && onChangePanelRevision && (
        <div className='space-y-1.5 pt-1.5 border-t border-studio-line-soft/60'>
          <label
            htmlFor={panelSelectId}
            className='block text-xs font-semibold text-studio-accent-text'
          >
            {t(
              'production.cast.panelRevisionFor',
              { panel: activePanelLabel },
              `Riêng cho ${activePanelLabel}:`,
            )}
          </label>
          <Select
            id={panelSelectId}
            disabled={busy}
            value={
              activePanelRevisionId &&
              revisionOptions.some((rev) => rev.revisionId === activePanelRevisionId)
                ? activePanelRevisionId
                : ''
            }
            onChange={(e) => {
              if (e.target.value === NEW_ERA_VALUE) {
                setShowPanelNewEraForm(true);
              } else {
                setShowPanelNewEraForm(false);
                onChangePanelRevision(entity.bibleEntryId, e.target.value || null);
              }
            }}
          >
            <option value=''>
              {bound
                ? t(
                    'production.cast.followChapterDefault',
                    { revision: revisionText(bound) },
                    `Theo bản chương (${revisionText(bound)})`,
                  )
                : t('production.cast.followChapterNone', 'Theo bản chương')}
            </option>
            {revisionOptions.map((rev) => (
              <option key={rev.revisionId} value={rev.revisionId}>
                {optionText(rev)}
              </option>
            ))}
            {onCreatePanelEra && (
              <option value={NEW_ERA_VALUE}>
                {t('production.cast.newEraOption', '+ Thời kỳ mới…')}
              </option>
            )}
          </Select>
          {showPanelNewEraForm && onCreatePanelEra && (
            <NewEraForm
              onCancel={() => setShowPanelNewEraForm(false)}
              onSubmit={async (values) => {
                await onCreatePanelEra(entity.bibleEntryId, values);
                setShowPanelNewEraForm(false);
              }}
            />
          )}
        </div>
      )}

      {pending && (
        <Alert
          data-testid='chapter-cast-revision-preview'
          tone={warnings.length > 0 ? 'warning' : 'info'}
          title={t('production.cast.previewTitle', 'Xem trước thay đổi bản')}
        >
          <p>
            {affectedText ??
              t('production.cast.previewNoImpact', 'Không chương nào khác bị ảnh hưởng.')}
          </p>
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          {warnings.length > 0 && (
            <p className='text-studio-ink-muted'>
              {t('production.cast.previewWarningsHint', 'Cảnh báo không chặn việc đổi bản.')}
            </p>
          )}
          <div className='flex flex-wrap gap-1.5 pt-1.5'>
            <Button
              size='sm'
              variant='primary'
              disabled={busy}
              onClick={() => void change(pending.revisionId)}
            >
              {t('production.cast.confirmRevisionChange', 'Xác nhận đổi bản')}
            </Button>
            <Button size='sm' variant='ghost' disabled={busy} onClick={() => setPending(null)}>
              {t('production.cast.cancel', 'Huỷ')}
            </Button>
          </div>
        </Alert>
      )}

      {!pending && result && (affectedText || warnings.length > 0) && (
        <Alert tone={warnings.length > 0 ? 'warning' : 'info'}>
          {affectedText && <p>{affectedText}</p>}
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </Alert>
      )}
    </div>
  );
};
