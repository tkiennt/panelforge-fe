import React, { useId, useMemo, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getStoredCurrentUserId } from '@/types/workspace';
import type { EditorQueueItem, EditorQueueKind, EditorQueuePhase } from '@/types/editorDashboard';
import { seriesService } from '@/services/series.service';
import { useEditorQueue, filterEditorSeries, describeQueueItem } from '@/roles/editor/hooks';
import { targetToHref } from '@/roles/editor/utils/targetToHref';
import { AvatarInitials, formatRelativeWait, editorQueueKindTokens } from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { useClientPagination } from '@/shared/ui/useClientPagination';

const HOUR_MS = 60 * 60 * 1000;

/** Màu thời gian chờ: dưới 1 ngày trung tính, 1–2 ngày amber, quá 2 ngày rose (cùng ngưỡng với "Làm ngay"). */
const waitTone = (waitingSince: string | null | undefined, now: number) => {
  if (!waitingSince) return 'muted';
  const hours = (now - new Date(waitingSince).getTime()) / HOUR_MS;
  if (hours > 48) return 'bad';
  if (hours > 24) return 'warn';
  return 'muted';
};

const WAIT_TONE_CLASS: Record<string, string> = {
  muted: 'text-studio-ink-faint dark:text-stone-500',
  warn: 'font-medium text-amber-800 dark:text-amber-300',
  bad: 'rounded-full border border-rose-200 bg-rose-50 px-1.5 font-semibold text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300',
};

const filterFieldClass =
  'h-9 w-48 max-w-full min-w-0 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2.5 text-xs font-medium text-studio-ink transition-colors hover:border-stone-400 focus-visible:border-orange-500 focus-visible:outline-2 focus-visible:outline-orange-500/40 disabled:cursor-not-allowed disabled:bg-studio-hover disabled:text-studio-ink-subtle dark:border-stone-700 dark:bg-studio-paper-pure dark:text-stone-200 dark:hover:border-stone-500';

const COLUMN_PAGE_SIZE = 12;

/** Cột thẻ dài: hiện từng đợt COLUMN_PAGE_SIZE thẻ, bấm "Xem thêm" để mở đợt tiếp. */
const ShowMoreCards: React.FC<{
  cards: EditorQueueItem[];
  resetKey: string;
  render: (visible: EditorQueueItem[]) => React.ReactNode;
}> = ({ cards, resetKey, render }) => {
  const { t } = useTranslation('workspace');
  const { page, totalPages, setPage } = useClientPagination(cards, COLUMN_PAGE_SIZE, resetKey);
  const visible = cards.slice(0, page * COLUMN_PAGE_SIZE);
  return (
    <>
      {render(visible)}
      {page < totalPages && (
        <Button
          size='sm'
          variant='ghost'
          className='w-full'
          onClick={() => setPage(page + 1)}
          data-testid='queue-column-show-more'
        >
          {t('editorReviewQueue.showMore', { count: cards.length - visible.length })}
        </Button>
      )}
    </>
  );
};

interface FilterOption {
  value: string;
  label: string;
}

