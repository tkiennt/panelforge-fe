import React, { useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getStoredCurrentUserId } from '@/types/workspace';
import type { EditorQueueItem, EditorQueueKind, EditorQueuePhase } from '@/types/editorDashboard';
import { seriesService } from '@/services/series.service';
import { useEditorQueue, filterEditorSeries, describeQueueItem } from '@/roles/editor/hooks';
import { targetToHref } from '@/roles/editor/utils/targetToHref';
import {
  FilterChips,
  AvatarInitials,
  formatRelativeWait,
  editorQueueKindTokens,
} from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';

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
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, lang } = useTranslation('workspace');

  const selectedSeriesId = searchParams.get('series') || 'all';
  const rawKind = searchParams.get('kind');
  const selectedKind = KINDS.find((k) => k === rawKind) ?? null;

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

  const seriesQueue = useMemo(() => {
    if (selectedSeriesId === 'all') return sanitizedQueue;
    return sanitizedQueue.filter((item) => item.seriesId === selectedSeriesId);
  }, [sanitizedQueue, selectedSeriesId]);

  const filteredQueue = useMemo(() => {
    if (!selectedKind) return seriesQueue;
    return seriesQueue.filter((item) => matchesKind(item, selectedKind));
  }, [seriesQueue, selectedKind]);

  const filteredWaitingOnOthers = useMemo(
    () =>
      editorQueue.waitingOnOthers.filter(
        (item) =>
          (selectedSeriesId === 'all' || item.seriesId === selectedSeriesId) &&
          (!selectedKind || matchesKind(item, selectedKind)),
      ),
    [editorQueue.waitingOnOthers, selectedSeriesId, selectedKind],
  );

  const filteredHeldByOthers = useMemo(
    () =>
      (editorQueue.heldByOthers ?? []).filter(
        (item) =>
          (selectedSeriesId === 'all' || item.seriesId === selectedSeriesId) &&
          (!selectedKind || matchesKind(item, selectedKind)),
      ),
    [editorQueue.heldByOthers, selectedSeriesId, selectedKind],
  );

  const kindOptions = useMemo(
    () => [
      {
        id: 'all',
        label: t('editorReviewQueue.allKinds', 'Tất cả loại'),
        count: seriesQueue.length,
      },
      // Loại không có mục nào thì ẩn, trừ loại đang chọn (link cũ vẫn thấy chip của nó).
      ...KINDS.map((kind) => ({
        id: kind,
        label: t(editorQueueKindTokens[kind].labelKey, editorQueueKindTokens[kind].defaultLabel),
        count: seriesQueue.filter((item) => matchesKind(item, kind)).length,
      })).filter((option) => option.count > 0 || option.id === selectedKind),
    ],
    [seriesQueue, selectedKind, t],
  );

  const handleKindFilterChange = (id: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'all') next.delete('kind');
        else next.set('kind', id);
        return next;
      },
      { replace: true },
    );
  };

  // Options cho FilterChips
  const filterOptions = useMemo(() => {
    const list = [
      {
        id: 'all',
        label: t('editorReviewQueue.allSeries', 'Tất cả series'),
        count: sanitizedQueue.length,
      },
    ];

    assignedSeries.forEach((s) => {
      const cnt = sanitizedQueue.filter((x) => x.seriesId === s.id).length;
      list.push({
        id: s.id,
        label: s.title,
        count: cnt,
      });
    });

    return list;
  }, [assignedSeries, sanitizedQueue, t]);

  const handleSeriesFilterChange = (id: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id === 'all') {
          next.delete('series');
        } else {
          next.set('series', id);
        }
        return next;
      },
      { replace: true },
    );
  };

  const localeStr = lang;

  return (
    <div
      className='space-y-4 max-w-7xl mx-auto px-4 py-5 text-studio-ink dark:text-stone-100'
      data-testid='editor-review-queue-view'
    >
      {/* 1. Header */}
      <PageHeader
        title={t('navigation.menu.reviewQueue', 'Cần duyệt')}
        description={t('editorReviewQueue.subtitle', 'Nhóm theo giai đoạn · chờ lâu nhất trước')}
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
          {t(
            'editorReviewQueue.loadErrorDesc',
            'Không thể nạp dữ liệu duyệt bài. Vui lòng thử lại.',
          )}
        </Alert>
      )}

      {/* 3. Bộ lọc FilterChips (?series=) */}
      <div className='space-y-2 pt-1' data-testid='review-queue-filters'>
        <FilterChips
          options={filterOptions}
          value={selectedSeriesId}
          onChange={handleSeriesFilterChange}
          aria-label={t('editorReviewQueue.filterBySeriesAria', 'Lọc danh sách theo series')}
        />
        <FilterChips
          options={kindOptions}
          value={selectedKind ?? 'all'}
          onChange={handleKindFilterChange}
          aria-label={t('editorReviewQueue.filterByKindAria', 'Lọc danh sách theo loại')}
          data-testid='review-queue-kind-filter'
        />
      </div>

      {/* 4. Board 3 cột theo phase (<=900px: 1 cột) */}
      {editorQueue.isLoading || isLoadingSeries ? (
        <div className='grid grid-cols-3 max-[900px]:grid-cols-1 gap-4 pt-2'>
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className='space-y-3 bg-studio-paper-warm/60 dark:bg-stone-900/60 rounded-xl p-3 border border-studio-line-soft/80 dark:border-stone-800'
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
                className='flex flex-col bg-studio-paper-warm/70 dark:bg-stone-900/60 rounded-xl p-3 border border-studio-line-soft/80 dark:border-stone-800 min-h-[360px]'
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
                      className='text-xs font-semibold text-studio-ink-subtle dark:text-stone-400'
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
                      className='py-10 text-center text-xs text-studio-ink-faint dark:text-stone-500'
                      data-testid={`column-empty-${phase.key}`}
                    >
                      {t('editorReviewQueue.emptyColumn', 'Không có mục nào chờ bạn')}
                    </div>
                  ) : (
                    cards.map((item, idx) => {
                      const kindToken =
                        editorQueueKindTokens[item.kind] ?? editorQueueKindTokens.Page;
                      const desc = describeQueueItem(item, t, lang);
                      const displayTitle = item.title || desc.title;
                      const displaySubtitle = item.subtitle || desc.subtitle;
                      const targetHref = targetToHref(item.target, workspaceId, item.seriesId);
                      const waitStr = formatRelativeWait(item.waitingSince, undefined, localeStr);
                      const heldByOther =
                        item.heldByUserId && item.heldByUserId !== resolvedUserId
                          ? item.heldByName || t('editorReviewQueue.otherEditor', 'Editor khác')
                          : null;

                      return (
                        <Link
                          key={item.id ?? `queue-card-${idx}`}
                          to={targetHref}
                          className={cn(
                            'block p-3 rounded-lg border border-studio-line-soft/90 bg-studio-paper-pure hover:border-stone-400 hover:shadow-xs transition-all focus-visible:outline-2 focus-visible:outline-orange-500 cursor-pointer text-studio-ink group dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100 dark:hover:border-stone-600',
                            heldByOther && 'opacity-60 hover:opacity-100',
                          )}
                          data-testid={`queue-card-${item.id ?? idx}`}
                        >
                          {/* Dòng 1: Chip loại & Thời gian chờ */}
                          <div className='flex items-center justify-between gap-2 text-xs'>
                            <span className='flex items-center gap-1.5 min-w-0'>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                                  kindToken.chip,
                                )}
                              >
                                {t(kindToken.labelKey, kindToken.defaultLabel)}
                              </span>
                              {item.isResubmission && (
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                                    editorQueueKindTokens.Resubmitted.chip,
                                  )}
                                  data-testid={`resubmitted-badge-${idx}`}
                                >
                                  {t(
                                    editorQueueKindTokens.Resubmitted.labelKey,
                                    editorQueueKindTokens.Resubmitted.defaultLabel,
                                  )}
                                </span>
                              )}
                            </span>
                            <span className='text-studio-ink-faint dark:text-stone-500 text-xs truncate'>
                              {waitStr ? waitStr : ''}
                            </span>
                          </div>

                          {/* Dòng 2: Tiêu đề */}
                          <div className='text-xs font-bold text-studio-ink dark:text-stone-100 mt-2 line-clamp-1 group-hover:text-orange-700 dark:group-hover:text-orange-400 transition-colors'>
                            {displayTitle}
                          </div>

                          {/* Dòng 3: Phụ đề */}
                          <div className='text-xs text-studio-ink-subtle dark:text-stone-400 mt-0.5 line-clamp-2'>
                            {displaySubtitle}
                          </div>

                          {/* Chân thẻ: Tên series bên trái, avatar + người nộp bên phải */}
                          <div className='flex items-center justify-between text-xs text-studio-ink-muted dark:text-stone-400 mt-2.5 pt-2 border-t border-studio-line-soft dark:border-stone-800/60'>
                            <span className='font-medium truncate max-w-[140px] text-studio-ink-muted dark:text-stone-400'>
                              {item.seriesTitle || '—'}
                            </span>
                            <div className='flex items-center gap-1.5 shrink-0'>
                              {item.fromUserName && (
                                <>
                                  <AvatarInitials
                                    name={item.fromUserName}
                                    id={item.fromUserId ?? item.fromUserName}
                                    size={20}
                                  />
                                  <span className='text-studio-ink-muted dark:text-stone-300 text-xs truncate max-w-[90px]'>
                                    {item.fromUserName}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          {heldByOther && (
                            <div
                              className='mt-2 text-xs font-medium text-amber-800 dark:text-amber-400'
                              data-testid={`held-by-${item.id ?? idx}`}
                            >
                              {t(
                                'editorReviewQueue.heldBy',
                                { name: heldByOther },
                                `${heldByOther} đang duyệt`,
                              )}
                            </div>
                          )}
                        </Link>
                      );
                    })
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
                      <span className='text-studio-ink-faint dark:text-stone-500 group-open/wait:rotate-180 transition-transform'>
                        ▾
                      </span>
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
                            {item.seriesTitle && (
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
