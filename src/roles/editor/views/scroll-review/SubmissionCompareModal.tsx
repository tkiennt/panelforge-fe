import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Eye, EyeOff, Loader2, MoveHorizontal, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';
import type { AssignmentDto, ChangeRequestDto, SubmissionDto } from '@/types';
import type { CanvasRegion } from '../artwork-review/artworkModel';
import { useSubmissionArtworks } from '../artwork-review/useSubmissionArtworks';
import {
  buildCompareRegions,
  normalizeComparePair,
  pickDefaultComparePair,
  resolveSubmissionArtworkId,
  sortSubmissionsByAttempt,
  type CompareSelection,
} from './submissionCompareUtils';

export type CompareViewMode = 'side-by-side' | 'slider';

export interface SubmissionCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  pageLabel: string;
  stageName: string;
  assignment: AssignmentDto;
  submissions: SubmissionDto[];
  changeRequests: ChangeRequestDto[];
}

const REGION_STYLE: Record<CanvasRegion['kind'], string> = {
  draft: 'border-dashed border-orange-500 bg-orange-500/10',
  Open: 'border-rose-500 bg-rose-500/15',
  Resolved: 'border-amber-500 bg-amber-500/15',
  Verified: 'border-emerald-500 bg-emerald-500/15',
  Rejected: 'border-stone-400 bg-stone-400/10',
};

const LABEL_STYLE: Record<CanvasRegion['kind'], string> = {
  draft: 'bg-orange-500',
  Open: 'bg-rose-600',
  Resolved: 'bg-amber-600',
  Verified: 'bg-emerald-600',
  Rejected: 'bg-stone-500',
};

const RegionOverlay: React.FC<{ regions: CanvasRegion[]; testId: string }> = ({
  regions,
  testId,
}) => (
  <div className='pointer-events-none absolute inset-0' data-testid={testId}>
    {regions.map((r) => (
      <div
        key={r.id}
        data-testid={`compare-region-${r.id}`}
        style={{
          left: `${r.box.x * 100}%`,
          top: `${r.box.y * 100}%`,
          width: `${r.box.w * 100}%`,
          height: `${r.box.h * 100}%`,
        }}
        className={`absolute border-2 ${REGION_STYLE[r.kind]}`}
      >
        <span
          className={`absolute -left-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-mono text-xs font-bold text-white ${LABEL_STYLE[r.kind]}`}
        >
          {r.label}
        </span>
      </div>
    ))}
  </div>
);

/**
 * TASK-386: So sánh lần nộp trước và lần nộp lại của một ô (trang × công đoạn).
 * - Hai chế độ: đặt cạnh nhau (side-by-side) và thanh trượt (slider) trên cùng khung.
 * - Chọn lần nộp bất kỳ (mặc định: lần ngay trước vs lần mới nhất).
 * - Vùng khoanh ChangeRequest.regionJson bật/tắt trên cả hai ảnh.
 * - Tái dùng useSubmissionArtworks (ghép panel + link ngắn hạn BR-16).
 */