const QueueFilterSelect: React.FC<{
  label: string;
  allLabel: string;
  value: string;
  options: FilterOption[];
  disabled?: boolean;
  testId: string;
  onChange: (value: string) => void;
}> = ({ label, allLabel, value, options, disabled, testId, onChange }) => {
  const id = useId();
  return (
    <div className='flex min-w-0 flex-col gap-1'>
      <label htmlFor={id} className='text-xs font-medium text-studio-ink-muted dark:text-stone-400'>
        {label}
      </label>
      <select
        id={id}
        data-testid={testId}
        className={filterFieldClass}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value=''>{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
};

export interface EditorReviewQueueViewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
  activeProjectRoles?: string[];
  seriesRoles?: Record<string, string[] | string>;
}

const KINDS: EditorQueueKind[] = [
  'Pencil',
  'Page',
  'Script',
  'Bible',
  'Translation',
  'Resubmitted',
  'Dispute',
];

const matchesKind = (item: EditorQueueItem, kind: EditorQueueKind) =>
  item.kind === kind || (kind === 'Resubmitted' && Boolean(item.isResubmission));

const PHASES: Array<{
  key: EditorQueuePhase;
  labelKey: string;
  defaultLabel: string;
  chipClass: string;
}> = [
  {
    key: 'PreProduction',
    labelKey: 'editorReviewQueue.phases.preProduction',
    defaultLabel: 'Tiền sản xuất',
    chipClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
  },
  {
    key: 'Production',
    labelKey: 'editorReviewQueue.phases.production',
    defaultLabel: 'Sản xuất',
    chipClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
  },
  {
    key: 'Translation',
    labelKey: 'editorReviewQueue.phases.translation',
    defaultLabel: 'Bản dịch',
    chipClass:
      'bg-studio-accent-soft text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
  },
];

export const EditorReviewQueueView: React.FC<EditorReviewQueueViewProps> = ({
  currentUserId: propUserId,
  workspaceRole = 'EDITOR',
  activeProjectRoles,
  seriesRoles,
}) => {
  const { workspaceId = '', seriesId: paramSeriesId } = useParams<{
    workspaceId: string;
    seriesId?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('workspace');

  const isSeriesScoped = Boolean(paramSeriesId);
  const selectedSeriesId = paramSeriesId || searchParams.get('series') || 'all';
  const selectedChapterId = selectedSeriesId === 'all' ? null : searchParams.get('chapter');
  const rawKind = searchParams.get('kind');
  const selectedKind = KINDS.find((k) => k === rawKind) ?? null;
  const [mountedAt] = useState(() => Date.now());

  const resolvedUserId = useMemo(() => {
    if (propUserId !== undefined) return propUserId;
    return getStoredCurrentUserId();
  }, [propUserId]);

  // Nguồn hàng đợi duyệt của Editor
  const editorQueue = useEditorQueue(workspaceId, {
    currentUserId: resolvedUserId,
    workspaceRole,
    activeProjectRoles,
    seriesRoles,
  });

  // Nguồn danh sách Series trong studio
  const { data: allSeries = [], isLoading: isLoadingSeries } = useQuery({
    queryKey: ['editor-review-queue-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Series mà người dùng là Editor
  const assignedSeries = useMemo(() => {
    return filterEditorSeries(allSeries, resolvedUserId, workspaceRole || 'EDITOR', {
      currentUserId: resolvedUserId,
      workspaceRole,
      activeProjectRoles,
      seriesRoles,
    });
  }, [allSeries, resolvedUserId, workspaceRole, activeProjectRoles, seriesRoles]);

  // Loại bài tự nộp (isSelfSubmission) khỏi "chờ bạn"
  const sanitizedQueue = useMemo(() => {
    return editorQueue.queue.filter((item) => {
      if (resolvedUserId && item.fromUserId === resolvedUserId) {
        return false;
      }
      return true;
    });
  }, [editorQueue.queue, resolvedUserId]);

  const matchesPlace = useMemo(
    () => (item: EditorQueueItem) =>
      (selectedSeriesId === 'all' || item.seriesId === selectedSeriesId) &&
      (!selectedChapterId || item.chapterId === selectedChapterId),
    [selectedSeriesId, selectedChapterId],
  );

  const seriesQueue = useMemo(
    () => sanitizedQueue.filter(matchesPlace),
    [sanitizedQueue, matchesPlace],
  );

  const filteredQueue = useMemo(() => {
    if (!selectedKind) return seriesQueue;
    return seriesQueue.filter((item) => matchesKind(item, selectedKind));
  }, [seriesQueue, selectedKind]);

  const filteredWaitingOnOthers = useMemo(
    () =>
      editorQueue.waitingOnOthers.filter(
        (item) => matchesPlace(item) && (!selectedKind || matchesKind(item, selectedKind)),
      ),
    [editorQueue.waitingOnOthers, matchesPlace, selectedKind],
  );

  const filteredHeldByOthers = useMemo(
    () =>
      (editorQueue.heldByOthers ?? []).filter(
        (item) => matchesPlace(item) && (!selectedKind || matchesKind(item, selectedKind)),
      ),
    [editorQueue.heldByOthers, matchesPlace, selectedKind],
  );

  const withCount = (label: string, count: number) =>
    t('editorReviewQueue.optionCount', { label, count }, `${label} (${count})`);

  // Loại không có mục nào thì ẩn, trừ loại đang chọn (link cũ vẫn thấy lựa chọn của nó).
  const kindOptions: FilterOption[] = KINDS.map((kind) => ({
    kind,
    count: seriesQueue.filter((item) => matchesKind(item, kind)).length,
  }))
    .filter((o) => o.count > 0 || o.kind === selectedKind)
    .map((o) => ({
      value: o.kind,
      label: withCount(
        t(editorQueueKindTokens[o.kind].labelKey, editorQueueKindTokens[o.kind].defaultLabel),
        o.count,
      ),
    }));

  const seriesOptions: FilterOption[] = assignedSeries.map((s) => ({
    value: s.id,
    label: withCount(s.title, sanitizedQueue.filter((x) => x.seriesId === s.id).length),
  }));

  const chapterOptions: FilterOption[] = [];
  if (selectedSeriesId !== 'all') {
    const byChapter = new Map<string, { number: number; count: number }>();
    for (const item of [...sanitizedQueue, ...editorQueue.waitingOnOthers]) {
      if (item.seriesId !== selectedSeriesId || !item.chapterId) continue;
      const entry = byChapter.get(item.chapterId) ?? { number: item.chapterNumber ?? 0, count: 0 };
      if (sanitizedQueue.includes(item)) entry.count += 1;
      byChapter.set(item.chapterId, entry);
    }
    for (const [id, c] of [...byChapter.entries()].sort((a, b) => a[1].number - b[1].number)) {
      chapterOptions.push({
        value: id,
        label: withCount(
          t('editorReviewQueue.chapterOption', { number: c.number }, `Ch.${c.number}`),
          c.count,
        ),
      });
    }
  }

  const updateParams = (apply: (next: URLSearchParams) => void) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        apply(next);
        return next;
      },
      { replace: true },
    );

  const setParam = (next: URLSearchParams, key: string, value: string) => {
    if (value) next.set(key, value);
    else next.delete(key);
  };

  const handleSeriesFilterChange = (id: string) =>
    updateParams((next) => {
      setParam(next, 'series', id);
      next.delete('chapter');
    });
  const handleChapterFilterChange = (id: string) =>
    updateParams((next) => setParam(next, 'chapter', id));
  const handleKindFilterChange = (id: string) => updateParams((next) => setParam(next, 'kind', id));
  const hasFilters =
    (!isSeriesScoped && selectedSeriesId !== 'all') || Boolean(selectedChapterId || selectedKind);
  const clearFilters = () =>
    updateParams((next) => {
      if (!isSeriesScoped) next.delete('series');
      next.delete('chapter');
      next.delete('kind');
    });

  const localeStr = lang;

  const overdueCount = useMemo(
    () => filteredQueue.filter((item) => waitTone(item.waitingSince, mountedAt) === 'bad').length,
    [filteredQueue, mountedAt],
  );

  const renderCard = (item: EditorQueueItem, idx: number, inLane = false, showKind = true) => {
    // Một chip mỗi thẻ: "Nộp lại" khi có (việc cần chú ý), không thì loại, và chỉ khi cột trộn nhiều loại.
    const chipToken = item.isResubmission
      ? editorQueueKindTokens.Resubmitted
      : showKind
        ? (editorQueueKindTokens[item.kind] ?? editorQueueKindTokens.Page)
        : null;
    const desc = describeQueueItem(item, t, lang);
    const displayTitle = item.title || desc.title;
    const displaySubtitle = item.subtitle || desc.subtitle;
    const targetHref = targetToHref(item.target, workspaceId, item.seriesId);
    const waitStr = formatRelativeWait(item.waitingSince, new Date(mountedAt), localeStr);
    const tone = waitTone(item.waitingSince, mountedAt);
    const heldByOther =
      item.heldByUserId && item.heldByUserId !== resolvedUserId
        ? item.heldByName || t('editorReviewQueue.otherEditor', 'Editor khác')
        : null;
    // Trong làn theo series, tiêu đề làn đã ghi tên series nên chân thẻ không nhắc lại.
    const showSeries = !isSeriesScoped && !inLane;
    const showFooter = showSeries || Boolean(item.fromUserName);

    return (
      <Link
        key={item.id ?? `queue-card-${idx}`}
        to={targetHref}
        className={cn(
          'block p-3.5 rounded-lg border border-studio-line-soft/90 bg-studio-paper-pure hover:border-stone-400 hover:shadow-xs transition-all focus-visible:outline-2 focus-visible:outline-orange-500 cursor-pointer text-studio-ink group dark:border-stone-800 dark:bg-studio-paper-pure dark:text-stone-100 dark:hover:border-stone-600',
          heldByOther && 'opacity-60 hover:opacity-100',
        )}
        data-testid={`queue-card-${item.id ?? idx}`}
      >
        <div className='flex items-center justify-between gap-2 text-xs'>
          {chipToken ? (
            <span
              className={cn(
                'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                chipToken.chip,
              )}
              data-testid={item.isResubmission ? `resubmitted-badge-${idx}` : undefined}
            >
              {t(chipToken.labelKey, chipToken.defaultLabel)}
            </span>
          ) : (
            <span />
          )}
          {waitStr && (
            <span
              className={cn('text-xs truncate tabular-nums', WAIT_TONE_CLASS[tone])}
              data-wait-tone={tone}
              data-testid={`wait-chip-${item.id ?? idx}`}
            >
              {waitStr}
            </span>
          )}
        </div>

        {/* Dòng 2: Tiêu đề */}
        <div className='text-sm font-semibold leading-snug text-studio-ink dark:text-stone-100 mt-2.5 line-clamp-1 group-hover:text-orange-700 dark:group-hover:text-orange-400 transition-colors'>
          {displayTitle}
        </div>

        {/* Dòng 3: Phụ đề */}
        <div className='text-xs text-studio-ink-muted dark:text-stone-400 mt-0.5 line-clamp-2'>
          {displaySubtitle}
        </div>

        {/* Chân thẻ: ẩn tên series khi đang ở trong chính series đó để tránh lặp thông tin */}
        {showFooter && (
          <div className='flex items-center justify-between text-xs text-studio-ink-muted dark:text-stone-400 mt-3 pt-2 border-t border-studio-line-soft dark:border-stone-800/60'>
            {showSeries ? (
              <span className='font-medium truncate max-w-[140px] text-studio-ink-muted dark:text-stone-400'>
                {item.seriesTitle || '—'}
              </span>
            ) : (
              <span />
            )}
            <div className='flex items-center gap-1.5 shrink-0'>
              {item.fromUserName && (
                <>
                  <AvatarInitials
                    name={item.fromUserName}
                    id={item.fromUserId ?? item.fromUserName}
                    size={20}
                  />
                  <span className='text-studio-ink-muted dark:text-stone-300 text-xs truncate max-w-[120px]'>
                    {item.fromUserName}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
        {heldByOther && (
          <div
            className='mt-2 text-xs font-medium text-amber-800 dark:text-amber-400'
            data-testid={`held-by-${item.id ?? idx}`}
          >
            {t('editorReviewQueue.heldBy', { name: heldByOther }, `${heldByOther} đang duyệt`)}
          </div>
        )}
      </Link>
    );
  };

  /** Khi xem mọi series mà cột có nhiều series: chia làn theo series, gập được. */
  const renderLanes = (cards: EditorQueueItem[], showKind: boolean) => {
    const groups = new Map<string, EditorQueueItem[]>();
    for (const item of cards) {
      const key = item.seriesId ?? '';
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    if (selectedSeriesId !== 'all' || groups.size < 2)
      return cards.map((item, i) => renderCard(item, i, false, showKind));
    let idx = 0;
    return [...groups.entries()].map(([seriesId, items]) => (
      <details
        key={seriesId}
        open
        className='group/lane space-y-2'
        data-testid={`queue-lane-${seriesId}`}
      >
        <summary className='flex cursor-pointer list-none items-center justify-between gap-2 rounded px-1 py-0.5 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink dark:text-stone-300 dark:hover:text-stone-100'>
          <span className='truncate'>
            {t(
              'editorReviewQueue.laneTitle',
              { series: items[0].seriesTitle || '—', count: items.length },
              `${items[0].seriesTitle || '—'} · ${items.length}`,
            )}
          </span>
          <ChevronDown
            className='h-3.5 w-3.5 shrink-0 transition-transform group-open/lane:rotate-180'
            aria-hidden='true'
          />
        </summary>
        <div className='space-y-2.5'>
          {items.map((item) => renderCard(item, idx++, true, showKind))}
        </div>
      </details>
    ));
  };

  return (
    <div
      className='space-y-4 px-7 pb-10 pt-5 max-md:p-4 text-studio-ink dark:text-stone-100'
      data-testid='editor-review-queue-view'
    >
      {/* 1. Header */}
      <PageHeader
        title={t('editorReviewQueue.title', 'Cần duyệt')}
        description={t('editorReviewQueue.subtitle', 'Nhóm theo giai đoạn · chờ lâu nhất trước')}
        actions={
          !editorQueue.isLoading && filteredQueue.length > 0 ? (
            <p
              className='text-sm tabular-nums text-studio-ink-muted dark:text-stone-300'
              data-testid='review-queue-totals'
            >
              {t('editorReviewQueue.totalPending', { count: filteredQueue.length })}
              {overdueCount > 0 && (
                <>
                  {' · '}
                  <span className='font-semibold text-rose-700 dark:text-rose-300'>
                    {t('editorReviewQueue.overdueCount', { count: overdueCount })}
                  </span>
                </>
              )}
            </p>
          ) : undefined
        }
      />

      {/* 2. Lỗi nếu có */}
      {editorQueue.isError && (
        <Alert
          tone='danger'
          title={t('editorReviewQueue.loadErrorTitle', 'Lỗi tải hàng đợi')}
          action={
            <Button size='sm' variant='secondary' onClick={() => editorQueue.refetch()}>
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        >
          {t('editorReviewQueue.loadErrorDesc', 'Không thể tải dữ liệu duyệt bài. Thử lại.')}
        </Alert>
      )}

      {/* 3. Bộ lọc Series ▸ Chương ▸ Loại trên URL (?series=&chapter=&kind=) */}
      <div className='flex flex-wrap items-end gap-3 pt-1' data-testid='review-queue-filters'>
        {!isSeriesScoped && (
          <QueueFilterSelect
            label={t('editorReviewQueue.filterSeries', 'Series')}
            allLabel={withCount(
              t('editorReviewQueue.allSeries', 'Tất cả series'),
              sanitizedQueue.length,
            )}
            value={selectedSeriesId === 'all' ? '' : selectedSeriesId}
            options={seriesOptions}
            testId='review-queue-series-filter'
            onChange={handleSeriesFilterChange}
          />
        )}
        <QueueFilterSelect
          label={t('editorReviewQueue.filterChapter', 'Chương')}
          allLabel={t('editorReviewQueue.allChapters', 'Tất cả chương')}
          value={selectedChapterId ?? ''}
          options={chapterOptions}
          disabled={selectedSeriesId === 'all'}
          testId='review-queue-chapter-filter'
          onChange={handleChapterFilterChange}
        />
        <QueueFilterSelect
          label={t('editorReviewQueue.filterKind', 'Loại')}
          allLabel={withCount(t('editorReviewQueue.allKinds', 'Tất cả loại'), seriesQueue.length)}
          value={selectedKind ?? ''}
          options={kindOptions}
          testId='review-queue-kind-filter'
          onChange={handleKindFilterChange}
        />
        {hasFilters && (
          <Button size='sm' variant='ghost' onClick={clearFilters} data-testid='review-queue-clear'>
            {t('editorReviewQueue.clearFilters', 'Xoá lọc')}
          </Button>
        )}
      </div>

      {/* 4. Board 3 cột theo phase (<=900px: 1 cột) */}
      {editorQueue.isLoading || isLoadingSeries ? (
        <div className='grid grid-cols-3 max-[900px]:grid-cols-1 gap-4 pt-2'>
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className='space-y-3 bg-studio-paper-warm/60 dark:bg-studio-paper-pure/60 rounded-xl p-3 border border-studio-line-soft/80 dark:border-stone-800'
            >
              <Skeleton className='h-8 w-2/3 rounded-lg' />
              <Skeleton className='h-24 w-full rounded-lg' />
              <Skeleton className='h-24 w-full rounded-lg' />
            </div>
          ))}
        </div>
      ) : (
        <div
          className='grid grid-cols-3 max-[900px]:grid-cols-1 gap-4 pt-2'
          data-testid='review-queue-board'
        >
          {PHASES.map((phase) => {
            const phaseItems = filteredQueue.filter((x) => x.phase === phase.key);
            const waitingOthers = filteredWaitingOnOthers.filter((x) => x.phase === phase.key);
            const cards = [
              ...phaseItems,
              ...filteredHeldByOthers.filter((x) => x.phase === phase.key),
            ];

            return (
              <div
                key={phase.key}
                className='flex flex-col bg-studio-paper-warm/70 dark:bg-studio-paper-pure/60 rounded-xl p-3 border border-studio-line-soft/80 dark:border-stone-800 min-h-[180px]'
                data-testid={`queue-column-${phase.key}`}
              >
                {/* Header cột */}
                <div className='flex items-center justify-between pb-3 border-b border-studio-line-soft/60 dark:border-stone-800/60 mb-3'>
                  <div className='flex items-center gap-2'>
                    <span
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-bold border',
                        phase.chipClass,
                      )}
                    >
                      {t(phase.labelKey, phase.defaultLabel)}
                    </span>
                    <span
                      className='text-xs font-semibold tabular-nums text-studio-ink-subtle dark:text-stone-400'
                      data-testid={`column-count-${phase.key}`}
                    >
                      {phaseItems.length}
                    </span>
                  </div>
                </div>

                {/* Danh sách thẻ mục chờ duyệt */}
                <div className='space-y-2.5 flex-1'>
                  {cards.length === 0 ? (
                    <div
                      className='py-8 text-center text-xs text-studio-ink-faint dark:text-stone-500'
                      data-testid={`column-empty-${phase.key}`}
                    >
                      {t('editorReviewQueue.emptyColumn', 'Không có mục nào chờ bạn')}
                    </div>
                  ) : (
                    <ShowMoreCards
                      cards={cards}
                      resetKey={`${selectedSeriesId}|${selectedChapterId ?? ''}|${selectedKind ?? ''}`}
                      render={(visible) =>
                        renderLanes(visible, new Set(cards.map((c) => c.kind)).size > 1)
                      }
                    />
                  )}
                </div>

                {/* Mục gập: Đang chờ người khác · k */}
                {waitingOthers.length > 0 && (
                  <details
                    className='mt-3 pt-2.5 border-t border-studio-line-soft/60 dark:border-stone-800/60 group/wait'
                    data-testid={`waiting-others-${phase.key}`}
                  >
                    <summary className='text-xs text-studio-ink-subtle dark:text-stone-400 cursor-pointer select-none py-1 hover:text-studio-ink dark:hover:text-stone-200 font-medium list-none flex items-center justify-between'>
                      <span>
                        {t(
                          'editorReviewQueue.waitingOnOthers',
                          { count: waitingOthers.length },
                          'Đang chờ người khác · {count}',
                        )}
                      </span>
                      <ChevronDown
                        className='h-3.5 w-3.5 shrink-0 text-studio-ink-faint transition-transform group-open/wait:rotate-180 dark:text-stone-500'
                        aria-hidden='true'
                      />
                    </summary>

                    <div className='space-y-2 mt-2'>
                      {waitingOthers.map((item, idx) => {
                        const desc = describeQueueItem(item, t, lang);
                        const displayTitle = item.title || desc.title;
                        const displaySubtitle = item.subtitle || desc.subtitle;
                        const targetHref = targetToHref(item.target, workspaceId, item.seriesId);

                        return (
                          <Link
                            key={item.id ?? `wait-other-${idx}`}
                            to={targetHref}
                            className='block p-2.5 rounded-lg border border-studio-line-soft/70 dark:border-stone-800 bg-studio-hover/60 dark:bg-stone-800/60 opacity-85 hover:opacity-100 hover:border-studio-line dark:hover:border-stone-700 transition-all text-studio-ink dark:text-stone-200'
                            data-testid={`waiting-other-card-${idx}`}
                          >
                            <div className='text-xs font-semibold text-studio-ink dark:text-stone-100 truncate'>
                              {displayTitle}
                            </div>
                            <div className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-0.5 line-clamp-1'>
                              {displaySubtitle}
                            </div>
                            {!isSeriesScoped && item.seriesTitle && (
                              <div className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-1 truncate'>
                                {item.seriesTitle}
                              </div>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default EditorReviewQueueView;
