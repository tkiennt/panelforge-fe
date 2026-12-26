import React, { useState } from 'react';
import { CheckCircle2, ScanSearch } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { VisionFindingImages } from '@/shared/features/visual-consistency/VisionFindingImages';
import { Alert, Badge, Button, CountChip } from '@/shared/ui';
import type {
  ImageConsistencyDeviationDto,
  ImageConsistencyResultDto,
  PanelDto,
  VisualDeviationDto,
} from '@/types/pipeline';

const KNOWN_ASPECTS = new Set(['hair', 'face', 'outfit', 'accessory', 'shape', 'color', 'detail']);

export interface ArtistVisualConsistencyPanelProps {
  deviations: VisualDeviationDto[];
  /** Cảnh báo chấm trên ảnh đã bị thay: hiện mờ, xếp cuối, không tính vào số cảnh báo. */
  replacedFindingIds?: ReadonlySet<string>;
  panels: Pick<PanelDto, 'id' | 'panelNumber' | 'readingOrder'>[];
  selectedPanel?: { id: string; panelNumber: number } | null;
  /** TASK-429: lọc báo cáo lệch Vision theo khung đang chọn khi ở tab Vision của Inspector. */
  filterPanelId?: string | null;
  /** TASK-429: true khi nằm trong Inspector bên phải (không tự vẽ viền/cột w-80 riêng). */
  embedded?: boolean;
  selfCheckLoading?: boolean;
  selfCheckResult?: ImageConsistencyResultDto | null;
  selfCheckError?: string | null;
  onSelfCheckPanel?: (panelId: string) => void;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string }) => void;
}

const statusRank = (status: string): number => {
  if (status === 'Confirmed') return 0;
  if (status === 'Open') return 1;
  if (status === 'NeedsClarification') return 2;
  if (status === 'Stale') return 3;
  return 4;
};

const VisionDeviationItems: React.FC<{ items?: ImageConsistencyDeviationDto[] | null }> = ({
  items,
}) => {
  const { t } = useTranslation('artist');
  if (!items || items.length === 0) return null;
  const formatAspect = (aspect: string): string => {
    const key = aspect.trim().toLowerCase();
    return KNOWN_ASPECTS.has(key) ? t(`visualConsistency.aspects.${key}`) : aspect;
  };
  return (
    <ul className='mt-1.5 space-y-1'>
      {items.map((item, idx) => (
        <li
          key={`${item.aspect}-${idx}`}
          className='rounded-none bg-studio-paper-pure border border-studio-line-soft px-2 py-1 text-xs text-studio-ink-muted'
        >
          <span className='font-semibold text-studio-ink'>{formatAspect(item.aspect)}:</span>{' '}
          <span>{item.description}</span>
          {item.regionHint && (
            <span className='ml-1 text-studio-ink-subtle'>({item.regionHint})</span>
          )}
        </li>
      ))}
    </ul>
  );
};

export interface VisionFindingItemProps {
  finding: VisualDeviationDto;
  panelNumber: number | null;
  /** Chấm trên ảnh đã bị thay: hiện mờ, gập lại, ghi độ khớp thay cho trạng thái đang mở. */
  replaced?: boolean;
  onPreviewArtwork?: (preview: { imageUrl: string; title: string }) => void;
}

/** Một cảnh báo Vision; dùng chung cho danh sách hiện hành và cho từng phiên bản ảnh cũ. */
export const VisionFindingItem: React.FC<VisionFindingItemProps> = ({
  finding: d,
  panelNumber: panelNum,
  replaced = false,
  onPreviewArtwork,
}) => {
  const { t } = useTranslation('artist');
  const status = String(d.status);
  const isConfirmed = !replaced && status === 'Confirmed';
  const isStale = replaced || status === 'Stale';
  const [isOpen, setIsOpen] = useState(!isStale);
  const scoreText = t('visualConsistency.scoreLabel', {
    score: Math.round(d.similarityScore * 100),
    threshold: Math.round(d.threshold * 100),
  });

  return (
    <li
      data-testid={`artist-vision-deviation-${d.findingId}`}
      data-status={status}
      className='border-t border-studio-line-soft py-2'
    >
      <details
        open={isOpen}
        onToggle={(event) => setIsOpen(event.currentTarget.open)}
        className='space-y-2'
      >
        <summary className='focus-ring cursor-pointer list-none max-lg:min-h-10'>
          <div className='flex items-center justify-between gap-2'>
            <div className='min-w-0'>
              <p className='text-xs font-bold text-studio-ink truncate'>
                {d.characterName}
                {d.characterSheetVersion != null && (
                  <span className='ml-1 font-mono text-xs font-normal text-studio-ink-subtle'>
                    {t('visualConsistency.sheetVersion', {
                      version: d.characterSheetVersion,
                    })}
                  </span>
                )}
              </p>
              {(!isStale || replaced) && panelNum != null && (
                <p className='font-mono text-xs text-studio-ink-subtle'>
                  {t('visualConsistency.panelNumber', { number: panelNum })}
                </p>
              )}
            </div>
            <span className='inline-flex shrink-0 items-center gap-1.5 text-xs text-studio-ink-muted'>
              <span
                aria-hidden='true'
                className={
                  isConfirmed
                    ? 'size-2 bg-studio-danger'
                    : isStale
                      ? 'size-2 bg-studio-ink-subtle'
                      : 'size-2 bg-studio-accent'
                }
              />{' '}
              {replaced
                ? `${Math.round(d.similarityScore * 100)}%`
                : t(`visualConsistency.status.${status}`, status)}
            </span>
          </div>
        </summary>

        <p className='font-mono text-xs text-studio-ink-subtle'>{scoreText}</p>

        <VisionFindingImages
          finding={d}
          enabled={isOpen}
          sheetLabel={t('visualConsistency.lockedSheetLabel')}
          artworkLabel={t(
            replaced ? 'visualConsistency.oldArtworkLabel' : 'visualConsistency.panelArtworkLabel',
          )}
          onPreview={onPreviewArtwork}
        />

        {(d.summaryReason || d.message) && (
          <p className='text-xs leading-relaxed text-studio-ink-muted'>
            {d.summaryReason || d.message}
          </p>
        )}

        <VisionDeviationItems items={d.detailedDeviations} />

        {d.triageNote && (
          <div
            data-testid={`artist-vision-triage-note-${d.findingId}`}
            className='rounded-none border border-studio-accent-border bg-studio-accent-soft px-2.5 py-1.5 text-xs text-studio-ink-muted'
          >
            <span className='font-semibold text-studio-accent-text'>
              {t('visualConsistency.editorNoteLabel')}:{' '}
            </span>
            <span>{d.triageNote}</span>
          </div>
        )}
      </details>
    </li>
  );
};