export const SubmissionCompareModal: React.FC<SubmissionCompareModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  pageLabel,
  stageName,
  assignment,
  submissions,
  changeRequests,
}) => {
  const { t } = useTranslation('review');
  const sortedSubs = useMemo(() => sortSubmissionsByAttempt(submissions), [submissions]);

  const [selection, setSelection] = useState<CompareSelection>(() =>
    pickDefaultComparePair(submissions),
  );
  const [viewMode, setViewMode] = useState<CompareViewMode>('side-by-side');
  const [showRegions, setShowRegions] = useState(true);
  const [splitPercent, setSplitPercent] = useState(50);

  const sliderFrameRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  // Khi mở modal cho ô mới hoặc danh sách lần nộp đổi, giữ lựa chọn hợp lệ hoặc đặt về cặp mặc định
  useEffect(() => {
    if (!isOpen) return;
    setSelection((prev) => normalizeComparePair(sortedSubs, prev));
  }, [isOpen, sortedSubs]);

  useEffect(() => {
    if (isOpen) {
      setSelection(pickDefaultComparePair(sortedSubs));
      setSplitPercent(50);
    }
  }, [isOpen, assignment.id, sortedSubs]);

  const arts = useSubmissionArtworks(chapterId, isOpen ? assignment : null, sortedSubs);
  const { setPreviousId, setCurrentId } = arts;

  const beforeSub = useMemo(
    () => sortedSubs.find((s) => s.id === selection.beforeId),
    [sortedSubs, selection.beforeId],
  );
  const afterSub = useMemo(
    () => sortedSubs.find((s) => s.id === selection.afterId),
    [sortedSubs, selection.afterId],
  );

  const beforeArtId = useMemo(
    () => resolveSubmissionArtworkId(beforeSub, arts.artworks),
    [beforeSub, arts.artworks],
  );
  const afterArtId = useMemo(
    () => resolveSubmissionArtworkId(afterSub, arts.artworks),
    [afterSub, arts.artworks],
  );

  // Yêu cầu useSubmissionArtworks xin/làm mới link ngắn hạn (BR-16) đúng cặp lần nộp đang chọn
  useEffect(() => {
    if (!isOpen) return;
    setPreviousId(beforeArtId);
  }, [isOpen, beforeArtId, setPreviousId]);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentId(afterArtId);
  }, [isOpen, afterArtId, setCurrentId]);

  const beforeUrl = beforeArtId ? arts.urls[beforeArtId] : undefined;
  const afterUrl = afterArtId ? arts.urls[afterArtId] : undefined;

  const regions = useMemo(() => buildCompareRegions(changeRequests), [changeRequests]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = sliderFrameRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.round(Math.min(100, Math.max(0, pct))));
  };

  const formatOption = (s: SubmissionDto) =>
    t('scrollReview.compare.attemptOption', {
      attempt: s.attemptNumber,
      status: String(s.status),
    });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='full'
      closeLabel={t('scrollReview.compare.close')}
      title={t('scrollReview.compare.modalTitle', { page: pageLabel, stage: stageName })}
    >
      <div className='space-y-4 font-sans text-stone-900'>
        {/* Thanh chọn lần nộp + chế độ so sánh + bật/tắt vùng sửa */}
        <div className='flex flex-wrap items-end justify-between gap-3 rounded-xl border border-head-line bg-head-wash px-4 py-3'>
          <div className='flex flex-wrap items-end gap-3'>
            <label className='flex flex-col gap-1 text-xs font-semibold text-stone-700'>
              <span>{t('scrollReview.compare.beforeLabel')}</span>
              <select
                aria-label={t('scrollReview.compare.beforeLabel')}
                data-testid='compare-before-select'
                value={selection.beforeId ?? ''}
                onChange={(e) => setSelection((prev) => ({ ...prev, beforeId: e.target.value }))}
                className='rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-900 focus:border-orange-500 focus:outline-none'
              >
                {sortedSubs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatOption(s)}
                  </option>
                ))}
              </select>
            </label>

            <label className='flex flex-col gap-1 text-xs font-semibold text-stone-700'>
              <span>{t('scrollReview.compare.afterLabel')}</span>
              <select
                aria-label={t('scrollReview.compare.afterLabel')}
                data-testid='compare-after-select'
                value={selection.afterId ?? ''}
                onChange={(e) => setSelection((prev) => ({ ...prev, afterId: e.target.value }))}
                className='rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-900 focus:border-orange-500 focus:outline-none'
              >
                {sortedSubs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatOption(s)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <div
              role='tablist'
              aria-label={t('scrollReview.compare.modeLabel')}
              className='inline-flex items-center gap-1 rounded-full border border-stone-200 bg-white p-1'
            >
              <button
                type='button'
                role='tab'
                data-testid='compare-mode-side-by-side'
                aria-selected={viewMode === 'side-by-side'}
                onClick={() => setViewMode('side-by-side')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'side-by-side'
                    ? 'bg-[#EA580C] text-white'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Columns2 className='h-3.5 w-3.5' aria-hidden='true' />
                <span>{t('scrollReview.compare.modeSideBySide')}</span>
              </button>
              <button
                type='button'
                role='tab'
                data-testid='compare-mode-slider'
                aria-selected={viewMode === 'slider'}
                onClick={() => setViewMode('slider')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  viewMode === 'slider'
                    ? 'bg-[#EA580C] text-white'
                    : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <SlidersHorizontal className='h-3.5 w-3.5' aria-hidden='true' />
                <span>{t('scrollReview.compare.modeSlider')}</span>
              </button>
            </div>

            <button
              type='button'
              data-testid='compare-toggle-regions'
              aria-pressed={showRegions}
              onClick={() => setShowRegions((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showRegions
                  ? 'border-orange-300 bg-orange-50 text-orange-800'
                  : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {showRegions ? (
                <Eye className='h-3.5 w-3.5' aria-hidden='true' />
              ) : (
                <EyeOff className='h-3.5 w-3.5' aria-hidden='true' />
              )}
              <span>{t('scrollReview.compare.showRegions', { count: regions.length })}</span>
            </button>
          </div>
        </div>

        {/* Nhận xét lần trả trước (nếu có) để đối chiếu nhanh */}
        {beforeSub?.decisionComment && (
          <div className='rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-950'>
            <strong>
              {t('scrollReview.compare.previousComment', { attempt: beforeSub.attemptNumber })}
            </strong>{' '}
            {beforeSub.decisionComment}
          </div>
        )}

        {/* Khung hiển thị so sánh */}
        {viewMode === 'side-by-side' ? (
          <div
            data-testid='compare-side-by-side-view'
            className='grid grid-cols-1 gap-4 rounded-xl border border-stone-200 bg-stone-100/70 p-4 md:grid-cols-2'
          >
            {[
              {
                key: 'before',
                sub: beforeSub,
                url: beforeUrl,
                badge: beforeSub
                  ? t('scrollReview.compare.beforeBadge', { attempt: beforeSub.attemptNumber })
                  : t('scrollReview.compare.beforeLabel'),
                regionTestId: 'compare-before-regions',
                imgTestId: 'compare-before-img',
              },
              {
                key: 'after',
                sub: afterSub,
                url: afterUrl,
                badge: afterSub
                  ? t('scrollReview.compare.afterBadge', { attempt: afterSub.attemptNumber })
                  : t('scrollReview.compare.afterLabel'),
                regionTestId: 'compare-after-regions',
                imgTestId: 'compare-after-img',
              },
            ].map((side) => (
              <figure key={side.key} className='flex flex-col items-center gap-2'>
                <figcaption className='rounded-full border border-stone-200 bg-white px-3 py-0.5 text-xs font-semibold text-stone-700'>
                  {side.badge}
                </figcaption>
                <div className='relative inline-block overflow-hidden border border-stone-200 bg-white shadow-xs'>
                  {side.url ? (
                    <img
                      src={side.url}
                      alt={side.badge}
                      data-testid={side.imgTestId}
                      draggable={false}
                      className='max-h-[65vh] w-auto max-w-full object-contain'
                    />
                  ) : (
                    <div className='flex aspect-[2/3] h-[55vh] items-center justify-center px-4 text-xs text-stone-500'>
                      {arts.loading ? (
                        <span className='inline-flex items-center gap-1.5'>
                          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
                          {t('scrollReview.compare.loadingImage')}
                        </span>
                      ) : (
                        t('scrollReview.compare.noImage')
                      )}
                    </div>
                  )}
                  {side.url && showRegions && regions.length > 0 && (
                    <RegionOverlay regions={regions} testId={side.regionTestId} />
                  )}
                </div>
              </figure>
            ))}
          </div>
        ) : (
          <div
            data-testid='compare-slider-view'
            className='flex flex-col items-center gap-3 rounded-xl border border-stone-200 bg-stone-100/70 p-4'
          >
            <div
              ref={sliderFrameRef}
              onPointerDown={(e) => {
                draggingRef.current = true;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                updateSplitFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                updateSplitFromClientX(e.clientX);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
              className='relative inline-block cursor-ew-resize select-none overflow-hidden border border-stone-200 bg-white shadow-xs'
            >
              {/* Lớp nền: Lần mới (After) */}
              {afterUrl ? (
                <img
                  src={afterUrl}
                  alt={
                    afterSub
                      ? t('scrollReview.compare.afterBadge', { attempt: afterSub.attemptNumber })
                      : t('scrollReview.compare.afterLabel')
                  }
                  data-testid='compare-slider-after-img'
                  draggable={false}
                  className='block max-h-[65vh] w-auto max-w-full object-contain'
                />
              ) : (
                <div className='flex aspect-[2/3] h-[55vh] items-center justify-center px-4 text-xs text-stone-500'>
                  {arts.loading
                    ? t('scrollReview.compare.loadingImage')
                    : t('scrollReview.compare.noImage')}
                </div>
              )}
              {afterUrl && showRegions && regions.length > 0 && (
                <RegionOverlay regions={regions} testId='compare-after-regions' />
              )}

              {/* Lớp trên cắt theo thanh trượt: Lần trước (Before) */}
              {beforeUrl && (
                <div
                  data-testid='compare-slider-before-layer'
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  className='pointer-events-none absolute inset-0'
                >
                  <img
                    src={beforeUrl}
                    alt={
                      beforeSub
                        ? t('scrollReview.compare.beforeBadge', {
                            attempt: beforeSub.attemptNumber,
                          })
                        : t('scrollReview.compare.beforeLabel')
                    }
                    data-testid='compare-slider-before-img'
                    draggable={false}
                    className='h-full w-full object-contain'
                  />
                  {showRegions && regions.length > 0 && (
                    <RegionOverlay regions={regions} testId='compare-before-regions' />
                  )}
                </div>
              )}

              {/* Nhãn góc trái/phải */}
              {beforeSub && (
                <span className='pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-stone-900/80 px-2.5 py-0.5 text-xs font-semibold text-white'>
                  {t('scrollReview.compare.beforeBadge', { attempt: beforeSub.attemptNumber })}
                </span>
              )}
              {afterSub && (
                <span className='pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-stone-900/80 px-2.5 py-0.5 text-xs font-semibold text-white'>
                  {t('scrollReview.compare.afterBadge', { attempt: afterSub.attemptNumber })}
                </span>
              )}

              {/* Vạch chia & tay nắm kéo */}
              <div
                aria-hidden='true'
                style={{ left: `${splitPercent}%` }}
                className='pointer-events-none absolute inset-y-0 -ml-px w-0.5 bg-[#EA580C]'
              >
                <span className='absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#EA580C] text-white shadow-md'>
                  <MoveHorizontal className='h-4 w-4' />
                </span>
              </div>
            </div>

            {/* Thanh trượt truy cập bằng bàn phím */}
            <div className='flex w-full max-w-md items-center gap-3'>
              <span className='font-mono text-xs text-stone-600'>
                #{beforeSub?.attemptNumber ?? 1}
              </span>
              <input
                type='range'
                min={0}
                max={100}
                value={splitPercent}
                onChange={(e) => setSplitPercent(Number(e.target.value))}
                aria-label={t('scrollReview.compare.sliderAria')}
                data-testid='compare-slider-range'
                className='flex-1 accent-[#EA580C]'
              />
              <span className='font-mono text-xs text-stone-600'>
                #{afterSub?.attemptNumber ?? 2}
              </span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
