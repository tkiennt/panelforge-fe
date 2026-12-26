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
import { formatRelativeWait, editorQueueKindTokens } from '@/shared/ui/dashboard';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { PageHeader } from '@/shared/ui/Surface';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { useClientPagination } from '@/shared/ui/useClientPagination';

const HOUR_MS = 60 * 60 * 1000;

const waitTone = (waitingSince: string | null | undefined, now: number) => {
  if (!waitingSince) return 'muted';
  const hours = (now - new Date(waitingSince).getTime()) / HOUR_MS;
  if (hours > 48) return 'bad';
  if (hours > 24) return 'warn';
  return 'muted';
};

const WAIT_TONE_CLASS: Record<string, string> = {
  muted: 'text-studio-ink-subtle',
  warn: 'text-studio-ink-muted',
  bad: 'font-semibold text-studio-danger',
};

const filterFieldClass =
  'min-h-10 w-48 max-sm:w-full max-w-full min-w-0 rounded-none border border-studio-line-soft bg-studio-paper-pure px-2.5 text-xs font-medium text-studio-ink transition-colors hover:border-studio-line-control focus-visible:border-studio-accent focus-visible:outline-2 focus-visible:outline-studio-accent disabled:cursor-not-allowed disabled:bg-studio-hover disabled:text-studio-ink-subtle';

const COLUMN_PAGE_SIZE = 12;