/**
 * TASK-419 + TASK-420: Mục Vision trong cột khung đang chọn của màn vẽ cho Artist xem báo cáo lệch Vision của trang đang chọn
 * và tự kiểm thiết kế cho panel đang chọn (khi panel có ảnh riêng). Không có nút phân loại (triage là Editor/Producer).
 */
export const ArtistVisualConsistencyPanel: React.FC<ArtistVisualConsistencyPanelProps> = ({
  deviations,
  replacedFindingIds,
  panels,
  selectedPanel,
  filterPanelId = null,
  embedded = false,
  selfCheckLoading = false,
  selfCheckResult = null,
  selfCheckError = null,
  onSelfCheckPanel,
  onPreviewArtwork,
}) => {
  const { t } = useTranslation('artist');
  const panelById = new Map(panels.map((p) => [p.id, p]));

  const isReplaced = (d: VisualDeviationDto) => Boolean(replacedFindingIds?.has(d.findingId));

  const visibleDeviations = [...deviations]
    .filter((d) => {
      const st = String(d.status);
      if (st === 'Ignored' || st === 'Rejected' || st === 'Resolved') return false;
      if (filterPanelId && d.panelId && d.panelId !== filterPanelId) return false;
      return true;
    })
    .sort(
      (a, b) =>
        Number(isReplaced(a)) - Number(isReplaced(b)) ||
        statusRank(String(a.status)) - statusRank(String(b.status)),
    );
  const currentFindings = visibleDeviations.filter((d) => !isReplaced(d));
  const olderFindings = visibleDeviations.filter(isReplaced);
  const activeCount = currentFindings.filter((d) => String(d.status) !== 'Stale').length;

  const selfCheckEntries: ImageConsistencyResultDto[] = selfCheckResult
    ? selfCheckResult.characters && selfCheckResult.characters.length > 0
      ? selfCheckResult.characters
      : [selfCheckResult]
    : [];

  const panelNumberOf = (d: VisualDeviationDto) => {
    const panel = d.panelId ? panelById.get(d.panelId) : undefined;
    return panel?.panelNumber ?? panel?.readingOrder ?? d.panelNumber ?? null;
  };
  const Wrapper = embedded ? 'div' : 'section';

  return (
    <Wrapper
      data-testid='artist-visual-consistency-panel'
      aria-label={t('visualConsistency.panelTitle')}
      className={embedded ? 'flex h-full min-h-0 flex-col' : 'space-y-2'}
    >
      {visibleDeviations.length > 0 && (
        <header>
          <div className='flex items-center justify-between gap-2'>
            <h3 className='flex items-center gap-1.5 text-xs font-bold text-studio-ink'>
              <ScanSearch className='h-3.5 w-3.5 text-studio-ink-muted' aria-hidden='true' />
              <span>{t('visualConsistency.panelTitle')}</span>
            </h3>
            {activeCount > 0 && <CountChip>{activeCount}</CountChip>}
          </div>
        </header>
      )}

      <div className='space-y-3'>
        {/* TASK-420: Tự kiểm thiết kế trên panel đang chọn (chỉ khi panel có ảnh riêng) */}
        {selectedPanel && onSelfCheckPanel && (
          <section
            data-testid='artist-self-check-section'
            aria-label={`${t('visualConsistency.selfCheck.title')} · ${t('visualConsistency.panelNumber', { number: selectedPanel.panelNumber })}`}
            className='space-y-1.5'
          >
            <Button
              size='sm'
              variant='ai'
              className='w-full rounded-none'
              data-testid='artist-self-check-vision-btn'
              loading={selfCheckLoading}
              onClick={() => onSelfCheckPanel(selectedPanel.id)}
              leadingIcon={<ScanSearch aria-hidden='true' />}
            >
              {selfCheckLoading
                ? t('visualConsistency.selfCheck.running')
                : t('visualConsistency.selfCheck.button')}
            </Button>

            <p className='text-xs text-studio-ink-subtle'>
              {t('visualConsistency.selfCheck.quotaHint')}
            </p>

            {selfCheckError && (
              <Alert tone='danger' data-testid='artist-self-check-error'>
                {selfCheckError}
              </Alert>
            )}

            {selfCheckResult && (
              <div
                data-testid='artist-self-check-result'
                className='space-y-2 border-t border-studio-line-soft pt-2'
              >
                <p className='text-xs font-semibold text-studio-ink-muted'>
                  {t('visualConsistency.selfCheck.resultTitle', {
                    number: selectedPanel.panelNumber,
                  })}
                </p>

                {selfCheckResult.skipped ? (
                  <div className='rounded-none border border-studio-line-soft bg-studio-hover p-2 text-xs text-studio-ink-muted space-y-1'>
                    <Badge tone='neutral' size='sm'>
                      {t('visualConsistency.selfCheck.skippedBadge')}
                    </Badge>
                    {selfCheckResult.summaryReason && <p>{selfCheckResult.summaryReason}</p>}
                  </div>
                ) : (
                  <div className='space-y-2'>
                    {selfCheckEntries.map((entry, idx) => (
                      <div
                        key={entry.characterId ?? `${entry.panelId}-${idx}`}
                        data-testid={`artist-self-check-char-${entry.characterId ?? idx}`}
                        className={`rounded-none border p-2 text-xs space-y-1 ${
                          entry.skipped
                            ? 'border-studio-line-soft bg-studio-hover'
                            : entry.passed
                              ? 'border-studio-success/40 bg-studio-hover'
                              : 'border-studio-warning-line bg-studio-warning-soft'
                        }`}
                      >
                        <div className='flex items-center justify-between gap-1.5'>
                          <span className='font-semibold text-studio-ink truncate'>
                            {entry.characterName ||
                              t('visualConsistency.panelNumber', {
                                number: selectedPanel.panelNumber,
                              })}
                            {entry.characterSheetVersion != null && (
                              <span className='ml-1 font-mono text-xs font-normal text-studio-ink-subtle'>
                                {t('visualConsistency.sheetVersion', {
                                  version: entry.characterSheetVersion,
                                })}
                              </span>
                            )}
                          </span>
                          <Badge
                            tone={entry.skipped ? 'neutral' : entry.passed ? 'success' : 'warning'}
                            size='sm'
                            icon={
                              entry.passed && !entry.skipped ? (
                                <CheckCircle2 aria-hidden='true' />
                              ) : undefined
                            }
                          >
                            {entry.skipped
                              ? t('visualConsistency.selfCheck.skippedBadge')
                              : entry.passed
                                ? t('visualConsistency.selfCheck.passedBadge')
                                : t('visualConsistency.selfCheck.failedBadge')}
                          </Badge>
                        </div>
                        {!entry.skipped && (
                          <p className='font-mono text-xs text-studio-ink-subtle'>
                            {t('visualConsistency.scoreLabel', {
                              score: Math.round(entry.score * 100),
                              threshold: Math.round(entry.threshold * 100),
                            })}
                          </p>
                        )}
                        {entry.summaryReason && (
                          <p className='text-xs text-studio-ink-muted leading-snug'>
                            {entry.summaryReason}
                          </p>
                        )}
                        <VisionDeviationItems items={entry.deviations} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Danh sách lệch thiết kế của trang đang chọn */}
        {visibleDeviations.length > 0 && (
          <ul className='space-y-2.5' data-testid='artist-visual-deviations-list'>
            {currentFindings.map((d) => (
              <VisionFindingItem
                key={d.findingId}
                finding={d}
                panelNumber={panelNumberOf(d)}
                onPreviewArtwork={onPreviewArtwork}
              />
            ))}
            {olderFindings.length > 0 && (
              <li>
                <details className='border-t border-studio-line-soft'>
                  <summary className='focus-ring cursor-pointer py-3 text-xs font-medium text-studio-ink-muted'>
                    {t('visualConsistency.replacedImage')} ({olderFindings.length})
                  </summary>
                  <ul>
                    {olderFindings.map((d) => (
                      <VisionFindingItem
                        key={d.findingId}
                        finding={d}
                        panelNumber={panelNumberOf(d)}
                        replaced
                        onPreviewArtwork={onPreviewArtwork}
                      />
                    ))}
                  </ul>
                </details>
              </li>
            )}
          </ul>
        )}
      </div>
    </Wrapper>
  );
};
