import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, CornerUpLeft, ImageOff } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { errorMessage } from '@/shared/features/collaboration/collaborationRules';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { ReworkModal } from '@/shared/features/series-bible/ReworkModal';

interface BibleReviewViewProps {
  workspaceRole?: string | null;
  onShowToast?: (title: string, message: string) => void;
}

type ReviewStatus = 'Draft' | 'ConceptSubmitted' | 'ReworkRequired' | 'CanonLocked';

const statusOf = (rev?: BibleEntryRevisionDto | null): ReviewStatus | null => {
  if (!rev) return null;
  return rev.reviewStatus ?? null;
};

/** detailsJson là đặc tả do Writer nhập; chỉ hiện các cặp khoá–giá trị đơn giản. */
const parseDetails = (json?: string | null): [string, string][] => {
  if (!json) return [];
  try {
    const obj = JSON.parse(json);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [];
    return Object.entries(obj)
      .filter(
        ([, v]) => ['string', 'number', 'boolean'].includes(typeof v) && String(v).trim() !== '',
      )
      .map(([k, v]) => [k, String(v)]);
  } catch {
    return [];
  }
};

/**
 * Duyệt thiết kế Series Bible theo V2.6 Q20/Q22:
 * Artist nộp concept → Editor xác nhận và khoá Canon, hoặc reviewer yêu cầu vẽ lại.
 */
