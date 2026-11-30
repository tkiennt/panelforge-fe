import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Check, AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterCastDto, ChapterCastItemDto } from '@/services/chapterCast.service';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
  type SeriesBibleDto,
} from '@/services/bible.service';
import { buildSeriesPath } from '@/app/routePaths';
import { parseBibleDetails } from '@/shared/features/series-bible/bibleSpec';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import { EDITOR_DASHBOARD_QUERY_KEY } from '@/roles/editor/hooks/useEditorQueue';

type CategoryKey = 'char' | 'loc' | 'prop' | 'term' | 'style' | 'plot';

const CATEGORY_ORDER: CategoryKey[] = ['char', 'loc', 'prop', 'term', 'style', 'plot'];

const CATEGORY_BY_ENUM: Record<string, CategoryKey> = {
  character: 'char',
  location: 'loc',
  prop: 'prop',
  terminology: 'term',
  stylerule: 'style',
  plotfact: 'plot',
};

export const toCategoryKey = (category: string | number): CategoryKey =>
  CATEGORY_BY_ENUM[String(category).toLowerCase()] ?? 'term';

const isCanon = (item: ChapterCastItemDto) =>
  Boolean(item.isCanonLocked || item.boundRevision?.isCanonLocked);

export interface ScriptBibleSubTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
  cast: ChapterCastDto | null;
  isCastLoading: boolean;
  castError: unknown;
  onRetryCast: () => void;
  bible: SeriesBibleDto | null;
  isBibleLoading: boolean;
  bibleError: unknown;
  onRetryBible: () => void;
  /** Mục được chọn từ tên nhân vật trong kịch bản. */
  focusEntryId?: string | null;
}

