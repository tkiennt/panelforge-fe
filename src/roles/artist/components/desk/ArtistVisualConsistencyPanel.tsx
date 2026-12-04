import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  Loader2,
  ScanSearch,
  Sparkles,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type {
  ImageConsistencyDeviationDto,
  ImageConsistencyResultDto,
  PanelDto,
  VisualDeviationDto,
} from '@/types/pipeline';

const KNOWN_ASPECTS = new Set(['hair', 'face', 'outfit', 'accessory', 'shape', 'color', 'detail']);

export interface ArtistVisualConsistencyPanelProps {
  deviations: VisualDeviationDto[];
  panels: Pick<PanelDto, 'id' | 'panelNumber' | 'readingOrder'>[];
  selectedPanel?: { id: string; panelNumber: number } | null;
  /** TASK-429: lọc báo cáo lệch Vision theo khung đang chọn khi ở tab Vision của Inspector. */
  filterPanelId?: string | null;
  /** TASK-429: true khi nằm trong Inspector bên phải (không tự vẽ viền/cột w-80 riêng). */
  embedded?: boolean;
  selfCheckLoading: boolean;
  selfCheckResult: ImageConsistencyResultDto | null;
  selfCheckError: string | null;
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

/**
 * TASK-419 + TASK-420: Panel bên phải màn vẽ cho Artist xem báo cáo lệch Vision của trang đang chọn
 * và tự kiểm thiết kế cho panel đang chọn (khi panel có ảnh riêng). Không có nút phân loại (triage là Editor/Producer).
 */
export const ArtistVisualConsistencyPanel: React.FC<ArtistVisualConsistencyPanelProps> = ({
  deviations,
  panels,
  selectedPanel,
  filterPanelId = null,
  embedded = false,
  selfCheckLoading,
  selfCheckResult,
  selfCheckError,
  onSelfCheckPanel,
  onPreviewArtwork,
}) => {
  const { t } = useTranslation('artist');
  const panelById = new Map(panels.map((p) => [p.id, p]));

  const visibleDeviations = [...deviations]
    .filter((d) => {
      const st = String(d.status);
      if (st === 'Ignored' || st === 'Rejected' || st === 'Resolved') return false;
      if (filterPanelId && d.panelId && d.panelId !== filterPanelId) return false;
      return true;
    })
    .sort((a, b) => statusRank(String(a.status)) - statusRank(String(b.status)));

  const formatAspect = (aspect: string): string => {
    const key = aspect.trim().toLowerCase();
    return KNOWN_ASPECTS.has(key) ? t(`visualConsistency.aspects.${key}`) : aspect;
  };

  const renderDeviationItems = (items?: ImageConsistencyDeviationDto[] | null) => {
    if (!items || items.length === 0) return null;
    return (
      <ul className='mt-1.5 space-y-1'>
        {items.map((item, idx) => (
          <li
            key={`${item.aspect}-${idx}`}
            className='rounded-md bg-white/80 border border-stone-200/80 px-2 py-1 text-[11px] text-stone-700'
          >
            <span className='font-semibold text-stone-900'>{formatAspect(item.aspect)}:</span>{' '}
            <span>{item.description}</span>
            {item.regionHint && <span className='ml-1 text-stone-500'>({item.regionHint})</span>}
          </li>
        ))}
      </ul>
    );
  };

  const selfCheckEntries: ImageConsistencyResultDto[] = selfCheckResult
    ? selfCheckResult.characters && selfCheckResult.characters.length > 0
      ? selfCheckResult.characters
      : [selfCheckResult]
    : [];

  const Wrapper = embedded ? 'div' : 'aside';

  return (
    <Wrapper
      data-testid='artist-visual-consistency-panel'
      aria-label={t('visualConsistency.panelTitle')}
      className={
        embedded
          ? 'flex h-full min-h-0 flex-col bg-[#FAF9F5]'
          : 'flex h-full w-80 shrink-0 flex-col border-l border-stone-200 bg-[#FAF9F5]'
      }
    >
      <header className='shrink-0 border-b border-stone-200 bg-white px-3.5 py-2.5'>
        <div className='flex items-center justify-between gap-2'>
          <h2 className='flex items-center gap-1.5 text-xs font-bold text-stone-900'>
            <ScanSearch className='h-4 w-4 text-amber-600' aria-hidden='true' />
            <span>{t('visualConsistency.panelTitle')}</span>
          </h2>
          {visibleDeviations.length > 0 && (
            <span className='rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800'>
              {visibleDeviations.length}
            </span>
          )}
        </div>
        <p className='mt-1 flex items-start gap-1 text-xs text-stone-500'>
          <Info className='mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400' aria-hidden='true' />
          <span>{t('visualConsistency.warningOnlyNote')}</span>
        </p>
      </header>

      <div className='min-h-0 flex-1 space-y-3 overflow-y-auto p-3 custom-scrollbar'>
        {/* TASK-420: Tự kiểm thiết kế trên panel đang chọn (chỉ khi panel có ảnh riêng) */}
        {selectedPanel && onSelfCheckPanel && (
          <section
            data-testid='artist-self-check-section'
            className='rounded-xl border border-violet-200 bg-white p-3 space-y-2 shadow-2xs'
          >
            <div className='flex items-center justify-between gap-2'>
              <span className='text-xs font-bold text-stone-900'>
                {t('visualConsistency.selfCheck.title')} ·{' '}
                {t('visualConsistency.panelNumber', { number: selectedPanel.panelNumber })}
              </span>
            </div>

            <button
              type='button'
              data-testid='artist-self-check-vision-btn'
              disabled={selfCheckLoading}
              onClick={() => onSelfCheckPanel(selectedPanel.id)}
              className='w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer'
            >
              {selfCheckLoading ? (
                <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
              )}
              <span>
                {selfCheckLoading
                  ? t('visualConsistency.selfCheck.running')
                  : t('visualConsistency.selfCheck.button')}
              </span>
            </button>

            <p className='text-[11px] leading-snug text-stone-500'>
              {t('visualConsistency.selfCheck.quotaHint')}
            </p>

            {selfCheckError && (
              <div
                role='alert'
                data-testid='artist-self-check-error'
                className='rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-800 flex items-start gap-1.5'
              >
                <AlertTriangle
                  className='h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600'
                  aria-hidden='true'
                />
                <span>{selfCheckError}</span>
              </div>
            )}

            {selfCheckResult && (
              <div
                data-testid='artist-self-check-result'
                className='space-y-2 border-t border-stone-200 pt-2'
              >
                <p className='text-[11px] font-semibold text-stone-700'>
                  {t('visualConsistency.selfCheck.resultTitle', {
                    number: selectedPanel.panelNumber,
                  })}
                </p>

                {selfCheckResult.skipped ? (
                  <div className='rounded-lg border border-stone-200 bg-stone-50 p-2 text-xs text-stone-700 space-y-1'>
                    <span className='inline-block rounded-full bg-stone-200 px-2 py-0.5 text-[11px] font-semibold text-stone-700'>
                      {t('visualConsistency.selfCheck.skippedBadge')}
                    </span>
                    {selfCheckResult.summaryReason && <p>{selfCheckResult.summaryReason}</p>}
                  </div>
                ) : (
                  <div className='space-y-2'>
                    {selfCheckEntries.map((entry, idx) => (
                      <div
                        key={entry.characterId ?? `${entry.panelId}-${idx}`}
                        data-testid={`artist-self-check-char-${entry.characterId ?? idx}`}
                        className={`rounded-lg border p-2 text-xs space-y-1 ${
                          entry.skipped
                            ? 'border-stone-200 bg-stone-50'
                            : entry.passed
                              ? 'border-emerald-200 bg-emerald-50/60'
                              : 'border-amber-300 bg-amber-50/70'
                        }`}
                      >
                        <div className='flex items-center justify-between gap-1.5'>
                          <span className='font-semibold text-stone-900 truncate'>
                            {entry.characterName ||
                              t('visualConsistency.panelNumber', {
                                number: selectedPanel.panelNumber,
                              })}
                            {entry.characterSheetVersion != null && (
                              <span className='ml-1 font-mono text-[11px] font-normal text-stone-500'>
                                {t('visualConsistency.sheetVersion', {
                                  version: entry.characterSheetVersion,
                                })}
                              </span>
                            )}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                              entry.skipped
                                ? 'bg-stone-200 text-stone-700'
                                : entry.passed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-200/80 text-amber-900'
                            }`}
                          >
                            {entry.passed && !entry.skipped && (
                              <CheckCircle2 className='h-3 w-3' aria-hidden='true' />
                            )}
                            {entry.skipped
                              ? t('visualConsistency.selfCheck.skippedBadge')
                              : entry.passed
                                ? t('visualConsistency.selfCheck.passedBadge')
                                : t('visualConsistency.selfCheck.failedBadge')}
                          </span>
                        </div>
                        {!entry.skipped && (
                          <p className='font-mono text-[11px] text-stone-600'>
                            {t('visualConsistency.scoreLabel', {
                              score: Math.round(entry.score * 100),
                              threshold: Math.round(entry.threshold * 100),
                            })}
                          </p>
                        )}
                        {entry.summaryReason && (
                          <p className='text-xs text-stone-700 leading-snug'>
                            {entry.summaryReason}
                          </p>
                        )}
                        {renderDeviationItems(entry.deviations)}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Danh sách lệch thiết kế của trang đang chọn */}
        {visibleDeviations.length === 0 ? (
          <p className='rounded-xl border border-dashed border-stone-200 bg-white px-3 py-5 text-center text-xs text-stone-500'>
            {t('visualConsistency.emptyPage')}
          </p>
        ) : (
          <ul className='space-y-2.5' data-testid='artist-visual-deviations-list'>
            {visibleDeviations.map((d) => {
              const status = String(d.status);
              const isConfirmed = status === 'Confirmed';
              const isStale = status === 'Stale';
              const matchedPanel = d.panelId ? panelById.get(d.panelId) : undefined;
              const panelNum =
                matchedPanel?.panelNumber ?? matchedPanel?.readingOrder ?? d.panelNumber ?? null;

              return (
                <li
                  key={d.findingId}
                  data-testid={`artist-vision-deviation-${d.findingId}`}
                  data-status={status}
                  className={`rounded-xl border p-3 space-y-2 transition-colors ${
                    isConfirmed
                      ? 'border-rose-300 border-l-4 border-l-rose-600 bg-rose-50/70 ring-1 ring-rose-200'
                      : isStale
                        ? 'border-stone-200 bg-stone-50 opacity-60'
                        : 'border-amber-200 border-l-4 border-l-amber-500 bg-white'
                  }`}
                >
                  <div className='flex items-start justify-between gap-2'>
                    <div className='min-w-0'>
                      <p className='text-xs font-bold text-stone-900 truncate'>
                        {d.characterName}
                        {d.characterSheetVersion != null && (
                          <span className='ml-1 font-mono text-[11px] font-normal text-stone-500'>
                            {t('visualConsistency.sheetVersion', {
                              version: d.characterSheetVersion,
                            })}
                          </span>
                        )}
                      </p>
                      {panelNum != null && (
                        <p className='font-mono text-[11px] text-stone-600'>
                          {t('visualConsistency.panelNumber', { number: panelNum })}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        isConfirmed
                          ? 'bg-rose-600 text-white border-rose-600'
                          : isStale
                            ? 'bg-stone-200 text-stone-600 border-stone-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                      }`}
                    >
                      {t(`visualConsistency.status.${status}`, status)}
                    </span>
                  </div>

                  <p className='font-mono text-[11px] text-stone-600'>
                    {t('visualConsistency.scoreLabel', {
                      score: Math.round(d.similarityScore * 100),
                      threshold: Math.round(d.threshold * 100),
                    })}
                  </p>

                  {/* Ảnh thiết kế đã khoá cạnh ảnh panel để Artist so sánh */}
                  {(d.characterSheetImageUrl || d.artworkUrl) && (
                    <div className='grid grid-cols-2 gap-2'>
                      {[
                        {
                          url: d.characterSheetImageUrl,
                          label: t('visualConsistency.lockedSheetLabel'),
                        },
                        {
                          url: d.artworkUrl,
                          label: t('visualConsistency.panelArtworkLabel'),
                        },
                      ].map((img) => (
                        <figure key={img.label} className='text-center space-y-1'>
                          {img.url ? (
                            <button
                              type='button'
                              onClick={() =>
                                onPreviewArtwork?.({
                                  imageUrl: img.url!,
                                  title: `${d.characterName || ''} — ${img.label}`,
                                })
                              }
                              className='group relative block w-full overflow-hidden rounded-md border border-stone-200 bg-white cursor-pointer'
                            >
                              <img
                                src={img.url}
                                alt={img.label}
                                className='h-24 w-full object-contain'
                              />
                              {onPreviewArtwork && (
                                <span className='absolute bottom-1 right-1 rounded bg-stone-900/70 p-0.5 text-white opacity-0 group-hover:opacity-100 transition-opacity'>
                                  <Eye className='h-3 w-3' aria-hidden='true' />
                                </span>
                              )}
                            </button>
                          ) : (
                            <div className='h-24 rounded-md border border-dashed border-stone-300 bg-stone-100/50' />
                          )}
                          <figcaption className='text-[11px] text-stone-500'>
                            {img.label}
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  )}

                  {(d.summaryReason || d.message) && (
                    <p className='text-xs leading-relaxed text-stone-800'>
                      {d.summaryReason || d.message}
                    </p>
                  )}

                  {renderDeviationItems(d.detailedDeviations)}

                  {d.triageNote && (
                    <div
                      data-testid={`artist-vision-triage-note-${d.findingId}`}
                      className='rounded-lg border border-orange-200 bg-orange-50/80 px-2.5 py-1.5 text-xs text-stone-800'
                    >
                      <span className='font-semibold text-orange-900'>
                        {t('visualConsistency.editorNoteLabel')}:{' '}
                      </span>
                      <span>{d.triageNote}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Wrapper>
  );
};