export const BibleReviewView: React.FC<BibleReviewViewProps> = ({ workspaceRole, onShowToast }) => {
  const { seriesId = '' } = useParams<{ seriesId: string }>();
  const { t, lang } = useTranslation('review');

  const [entries, setEntries] = useState<BibleEntryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reworking, setReworking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const role = (workspaceRole ?? '').toUpperCase();
  // Q20/Q22: chỉ Editor khoá Canon; Writer, Editor và Producer đều có thể yêu cầu vẽ lại.
  const isWriter = role === 'WRITER';
  const isProducer = role === 'PRODUCER';
  const canLockCanon = role === 'EDITOR';
  const canRequestRework = canLockCanon || isWriter || isProducer;

  const load = useCallback(async () => {
    if (!seriesId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const bible = await bibleService.getSeriesBible(seriesId);
      setEntries(bible.entries.filter((e) => e.isActive));
    } catch (err) {
      setLoadError(errorMessage(err, t('bibleReview.errors.load')));
    } finally {
      setLoading(false);
    }
  }, [seriesId, t]);

  useEffect(() => {
    load();
  }, [load]);

  const reviewRevisionOf = (e: BibleEntryDto): BibleEntryRevisionDto | null =>
    e.pendingReviewRevision ?? e.effectiveRevision ?? null;

  const groups = useMemo(() => {
    const by = (s: ReviewStatus) => entries.filter((e) => statusOf(reviewRevisionOf(e)) === s);
    return {
      pending: by('ConceptSubmitted'),
      rework: by('ReworkRequired'),
    };
  }, [entries]);

  useEffect(() => {
    const all = [...groups.pending, ...groups.rework];
    if (!selectedId || !all.some((e) => e.id === selectedId)) {
      setSelectedId(all[0]?.id ?? null);
    }
  }, [groups, selectedId]);

  const selected = entries.find((e) => e.id === selectedId) ?? null;
  const rev = selected ? reviewRevisionOf(selected) : null;

  // Mỗi lần Artist nộp lại là một revision mới, nên góp ý cũ nằm ở các revision trước trong lịch sử của mục.
  const [history, setHistory] = useState<BibleEntryRevisionDto[]>([]);
  useEffect(() => {
    if (!selectedId || !seriesId) return;
    let cancelled = false;
    bibleService
      .getEntryHistory(seriesId, selectedId)
      .then((h) => !cancelled && setHistory(h))
      .catch(() => !cancelled && setHistory([]));
    return () => {
      cancelled = true;
    };
  }, [seriesId, selectedId, rev?.id]);
  const status = statusOf(rev);
  const conceptVer = rev?.currentConceptVersionNumber ?? 1;
  const isEndorsedForCurrent = Boolean(
    rev?.writerEndorsement?.endorsed &&
    (rev.writerEndorsement.conceptVersion ?? conceptVer) === conceptVer,
  );
  const canDecide = canRequestRework && status === 'ConceptSubmitted';

  const decide = async (action: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await action();
      onShowToast?.(title, selected?.name ?? '');
      setReworking(false);
      await load();
    } catch (err: any) {
      if (err?.status === 409 || err?.response?.status === 409) {
        onShowToast?.(
          t('bibleReview.toast.conflictTitle', 'Bản vẽ đã đổi'),
          t(
            'bibleReview.toast.conflictDesc',
            'Bản vẽ Concept đã được cập nhật phiên bản mới. Đang tải lại...',
          ),
        );
        await load();
        return;
      }
      onShowToast?.(
        t('bibleReview.toast.failed'),
        errorMessage(err, t('scriptReview.errors.generic')),
      );
    } finally {
      setBusy(false);
    }
  };

  const lockCanon = () =>
    selected &&
    rev &&
    decide(
      () =>
        bibleService.confirmRevision(seriesId, selected.id, rev.id, {
          conceptEventId: rev.currentConceptEventId || undefined,
        }),
      t('bibleReview.toast.canonLocked'),
    );

  const toggleEndorse = () =>
    selected &&
    rev &&
    decide(
      () => bibleService.endorseRevision(seriesId, rev.id, !isEndorsedForCurrent),
      isEndorsedForCurrent
        ? t('bibleReview.toast.endorseRemoved', 'Đã bỏ xác nhận tạo hình')
        : t('bibleReview.toast.endorsed', 'Đã xác nhận tạo hình'),
    );

  const requestRework = (reason: string) =>
    selected &&
    rev &&
    decide(
      () => bibleService.requestReworkRevision(seriesId, selected.id, rev.id, { reason }),
      t('bibleReview.toast.reworkRequested'),
    );

  const renderGroup = (title: string, list: BibleEntryDto[], hint: string) =>
    list.length > 0 && (
      <section className='pb-2'>
        <p className='px-4 pb-1 pt-4 text-xs font-semibold uppercase tracking-wide text-stone-500'>
          {title} <span className='font-mono'>({list.length})</span>
        </p>
        <p className='px-4 pb-2 text-xs text-stone-500'>{hint}</p>
        <ul>
          {list.map((e) => {
            const itemRev = reviewRevisionOf(e);
            return (
              <li key={e.id}>
                <button
                  type='button'
                  onClick={() => {
                    setSelectedId(e.id);
                    setReworking(false);
                    setZoomed(false);
                  }}
                  aria-current={e.id === selectedId}
                  className={`flex w-full items-center gap-3 border-l-2 px-4 py-2 text-left transition-colors duration-150 cursor-pointer ${
                    e.id === selectedId
                      ? 'border-orange-500 bg-orange-50'
                      : 'border-transparent hover:bg-stone-50'
                  }`}
                >
                  <span className='min-w-0'>
                    <span className='flex items-center gap-1.5'>
                      <span className='block truncate text-sm font-medium text-stone-900'>
                        {e.name}
                      </span>
                      {isProducer && (itemRev?.reworkRound ?? 0) >= 3 && (
                        <span
                          data-testid='item-rework-round-badge'
                          className='rounded bg-amber-100 text-amber-800 px-1.5 py-0.2 text-[10px] font-semibold shrink-0'
                        >
                          V{itemRev?.reworkRound}
                        </span>
                      )}
                    </span>
                    <span className='block font-mono text-xs text-stone-500'>
                      {e.code}
                      {itemRev?.stageName ? ` · ${itemRev.stageName}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    );

  if (loading && entries.length === 0) {
    return (
      <div className='flex flex-1 gap-6 bg-[#FAF9F5] p-6' aria-busy='true'>
        <div className='hidden h-[70vh] w-64 animate-pulse rounded-xl bg-stone-200/70 md:block' />
        <div className='h-[70vh] flex-1 animate-pulse rounded-xl bg-stone-200/70' />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className='flex flex-1 items-center justify-center bg-[#FAF9F5] p-6'>
        <div className='max-w-md rounded-xl border border-stone-200/80 bg-white p-6 text-center shadow-xs'>
          <AlertTriangle className='mx-auto h-8 w-8 text-rose-600' aria-hidden='true' />
          <p className='mt-2 text-xs text-stone-600'>{loadError}</p>
          <button
            type='button'
            onClick={load}
            className='mt-4 rounded-lg bg-[#EA580C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#C2410C] shadow-xs cursor-pointer'
          >
            {t('scriptReview.common.retry')}
          </button>
        </div>
      </div>
    );
  }

  const total = groups.pending.length + groups.rework.length;
  const imageUrl = rev?.conceptImageUrl || rev?.referenceImageUrl || selected?.referenceImageUrl;
  const details = parseDetails(selected?.detailsJson);
  const pastFeedback = history
    .filter(
      (h) =>
        h.bibleEntryId === selected?.id &&
        h.id !== rev?.id &&
        !!h.reworkFeedback &&
        (rev ? h.versionNumber < rev.versionNumber : true),
    )
    .sort((a, b) => b.versionNumber - a.versionNumber);

  return (
    <div className='flex min-h-0 flex-1 flex-col bg-[#FAF9F5] font-sans text-stone-900'>
      <header className='shrink-0 border-b border-stone-200 bg-white px-4 py-3'>
        <h1 className='font-serif text-lg font-bold tracking-tight text-stone-900'>
          {t('bibleReview.title')}
        </h1>
        <p className='text-xs text-stone-500'>{t('bibleReview.subtitle')}</p>
      </header>

      {total === 0 ? (
        <div className='m-6 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 p-8 text-center'>
          <p className='font-serif text-base font-bold text-stone-900'>
            {t('bibleReview.emptyTitle')}
          </p>
          <p className='mt-1 max-w-md text-xs text-stone-500'>{t('bibleReview.emptyBody')}</p>
        </div>
      ) : (
        <div className='flex min-h-0 flex-1 flex-col md:flex-row'>
          <nav
            aria-label={t('bibleReview.listLabel')}
            className='max-h-56 shrink-0 overflow-y-auto border-b border-stone-200 bg-white md:max-h-none md:w-64 md:border-b-0 md:border-r'
          >
            {renderGroup(
              t('bibleReview.groups.pending'),
              groups.pending,
              t('bibleReview.groups.pendingHint'),
            )}
            {renderGroup(
              t('bibleReview.groups.rework'),
              groups.rework,
              t('bibleReview.groups.reworkHint'),
            )}
          </nav>

          <main className='flex min-h-0 min-w-0 flex-1 items-start justify-center overflow-auto p-6'>
            {imageUrl ? (
              // Ảnh Bible nằm sau API có xác thực (/api/series/.../bible/assets/{sha256}), không mở được bằng link thường.
              <button
                type='button'
                onClick={() => setZoomed((z) => !z)}
                title={zoomed ? t('bibleReview.fitImage') : t('bibleReview.openImage')}
                className={zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'}
              >
                <AuthenticatedImage
                  src={imageUrl}
                  alt={selected?.name ?? ''}
                  showLoader
                  className={`border border-stone-200 bg-white object-contain shadow-xs ${
                    zoomed ? 'max-w-none' : 'max-h-[calc(100vh-12rem)] w-auto'
                  }`}
                />
              </button>
            ) : (
              <div className='flex h-80 w-60 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 text-xs text-stone-500'>
                <ImageOff className='h-8 w-8' aria-hidden='true' />
                {t('bibleReview.noImage')}
              </div>
            )}
          </main>

          {selected && rev && (
            <aside className='flex max-h-[50vh] w-full shrink-0 flex-col border-t border-stone-200 bg-white md:max-h-none md:w-96 md:border-l md:border-t-0'>
              <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
                <div>
                  <div className='flex items-center justify-between gap-2'>
                    <p className='font-mono text-xs text-stone-500'>
                      {selected.code} ·{' '}
                      {t(
                        `bibleReview.category.${String(selected.category)}`,
                        String(selected.category),
                      )}
                    </p>
                    {isProducer && (rev.reworkRound ?? 0) >= 3 && (
                      <span
                        data-testid='rework-round-badge'
                        className='rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold shrink-0'
                      >
                        Vòng {rev.reworkRound}
                      </span>
                    )}
                  </div>
                  <h2 className='mt-0.5 text-base font-bold text-stone-900'>{selected.name}</h2>
                  <p className='mt-1 text-xs text-stone-600'>
                    {[rev.stageName, t('bibleReview.version', { version: rev.versionNumber })]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <section>
                  <h3 className='text-sm font-semibold text-stone-800'>{t('bibleReview.spec')}</h3>
                  <p className='mt-1 whitespace-pre-line text-sm leading-relaxed text-stone-700'>
                    {selected.description || t('bibleReview.noSpec')}
                  </p>
                  {rev.summary && (
                    <p className='mt-2 border-l-2 border-stone-200 pl-2 text-xs italic text-stone-600'>
                      {rev.summary}
                    </p>
                  )}
                  {details.length > 0 && (
                    <dl className='mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs'>
                      {details.map(([k, v]) => (
                        <React.Fragment key={k}>
                          <dt className='font-semibold text-stone-600'>{k}</dt>
                          <dd className='text-stone-800'>{v}</dd>
                        </React.Fragment>
                      ))}
                    </dl>
                  )}
                </section>

                {rev.reworkFeedback && (
                  <section className='rounded-lg border border-rose-200 bg-rose-50 p-3'>
                    <h3 className='text-xs font-semibold text-rose-800'>
                      {t('bibleReview.currentFeedback')}
                    </h3>
                    <p className='mt-1 text-sm text-rose-900'>{rev.reworkFeedback}</p>
                  </section>
                )}

                {pastFeedback.length > 0 && (
                  <section>
                    <h3 className='text-sm font-semibold text-stone-800'>
                      {t('bibleReview.history')}
                    </h3>
                    <ol className='mt-1 space-y-1.5'>
                      {pastFeedback.map((h) => (
                        <li
                          key={h.id}
                          className='border-l-2 border-rose-300 pl-2 text-xs text-stone-600'
                        >
                          <span className='font-semibold text-stone-700'>
                            {t('bibleReview.version', { version: h.versionNumber })}
                          </span>{' '}
                          ·{' '}
                          {new Date(h.createdAt).toLocaleDateString(lang, { dateStyle: 'medium' })}
                          <p className='mt-0.5 text-sm text-stone-800'>{h.reworkFeedback}</p>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </div>

              <div className='shrink-0 space-y-2 border-t border-stone-200 bg-[#FAF9F5] p-4'>
                {isProducer && (rev?.reworkRound ?? 0) >= 3 && (
                  <div
                    data-testid='rework-round-warning'
                    className='rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-center gap-2'
                  >
                    <AlertTriangle className='w-4 h-4 text-amber-600 shrink-0' aria-hidden='true' />
                    <span>Mục này đã qua {rev?.reworkRound} vòng trả sửa concept.</span>
                  </div>
                )}
                {status === 'ConceptSubmitted' && !canRequestRework && (
                  <p className='text-xs text-stone-600'>{t('bibleReview.notReviewer')}</p>
                )}
                {status === 'ReworkRequired' && (
                  <p className='text-xs text-stone-600'>{t('bibleReview.waitingArtist')}</p>
                )}
                {canDecide && (!reworking || isProducer) && (
                  <>
                    {canLockCanon &&
                      (isEndorsedForCurrent ? (
                        <div
                          data-testid='writer-endorsed-badge'
                          className='inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800'
                        >
                          <CheckCircle2 className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                          <span>
                            {t('bibleReview.writerEndorsedBadge', {
                              version: conceptVer,
                              defaultValue: `Writer đã xác nhận bản v${conceptVer}`,
                            })}
                          </span>
                        </div>
                      ) : (
                        <div
                          role='status'
                          data-testid='writer-not-endorsed-banner'
                          className='rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900'
                        >
                          {t('bibleReview.writerNotEndorsedBanner', {
                            version: conceptVer,
                            defaultValue: `Writer chưa xác nhận bản vẽ v${conceptVer} này. Bạn vẫn có thể Khóa Canon nếu đã thống nhất.`,
                          })}
                        </div>
                      ))}
                    <p className='text-xs text-stone-500'>{t('bibleReview.decisionHint')}</p>
                    <div className='flex flex-wrap gap-2'>
                      {isWriter && (
                        <button
                          type='button'
                          onClick={toggleEndorse}
                          disabled={busy}
                          aria-pressed={isEndorsedForCurrent}
                          data-testid='writer-endorse-btn'
                          className={`inline-flex min-w-40 flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50 shadow-xs cursor-pointer ${
                            isEndorsedForCurrent
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-amber-300 bg-white text-amber-900 hover:bg-amber-50'
                          }`}
                        >
                          <CheckCircle2 className='h-4 w-4' aria-hidden='true' />
                          {isEndorsedForCurrent
                            ? t('bibleReview.endorsedToggleBtn', {
                                version: conceptVer,
                                defaultValue: `Đã xác nhận tạo hình v${conceptVer}`,
                              })
                            : t('bibleReview.endorseBtn', 'Xác nhận tạo hình (Endorse)')}
                        </button>
                      )}
                      <button
                        type='button'
                        onClick={() => setReworking(true)}
                        disabled={busy}
                        className='inline-flex min-w-40 flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 shadow-xs cursor-pointer'
                      >
                        <CornerUpLeft className='h-4 w-4' aria-hidden='true' />
                        {t('bibleReview.requestRework')}
                      </button>
                      {canLockCanon && (
                        <button
                          type='button'
                          onClick={lockCanon}
                          disabled={busy}
                          className='inline-flex min-w-40 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 shadow-xs cursor-pointer'
                        >
                          <CheckCircle2 className='h-4 w-4' aria-hidden='true' />
                          {t('bibleReview.lockCanon')}
                        </button>
                      )}
                    </div>
                  </>
                )}
                {canDecide && reworking && !isProducer && (
                  <ReasonForm
                    label={t('bibleReview.reworkReason')}
                    confirmLabel={t('bibleReview.requestRework')}
                    busy={busy}
                    onCancel={() => setReworking(false)}
                    onConfirm={requestRework}
                  />
                )}
                {canDecide && reworking && isProducer && (
                  <ReworkModal
                    isOpen={reworking}
                    targetRev={rev}
                    entityName={selected.name}
                    isSubmitting={busy}
                    titleOverride={t(
                      'bibleReview.producerReworkModalTitle',
                      'Producer: Yêu cầu vẽ lại (lý do sản xuất)',
                    )}
                    reasonLabelOverride={t(
                      'bibleReview.producerReworkReasonLabel',
                      'Lý do sản xuất / điều chỉnh phạm vi',
                    )}
                    reasonPlaceholderOverride={t(
                      'bibleReview.producerReworkReasonPlaceholder',
                      'Ví dụ: chi tiết giáp quá phức tạp cho tiến độ tuần, cần đơn giản hóa hoa văn...',
                    )}
                    reasonHelpOverride={t(
                      'bibleReview.producerReworkReasonHelp',
                      'Artist sẽ nhận thông báo ưu tiên xử lý ở đầu hàng đợi thiết kế.',
                    )}
                    onClose={() => setReworking(false)}
                    onSubmit={requestRework}
                  />
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