/** Danh sách dài: hiện từng đợt COLUMN_PAGE_SIZE mục, bấm "Xem thêm" để mở đợt tiếp. */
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
      <label htmlFor={id} className='text-xs font-medium text-studio-ink-muted'>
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
}> = [
  {
    key: 'PreProduction',
    labelKey: 'editorReviewQueue.phases.preProduction',
    defaultLabel: 'Tiền sản xuất',
  },
  {
    key: 'Production',
    labelKey: 'editorReviewQueue.phases.production',
    defaultLabel: 'Sản xuất',
  },
  {
    key: 'Translation',
    labelKey: 'editorReviewQueue.phases.translation',
    defaultLabel: 'Bản dịch',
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
    count === 0
      ? label
      : t('editorReviewQueue.optionCount', { label, count }, `${label} (${count})`);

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

  const renderCard = (item: EditorQueueItem, idx: number, inLane = false, waiting = false) => {
    const token = editorQueueKindTokens[item.kind] ?? editorQueueKindTokens.Page;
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

    return (
      <Link
        key={item.id ?? `queue-card-${idx}`}
        to={targetHref}
        className={cn(
          'focus-ring grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-xs text-studio-ink-muted hover:bg-studio-hover md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_6rem]',
          heldByOther && 'opacity-60 hover:opacity-100',
        )}
        data-testid={waiting ? `waiting-other-card-${idx}` : `queue-card-${item.id ?? idx}`}
      >
        <div className='min-w-0 max-md:col-span-2'>
          <div className='font-semibold text-sm text-studio-ink break-words'>{displayTitle}</div>
          {displaySubtitle &&
            displaySubtitle !== displayTitle &&
            displaySubtitle !== item.seriesTitle && <div>{displaySubtitle}</div>}
          {heldByOther && (
            <div data-testid={`held-by-${item.id ?? idx}`}>
              {t('editorReviewQueue.heldBy', { name: heldByOther })}
            </div>
          )}
        </div>
        <StatusText
          tone={waiting || heldByOther ? 'waiting' : 'todo'}
          data-testid={item.isResubmission ? `resubmitted-badge-${idx}` : undefined}
        >
          {t(token.labelKey, token.defaultLabel)}
          {item.isResubmission &&
            ' · ' +
              t(
                editorQueueKindTokens.Resubmitted.labelKey,
                editorQueueKindTokens.Resubmitted.defaultLabel,
              )}
        </StatusText>
        <div className='min-w-0 max-md:col-start-1 max-md:row-start-3'>
          {showSeries && <div className='break-words'>{item.seriesTitle}</div>}
          {item.fromUserName}
        </div>
        <span
          className={cn(
            'tabular-nums text-right max-md:row-start-2 max-md:col-start-2',
            WAIT_TONE_CLASS[tone],
          )}
          data-wait-tone={tone}
          data-testid={`wait-chip-${item.id ?? idx}`}
        >
          {waitStr}
        </span>
      </Link>
    );
  };

  /** Khi một giai đoạn có nhiều series: chia làn theo series, gập được. */
  const renderLanes = (cards: EditorQueueItem[]) => {
    const groups = new Map<string, EditorQueueItem[]>();
    for (const item of cards) {
      const key = item.seriesId ?? '';
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    if (selectedSeriesId !== 'all' || groups.size < 2)
      return cards.map((item, i) => renderCard(item, i, false));
    let idx = 0;
    return [...groups.entries()].map(([seriesId, items]) => (
      <details key={seriesId} open className='group/lane' data-testid={`queue-lane-${seriesId}`}>
        <summary className='flex cursor-pointer list-none items-center justify-between gap-2 bg-studio-hover px-4 min-h-10 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink'>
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
        <div className='divide-y divide-studio-line-soft'>
          {items.map((item) => renderCard(item, idx++, true))}
        </div>
      </details>
    ));
  };

  return (
    <div
      className='max-sm:[&_button]:min-h-10 space-y-4 px-7 pb-10 pt-5 max-md:p-4 text-studio-ink'
      data-testid='editor-review-queue-view'
    >
      {/* 1. Header */}
      <PageHeader
        title={t('editorReviewQueue.title', 'Cần duyệt')}
        description={t('editorReviewQueue.subtitle', 'Nhóm theo giai đoạn · chờ lâu nhất trước')}
        actions={
          !editorQueue.isLoading && filteredQueue.length > 0 ? (
            <p
              className='text-sm tabular-nums text-studio-ink-muted'
              data-testid='review-queue-totals'
            >
              {t('editorReviewQueue.totalPending', { count: filteredQueue.length })}
              {overdueCount > 0 && (
                <>
                  {' · '}
                  <span className='font-semibold text-studio-danger'>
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
              t('editorReviewQueue.allSeries', 'Tất cả Series'),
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

      {editorQueue.isLoading || isLoadingSeries ? (
        <Skeleton className='h-48 w-full' />
      ) : (
        <div
          className='border border-studio-ink bg-studio-paper-pure divide-y divide-studio-ink'
          data-testid='review-queue-board'
        >
          {!filteredQueue.length &&
            !filteredHeldByOthers.length &&
            !filteredWaitingOnOthers.length && (
              <p className='p-5 text-sm'>{t('editorReviewQueue.emptyColumn')}</p>
            )}
          {PHASES.map((phase) => {
            const phaseItems = filteredQueue.filter((x) => x.phase === phase.key);
            const waitingOthers = filteredWaitingOnOthers.filter((x) => x.phase === phase.key);
            const cards = [
              ...phaseItems,
              ...filteredHeldByOthers.filter((x) => x.phase === phase.key),
            ];

            if (!cards.length && !waitingOthers.length) return null;
            return (
              <div key={phase.key} data-testid={`queue-column-${phase.key}`}>
                <h2 className='flex items-center gap-2 border-b border-studio-line-soft px-4 py-3 text-sm font-bold'>
                  {t(phase.labelKey, phase.defaultLabel)}
                  {phaseItems.length > 0 && (
                    <span
                      className='text-xs text-studio-ink-muted'
                      data-testid={`column-count-${phase.key}`}
                    >
                      {phaseItems.length}
                    </span>
                  )}
                </h2>
                <div className='divide-y divide-studio-line-soft'>
                  {cards.length > 0 && (
                    <ShowMoreCards
                      cards={cards}
                      resetKey={`${selectedSeriesId}|${selectedChapterId ?? ''}|${selectedKind ?? ''}`}
                      render={(visible) => renderLanes(visible)}
                    />
                  )}
                </div>

                {/* Mục gập: Đang chờ người khác · k */}
                {waitingOthers.length > 0 && (
                  <details
                    className='border-t border-studio-line-soft group/wait'
                    data-testid={`waiting-others-${phase.key}`}
                  >
                    <summary className='text-xs text-studio-ink-subtle cursor-pointer select-none min-h-10 px-4 hover:text-studio-ink font-medium list-none flex items-center justify-between'>
                      <span>
                        {t(
                          'editorReviewQueue.waitingOnOthers',
                          { count: waitingOthers.length },
                          'Đang chờ người khác · {count}',
                        )}
                      </span>
                      <ChevronDown
                        className='h-3.5 w-3.5 shrink-0 text-studio-ink-subtle transition-transform group-open/wait:rotate-180'
                        aria-hidden='true'
                      />
                    </summary>

                    <div className='divide-y divide-studio-line-soft'>
                      {waitingOthers.map((item, idx) => renderCard(item, idx, false, true))}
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
