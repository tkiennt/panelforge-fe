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

export interface ChapterCastEntityCardProps {
  entity: ChapterCastItemDto;
  canEdit: boolean;
  onChangeRevision?: (
    entryId: string,
    revisionId: string | null,
  ) => Promise<SetChapterCastRevisionResultDto | null>;
  onSelect?: () => void;
}

export const ChapterCastEntityCard: React.FC<ChapterCastEntityCardProps> = ({
  entity,
  canEdit,
  onChangeRevision,
  onSelect,
}) => {
  const { t } = useTranslation('production');
  const selectId = useId();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SetChapterCastRevisionResultDto | null>(null);

  const revisionText = (rev: { variantLabel?: string | null; versionNumber: number }) =>
    `${rev.variantLabel || t('production.cast.defaultVariant', 'Mặc định')} · v${rev.versionNumber}`;
  const optionText = (rev: ChapterCastAvailableRevisionDto) =>
    `${revisionText(rev)} (${
      rev.isCanonLocked
        ? t('production.cast.lockedStatus', 'Đã khóa')
        : t('production.cast.pendingStatus', 'Chờ khóa')
    })`;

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
    } finally {
      setBusy(false);
    }
  };

  const affected = result?.affectedChapterNumbers ?? [];
  const warnings = result?.warnings ?? [];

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
        <Badge size='sm' tone={bound?.isCanonLocked ? 'success' : 'warning'} className='shrink-0'>
          {bound?.isCanonLocked
            ? t('production.cast.lockedStatus', 'Đã khóa')
            : t('production.cast.pendingStatus', 'Chờ khóa')}
        </Badge>
      </div>

      <div className='flex flex-wrap items-center gap-1.5 text-xs'>
        <span className='text-studio-ink-muted'>
          {bound ? revisionText(bound) : t('production.cast.noBoundRevision', 'Chưa gắn bản tạo hình nào')}
        </span>
        <Badge size='sm' tone={entity.chosenByWriter ? 'info' : 'neutral'}>
          {sourceLabel}
        </Badge>
      </div>

      {entity.panelRevisions.length > 0 && (
        <ul className='text-xs text-studio-ink-subtle space-y-0.5'>
          {entity.panelRevisions.map((p) => (
            <li key={p.panelId}>
              {t('production.cast.pagePanelFormat', {
                page: p.pageNumber,
                panel: p.panelNumber,
                defaultValue: `Trang ${p.pageNumber} · Panel ${p.panelNumber}`,
              })}
              : {revisionText(p)}
            </li>
          ))}
        </ul>
      )}

      {canEdit && onChangeRevision && (
        <div className='space-y-1.5 pt-1.5 border-t border-studio-line-soft/60'>
          <label htmlFor={selectId} className='block text-xs font-semibold text-studio-ink-muted'>
            {t('production.cast.changeChapterRevision', 'Đổi bản tạo hình chương:')}
          </label>
          {entity.availableRevisions.length === 0 ? (
            <p className='text-xs text-studio-ink-faint'>
              {t('production.cast.noRevisionsForEntity', 'Mục này chưa có bản tạo hình nào.')}
            </p>
          ) : (
            <Select
              id={selectId}
              disabled={busy}
              value={entity.chosenByWriter && bound ? bound.revisionId : ''}
              onChange={(e) => {
                if (e.target.value) void change(e.target.value);
              }}
            >
              <option value=''>{t('production.cast.selectRevisionPlaceholder', '-- Chọn bản --')}</option>
              {entity.availableRevisions.map((rev) => (
                <option key={rev.revisionId} value={rev.revisionId}>
                  {optionText(rev)}
                </option>
              ))}
            </Select>
          )}
          {entity.chosenByWriter && (
            <Button
              size='sm'
              variant='ghost'
              disabled={busy}
              leadingIcon={<RotateCcw className='w-3.5 h-3.5' />}
              onClick={() => void change(null)}
            >
              {t('production.cast.resetToInherited', 'Về bản kế thừa')}
            </Button>
          )}
        </div>
      )}

      {result && (affected.length > 0 || warnings.length > 0) && (
        <Alert tone={warnings.length > 0 ? 'warning' : 'info'}>
          {affected.length > 0 && (
            <p>
              {t('production.cast.affectedChaptersInherit', {
                chapters: affected.join(', '),
                defaultValue: `Các chương phía sau sẽ kế thừa: Ch. ${affected.join(', ')}`,
              })}
            </p>
          )}
          {warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </Alert>
      )}
    </div>
  );
};
