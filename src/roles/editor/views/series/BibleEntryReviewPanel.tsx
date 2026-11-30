import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { buildSeriesPath } from '@/app/routePaths';
import { toCategoryKey } from '@/roles/editor/views/production/ScriptBibleSubTab';
import { formatDate } from '@/shared/ui/dashboard/format';
import { parseBibleDetails } from '@/shared/features/series-bible/bibleSpec';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Button } from '@/shared/ui/Button';

export interface BibleEntryReviewPanelProps {
  /** Có khi xem trong một chương (đếm lời thoại, era của chương). */
  item?: ChapterCastItemDto | null;
  entry: BibleEntryDto | null;
  /** Bản của era đang chọn; mặc định là bản chờ duyệt hoặc bản hiệu lực của mục. */
  revision?: BibleEntryRevisionDto | null;
  chapterNumber?: number | null;
  /** Chương đang bị mục này chặn (từ hàng chờ thiết kế Bible). */
  blockingChapterNumbers?: number[] | null;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
  onDecided: (message: string) => Promise<void>;
  onError: (message: string) => void;
  /** Ẩn link mở Series Bible khi đang ở chính màn Series Bible. */
  showOpenBibleLink?: boolean;
}

export const BibleEntryReviewPanel: React.FC<BibleEntryReviewPanelProps> = ({
  item,
  entry,
  revision: revisionOverride,
  chapterNumber,
  blockingChapterNumbers,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
  onDecided,
  onError,
  showOpenBibleLink = true,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (item?.isStub || !entry) {
    return (
      <div className='rounded-xl border-l-4 border-rose-400 bg-rose-50 p-4 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'>
        <p className='font-semibold'>
          {t('production.scriptBible.stubTitle', 'Chưa có trong Series Bible')}
        </p>
        <p className='mt-1'>
          {t(
            'production.scriptBible.stubDesc',
            'Writer cần thêm mục này vào Bible; bạn xác nhận canon khi Writer nộp.',
          )}
        </p>
      </div>
    );
  }

  const revision: BibleEntryRevisionDto | null =
    revisionOverride !== undefined
      ? revisionOverride
      : (entry.pendingReviewRevision ?? entry.effectiveRevision ?? null);
  const reviewStatus = revision?.reviewStatus;
  const isPending = reviewStatus === 'ConceptSubmitted';
  const isOwnSubmission = Boolean(
    revision?.artistUserId && currentUserId && revision.artistUserId === currentUserId,
  );
  const imageUrl =
    revision?.conceptImageUrl || revision?.referenceImageUrl || entry.referenceImageUrl;
  const details = parseBibleDetails(entry.detailsJson);
  const mentions = item?.mentions ?? [];
  const firstMention = [...mentions].sort((a, b) => a.lineOrder - b.lineOrder)[0];

  const statusChip = (() => {
    if (reviewStatus === 'CanonLocked' || revision?.isLocked)
      return {
        label: t('production.scriptBible.status.canon', 'Canon đã khoá'),
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
      };
    if (isPending)
      return {
        label: t('production.scriptBible.status.pending', 'Chờ bạn xác nhận'),
        className:
          'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
      };
    if (reviewStatus === 'ReworkRequired')
      return {
        label: t('production.scriptBible.status.rework', 'Đã trả làm lại'),
        className:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
      };
    return {
      label: t('production.scriptBible.status.draft', 'Chưa có concept'),
      className:
        'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700',
    };
  })();

  const decide = async (action: 'confirm' | 'rework') => {
    if (!revision || busy) return;
    if (action === 'rework' && !reason.trim()) {
      setReasonError(t('production.scriptBible.reasonRequired', 'Cần nhập lý do'));
      return;
    }
    setBusy(true);
    setReasonError(null);
    try {
      if (action === 'confirm') {
        await bibleService.confirmRevision(seriesId, entry.id, revision.id, {
          conceptEventId: revision.currentConceptEventId || undefined,
        });
        await onDecided(t('production.scriptBible.confirmed', 'Đã xác nhận canon'));
      } else {
        await bibleService.requestReworkRevision(seriesId, entry.id, revision.id, {
          reason: reason.trim(),
        });
        setReason('');
        await onDecided(t('production.scriptBible.reworkSent', 'Đã yêu cầu làm lại'));
      }
    } catch (err) {
      onError(
        err instanceof Error && err.message
          ? err.message
          : t('production.scriptBible.decisionFailed', 'Không thực hiện được thao tác'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className='rounded-xl border border-stone-200/80 bg-white p-4 dark:border-stone-800 dark:bg-stone-900'>
      <header className='flex flex-wrap items-start justify-between gap-2'>
        <div className='min-w-0'>
          <h3 className='text-sm font-bold text-stone-900 dark:text-stone-100'>{entry.name}</h3>
          <p className='text-xs text-stone-500 dark:text-stone-400'>
            {[
              entry.subtitle,
              item
                ? t(
                    'production.scriptBible.mentions',
                    { count: mentions.length },
                    `${mentions.length} lời thoại`,
                  )
                : null,
              firstMention?.pageNumber
                ? t(
                    'production.scriptBible.firstSeen',
                    { page: firstMention.pageNumber, panel: firstMention.panelNumber ?? '' },
                    `xuất hiện Tr.${firstMention.pageNumber} K${firstMention.panelNumber ?? ''}`,
                  )
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className='flex items-center gap-2'>
          <span
            className={cn(
              'rounded-full border px-2 py-px text-xs font-medium',
              statusChip.className,
            )}
          >
            {statusChip.label}
          </span>
          {showOpenBibleLink &&
            (() => {
              const bibleParams = new URLSearchParams();
              const cat = toCategoryKey(entry.category);
              if (cat) bibleParams.set('cat', cat);
              if (entry.id) bibleParams.set('entry', entry.id);
              const rev = item?.boundRevision?.revisionId ?? revision?.id;
              if (rev) bibleParams.set('rev', rev);
              const search = bibleParams.toString();
              const toUrl = `${buildSeriesPath(workspaceId, seriesId, 'bible')}${search ? `?${search}` : ''}`;
              return (
                <Link
                  to={toUrl}
                  className='text-xs font-semibold text-orange-700 hover:underline dark:text-orange-400'
                >
                  {t('production.scriptBible.openBible', 'Mở Series Bible')}
                </Link>
              );
            })()}
        </div>
      </header>

      <div className='mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]'>
        <div className='aspect-[3/4] w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-50 dark:border-stone-700 dark:bg-stone-800/60'>
          {imageUrl ? (
            <AuthenticatedImage
              src={imageUrl}
              alt={entry.name}
              className='h-full w-full object-cover'
            />
          ) : (
            <div className='flex h-full items-center justify-center p-3 text-center text-xs text-stone-400 dark:text-stone-500'>
              {t('production.scriptBible.noConcept', 'Chưa có concept')}
            </div>
          )}
        </div>
        <dl className='space-y-2 text-xs'>
          {item && !item.isStub && !item.boundRevision && chapterNumber != null && (
            <div className='rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'>
              <p className='font-medium'>
                {t(
                  'production.scriptBible.noEraForChapter',
                  { n: chapterNumber },
                  `Không có era nào áp dụng cho Ch.${chapterNumber}`,
                )}
              </p>
            </div>
          )}
          {item?.boundRevision && chapterNumber != null && (
            <div>
              <dt className='text-stone-500 dark:text-stone-400'>
                {t(
                  'production.scriptBible.eraForChapter',
                  { n: chapterNumber },
                  `Era dùng cho Ch.${chapterNumber}`,
                )}
              </dt>
              <dd className='font-medium text-stone-800 dark:text-stone-200'>
                {item.boundRevision.variantLabel || `v${item.boundRevision.versionNumber}`}
              </dd>
            </div>
          )}
          {entry.description && (
            <div>
              <dt className='text-stone-500 dark:text-stone-400'>
                {t('production.scriptBible.description', 'Mô tả')}
              </dt>
              <dd className='whitespace-pre-line text-stone-800 dark:text-stone-200'>
                {entry.description}
              </dd>
            </div>
          )}
          {details.age && (
            <div>
              <dt className='text-stone-500 dark:text-stone-400'>
                {t('production.scriptBible.age', 'Tuổi')}
              </dt>
              <dd className='text-stone-800 dark:text-stone-200'>{details.age}</dd>
            </div>
          )}
          {details.artistNotes && (
            <div>
              <dt className='text-stone-500 dark:text-stone-400'>
                {t('production.scriptBible.artistNotes', 'Ghi chú tạo hình')}
              </dt>
              <dd className='whitespace-pre-line text-stone-800 dark:text-stone-200'>
                {details.artistNotes}
              </dd>
            </div>
          )}
          {revision && (
            <div>
              <dt className='text-stone-500 dark:text-stone-400'>
                {t('production.scriptBible.version', 'Phiên bản')}
              </dt>
              <dd className='text-stone-800 dark:text-stone-200'>{`v${revision.versionNumber}`}</dd>
            </div>
          )}
        </dl>
      </div>

      {reviewStatus === 'ReworkRequired' && revision?.reworkFeedback && (
        <div className='mt-3 border-l-4 border-rose-400 bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-300'>
          <p className='font-semibold'>
            {t('production.scriptBible.reworkReason', 'Lý do trả về')}
          </p>
          <p className='mt-1 whitespace-pre-line'>{revision.reworkFeedback}</p>
        </div>
      )}

      {isPending && isEditor && (
        <div className='mt-3 space-y-2 rounded-lg bg-stone-50 p-3 dark:bg-stone-800/60'>
          <p className='flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300'>
            <AlertTriangle className='h-3.5 w-3.5' aria-hidden='true' />
            {chapterNumber != null
              ? t(
                  'production.scriptBible.blocking',
                  { n: chapterNumber },
                  `Mục này đang chặn Ch.${chapterNumber} bắt đầu sản xuất.`,
                )
              : blockingChapterNumbers && blockingChapterNumbers.length > 0
                ? t(
                    'production.scriptBible.blockingList',
                    { list: blockingChapterNumbers.map((n) => `Ch.${n}`).join(', ') },
                    `Đang chặn: ${blockingChapterNumbers.map((n) => `Ch.${n}`).join(', ')} chưa thể bắt đầu sản xuất.`,
                  )
                : t('production.scriptBible.pendingNote', 'Bản concept đang chờ xác nhận.')}
          </p>
          {revision?.writerEndorsement?.endorsed && (
            <p className='text-xs text-stone-600 dark:text-stone-400'>
              {revision.writerEndorsement.endorsedByName && revision.writerEndorsement.endorsedAt
                ? t(
                    'production.scriptBible.writerEndorsedWithDetails',
                    {
                      name: revision.writerEndorsement.endorsedByName,
                      date: formatDate(revision.writerEndorsement.endorsedAt),
                    },
                    `Writer ${revision.writerEndorsement.endorsedByName} đã xác nhận tạo hình (${formatDate(revision.writerEndorsement.endorsedAt)})`,
                  )
                : revision.writerEndorsement.endorsedByName
                  ? t(
                      'production.scriptBible.writerEndorsedWithName',
                      { name: revision.writerEndorsement.endorsedByName },
                      `Writer ${revision.writerEndorsement.endorsedByName} đã xác nhận tạo hình`,
                    )
                  : t('production.scriptBible.writerEndorsed', 'Writer đã xác nhận tạo hình')}
            </p>
          )}
          {isOwnSubmission ? (
            <p className='text-xs text-stone-600 dark:text-stone-400'>
              {t(
                'production.scriptBible.ownSubmission',
                'Bạn đã nộp bản này — cần Editor khác xác nhận',
              )}
            </p>
          ) : (
            <>
              <label
                className='block text-xs text-stone-600 dark:text-stone-400'
                htmlFor={`rework-${entry.id}`}
              >
                {t('production.scriptBible.reasonLabel', 'Lý do (bắt buộc khi yêu cầu làm lại)')}
              </label>
              <textarea
                id={`rework-${entry.id}`}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError(null);
                }}
                rows={2}
                className='w-full rounded-lg border border-stone-200 bg-white p-2 text-xs dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100'
              />
              {reasonError && (
                <p className='text-xs text-rose-600 dark:text-rose-400' role='alert'>
                  {reasonError}
                </p>
              )}
              <div className='flex flex-wrap justify-end gap-2'>
                <Button
                  size='sm'
                  variant='danger'
                  disabled={busy}
                  onClick={() => void decide('rework')}
                >
                  {t('production.scriptBible.requestRework', 'Yêu cầu làm lại')}
                </Button>
                <Button
                  size='sm'
                  variant='success'
                  disabled={busy}
                  onClick={() => void decide('confirm')}
                >
                  {t('production.scriptBible.confirmCanon', 'Xác nhận canon')}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};