export const ScriptBibleSubTab: React.FC<ScriptBibleSubTabProps> = ({
  chapter,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
  cast,
  isCastLoading,
  castError,
  onRetryCast,
  bible,
  isBibleLoading,
  bibleError,
  onRetryBible,
  focusEntryId,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const items = useMemo(() => (cast?.entities ?? []).filter((e) => !e.isCrowd), [cast]);
  const entryById = useMemo(() => new Map((bible?.entries ?? []).map((e) => [e.id, e])), [bible]);

  const byCategory = useMemo(() => {
    const map = new Map<CategoryKey, ChapterCastItemDto[]>();
    for (const key of CATEGORY_ORDER) map.set(key, []);
    for (const item of items) map.get(toCategoryKey(item.category))!.push(item);
    return map;
  }, [items]);

  const focusCategory = focusEntryId
    ? items.find((i) => i.bibleEntryId === focusEntryId)?.category
    : undefined;
  const [category, setCategory] = useState<CategoryKey>(
    focusCategory !== undefined ? toCategoryKey(focusCategory) : 'char',
  );
  const list = byCategory.get(category) ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(focusEntryId ?? null);

  useEffect(() => {
    if (focusEntryId) {
      const item = items.find((i) => i.bibleEntryId === focusEntryId);
      if (item) {
        setCategory(toCategoryKey(item.category));
        setSelectedId(focusEntryId);
      }
    }
  }, [focusEntryId, items]);

  const selected =
    list.find((i) => i.bibleEntryId === selectedId) ?? list.find((i) => !isCanon(i)) ?? list[0];

  if (isCastLoading || isBibleLoading) {
    return (
      <div className='grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr]'>
        <Skeleton className='h-48 w-full rounded-xl' />
        <Skeleton className='h-48 w-full rounded-xl' />
      </div>
    );
  }
  if (castError || bibleError) {
    return (
      <Alert
        tone='danger'
        title={
          castError
            ? t('production.scriptBible.castError', 'Không tải được nhân vật của chương')
            : t('production.scriptBible.bibleError', 'Không tải được Series Bible')
        }
        action={
          <Button size='sm' variant='secondary' onClick={castError ? onRetryCast : onRetryBible}>
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      />
    );
  }

  const categoryLabel = (key: CategoryKey) => t(`production.scriptBible.category.${key}`, key);

  return (
    <div className='space-y-3' data-testid='script-bible-subtab'>
      <SegTabs
        aria-label={t('production.scriptBible.categories', 'Loại mục Bible')}
        value={category}
        onChange={(id) => {
          setCategory(id as CategoryKey);
          setSelectedId(null);
        }}
        items={CATEGORY_ORDER.map((key) => {
          const entries = byCategory.get(key) ?? [];
          const pending = entries.filter((e) => !isCanon(e)).length;
          return {
            id: key,
            label: categoryLabel(key),
            count: (
              <span className='inline-flex items-center gap-1'>
                <span className='text-xs text-stone-500'>{entries.length}</span>
                {pending > 0 && (
                  <span className='rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800'>
                    {pending}
                  </span>
                )}
              </span>
            ),
          };
        })}
      />

      {list.length === 0 ? (
        <EmptyState
          title={t(
            'production.scriptBible.emptyCategory',
            'Chương không dùng mục nào thuộc loại này',
          )}
        />
      ) : (
        <div className='grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr] items-start'>
          <ul className='space-y-1 rounded-xl border border-stone-200/80 bg-white p-2'>
            {list.map((item) => {
              const active = item.bibleEntryId === selected?.bibleEntryId;
              const canon = isCanon(item);
              return (
                <li key={item.bibleEntryId}>
                  <button
                    type='button'
                    aria-pressed={active}
                    onClick={() => setSelectedId(item.bibleEntryId)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs',
                      active ? 'bg-orange-50 text-stone-900' : 'hover:bg-stone-50 text-stone-700',
                    )}
                  >
                    <span className='min-w-0'>
                      <span className='block truncate font-semibold'>{item.name}</span>
                      <span className='block text-stone-500'>
                        {t(
                          'production.scriptBible.mentions',
                          { count: item.mentions.length },
                          `${item.mentions.length} lời thoại`,
                        )}
                      </span>
                    </span>
                    {canon ? (
                      <Check className='h-3.5 w-3.5 shrink-0 text-stone-400' aria-hidden='true' />
                    ) : (
                      <span className='shrink-0 rounded-full bg-amber-100 px-1.5 text-xs font-bold text-amber-800'>
                        !
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {selected && (
            <BibleItemDetail
              item={selected}
              entry={entryById.get(selected.bibleEntryId) ?? null}
              chapterNumber={chapter.chapterNumber}
              workspaceId={workspaceId}
              seriesId={seriesId}
              currentUserId={currentUserId}
              isEditor={isEditor}
              onDecided={async (message) => {
                toast.success(message);
                await Promise.all([
                  queryClient.invalidateQueries({ queryKey: ['bible', seriesId] }),
                  queryClient.invalidateQueries({ queryKey: ['chapter-cast', chapter.id] }),
                  queryClient.invalidateQueries({ queryKey: ['chapter-readiness'] }),
                  queryClient.invalidateQueries({
                    queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
                  }),
                ]);
              }}
              onError={(message) => toast.danger(t('common.error', 'Lỗi'), message)}
            />
          )}
        </div>
      )}
    </div>
  );
};

interface BibleItemDetailProps {
  item: ChapterCastItemDto;
  entry: BibleEntryDto | null;
  chapterNumber: number;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
  onDecided: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

const BibleItemDetail: React.FC<BibleItemDetailProps> = ({
  item,
  entry,
  chapterNumber,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
  onDecided,
  onError,
}) => {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (item.isStub || !entry) {
    return (
      <div className='rounded-xl border-l-4 border-rose-400 bg-rose-50 p-4 text-xs text-rose-800'>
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
    entry.pendingReviewRevision ?? entry.effectiveRevision ?? null;
  const reviewStatus = revision?.reviewStatus;
  const isPending = reviewStatus === 'ConceptSubmitted';
  const isOwnSubmission = Boolean(
    revision?.artistUserId && currentUserId && revision.artistUserId === currentUserId,
  );
  const imageUrl =
    revision?.conceptImageUrl || revision?.referenceImageUrl || entry.referenceImageUrl;
  const details = parseBibleDetails(entry.detailsJson);
  const firstMention = [...item.mentions].sort((a, b) => a.lineOrder - b.lineOrder)[0];

  const statusChip = (() => {
    if (reviewStatus === 'CanonLocked' || revision?.isLocked)
      return {
        label: t('production.scriptBible.status.canon', 'Canon đã khoá'),
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    if (isPending)
      return {
        label: t('production.scriptBible.status.pending', 'Chờ bạn xác nhận'),
        className: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    if (reviewStatus === 'ReworkRequired')
      return {
        label: t('production.scriptBible.status.rework', 'Đã trả làm lại'),
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    return {
      label: t('production.scriptBible.status.draft', 'Chưa có concept'),
      className: 'bg-stone-100 text-stone-600 border-stone-200',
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
    <section className='rounded-xl border border-stone-200/80 bg-white p-4'>
      <header className='flex flex-wrap items-start justify-between gap-2'>
        <div className='min-w-0'>
          <h3 className='text-sm font-bold text-stone-900'>{entry.name}</h3>
          <p className='text-xs text-stone-500'>
            {[
              entry.subtitle,
              t(
                'production.scriptBible.mentions',
                { count: item.mentions.length },
                `${item.mentions.length} lời thoại`,
              ),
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
          <Link
            to={buildSeriesPath(workspaceId, seriesId, 'bible')}
            className='text-xs font-semibold text-orange-700 hover:underline'
          >
            {t('production.scriptBible.openBible', 'Mở Series Bible')}
          </Link>
        </div>
      </header>

      <div className='mt-3 grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]'>
        <div className='aspect-[3/4] w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-50'>
          {imageUrl ? (
            <AuthenticatedImage
              src={imageUrl}
              alt={entry.name}
              className='h-full w-full object-cover'
            />
          ) : (
            <div className='flex h-full items-center justify-center p-3 text-center text-xs text-stone-400'>
              {t('production.scriptBible.noConcept', 'Chưa có concept')}
            </div>
          )}
        </div>
        <dl className='space-y-2 text-xs'>
          {item.boundRevision && (
            <div>
              <dt className='text-stone-500'>
                {t(
                  'production.scriptBible.eraForChapter',
                  { n: chapterNumber },
                  `Era dùng cho Ch.${chapterNumber}`,
                )}
              </dt>
              <dd className='font-medium text-stone-800'>
                {item.boundRevision.variantLabel || `v${item.boundRevision.versionNumber}`}
              </dd>
            </div>
          )}
          {entry.description && (
            <div>
              <dt className='text-stone-500'>{t('production.scriptBible.description', 'Mô tả')}</dt>
              <dd className='whitespace-pre-line text-stone-800'>{entry.description}</dd>
            </div>
          )}
          {details.age && (
            <div>
              <dt className='text-stone-500'>{t('production.scriptBible.age', 'Tuổi')}</dt>
              <dd className='text-stone-800'>{details.age}</dd>
            </div>
          )}
          {details.artistNotes && (
            <div>
              <dt className='text-stone-500'>
                {t('production.scriptBible.artistNotes', 'Ghi chú tạo hình')}
              </dt>
              <dd className='whitespace-pre-line text-stone-800'>{details.artistNotes}</dd>
            </div>
          )}
          {revision && (
            <div>
              <dt className='text-stone-500'>{t('production.scriptBible.version', 'Phiên bản')}</dt>
              <dd className='text-stone-800'>{`v${revision.versionNumber}`}</dd>
            </div>
          )}
        </dl>
      </div>

      {reviewStatus === 'ReworkRequired' && revision?.reworkFeedback && (
        <div className='mt-3 border-l-4 border-rose-400 bg-rose-50 p-3 text-xs text-rose-800'>
          <p className='font-semibold'>
            {t('production.scriptBible.reworkReason', 'Lý do trả về')}
          </p>
          <p className='mt-1 whitespace-pre-line'>{revision.reworkFeedback}</p>
        </div>
      )}

      {isPending && isEditor && (
        <div className='mt-3 space-y-2 rounded-lg bg-stone-50 p-3'>
          <p className='flex items-center gap-1.5 text-xs text-amber-800'>
            <AlertTriangle className='h-3.5 w-3.5' aria-hidden='true' />
            {t(
              'production.scriptBible.blocking',
              { n: chapterNumber },
              `Mục này đang chặn Ch.${chapterNumber} bắt đầu sản xuất.`,
            )}
          </p>
          {revision?.writerEndorsement?.endorsed && (
            <p className='text-xs text-stone-600'>
              {t('production.scriptBible.writerEndorsed', 'Writer đã xác nhận tạo hình')}
            </p>
          )}
          {isOwnSubmission ? (
            <p className='text-xs text-stone-600'>
              {t(
                'production.scriptBible.ownSubmission',
                'Bạn đã nộp bản này — cần Editor khác xác nhận',
              )}
            </p>
          ) : (
            <>
              <label className='block text-xs text-stone-600' htmlFor={`rework-${entry.id}`}>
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
                className='w-full rounded-lg border border-stone-200 bg-white p-2 text-xs'
              />
              {reasonError && (
                <p className='text-xs text-rose-600' role='alert'>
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
