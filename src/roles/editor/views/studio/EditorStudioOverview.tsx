import React, { useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useQueries } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { getStoredCurrentUserId } from '@/types/workspace';
import { seriesService } from '@/services/series.service';
import { useEditorQueue, filterEditorSeries, describeQueueItem } from '@/roles/editor/hooks';
import { targetToHref } from '@/roles/editor/utils/targetToHref';
import { getChangeRequestReasons } from '@/services/pending/editorDashboard.adapter';
import {
  KpiCard,
  KpiRow,
  Panel,
  StageStackBar,
  StageLegend,
  StackedBarChart,
  HBarList,
  WaitChip,
  PhaseBar,
  PhasePill,
  editorQueueKindTokens,
  type StackedBarDatum,
  type StackedBarSeries,
  type HBarItem,
  type StageCounts,
} from '@/shared/ui/dashboard';
import { PageHeader } from '@/shared/ui/Surface';
import { Button } from '@/shared/ui/Button';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

export interface EditorStudioOverviewProps {
  currentUserId?: string | null;
  workspaceRole?: string | null;
  currentUserName?: string | null;
  activeProjectRoles?: string[];
  seriesRoles?: Record<string, string[] | string>;
}

export const EditorStudioOverview: React.FC<EditorStudioOverviewProps> = ({
  currentUserId: propUserId,
  workspaceRole = 'EDITOR',
  currentUserName: propUserName,
  activeProjectRoles,
  seriesRoles,
}) => {
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const { t, lang } = useTranslation('workspace');

  const resolvedUserId = useMemo(() => {
    if (propUserId !== undefined) return propUserId;
    return getStoredCurrentUserId();
  }, [propUserId]);

  const resolvedUserName = useMemo(() => {
    if (propUserName) return propUserName;
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('user');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.name) return parsed.name;
        }
      } catch {
        // ignore
      }
    }
    return 'Bạn';
  }, [propUserName]);

  // Nguồn hàng đợi duyệt của Editor (C1 editor-dashboard)
  const editorQueue = useEditorQueue(workspaceId, {
    currentUserId: resolvedUserId,
    workspaceRole,
    activeProjectRoles,
    seriesRoles,
  });

  // Nguồn danh sách Series trong studio
  const {
    data: allSeries = [],
    isLoading: isLoadingSeries,
    isError: isSeriesError,
    refetch: refetchSeries,
  } = useQuery({
    queryKey: ['editor-studio-overview-series', workspaceId],
    queryFn: () => seriesService.getSeriesList(workspaceId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Chỉ lọc các series mà user là Editor
  const assignedSeries = useMemo(() => {
    return filterEditorSeries(allSeries, resolvedUserId, workspaceRole || 'EDITOR', {
      currentUserId: resolvedUserId,
      workspaceRole,
      activeProjectRoles,
      seriesRoles,
    });
  }, [allSeries, resolvedUserId, workspaceRole, activeProjectRoles, seriesRoles]);

  // Nguồn tiến độ công đoạn của từng series
  const progressQueries = useQueries({
    queries: assignedSeries.map((s) => ({
      queryKey: ['editor-overview-series-progress', s.id],
      queryFn: () => seriesService.getSeriesProgress(s.id),
      staleTime: 60 * 1000,
    })),
  });

  // Nguồn lý do yêu cầu sửa (C2a)
  const {
    data: changeRequestReasons = [],
    isLoading: isLoadingReasons,
    isError: isReasonsError,
    refetch: refetchReasons,
  } = useQuery({
    queryKey: ['editor-overview-cr-reasons', workspaceId, resolvedUserId],
    queryFn: () => getChangeRequestReasons(workspaceId, resolvedUserId),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });

  // Map progress theo seriesId
  const progressBySeriesId = useMemo(() => {
    const map = new Map<string, any>();
    assignedSeries.forEach((s, idx) => {
      const q = progressQueries[idx];
      if (q?.data) {
        map.set(s.id, q.data);
      }
    });
    return map;
  }, [assignedSeries, progressQueries]);

  // Breakdown các loại mục chờ duyệt cho dòng phụ KPI 1
  const kindSummary = useMemo(() => {
    const parts: string[] = [];
    const cb = editorQueue.countsByKind;
    if (cb.bible > 0) parts.push(`${cb.bible} Bible`);
    if (cb.script > 0) parts.push(`${cb.script} kịch bản`);
    if (cb.layout > 0) parts.push(`${cb.layout} bố cục`);
    if (cb.page > 0) parts.push(`${cb.page} đợt trang`);
    if (cb.resubmitted > 0) parts.push(`${cb.resubmitted} nộp lại`);
    if (cb.dispute > 0) parts.push(`${cb.dispute} tranh luận`);
    if (cb.translation > 0) parts.push(`${cb.translation} bản dịch`);

    if (parts.length === 0) {
      return t('editorOverview.allHandled', 'Đã xử lý hết');
    }
    return parts.join(' · ');
  }, [editorQueue.countsByKind, t]);

  // Format dữ liệu biểu đồ xử lý theo ngày (7 ngày)
  const chartData: StackedBarDatum[] = useMemo(() => {
    const localeStr = lang === 'vi' ? 'vi-VN' : 'en-US';
    return editorQueue.processedByDay.map((d) => {
      let label = d.date;
      try {
        const dateObj = new Date(d.date);
        label = new Intl.DateTimeFormat(localeStr, { weekday: 'short' }).format(dateObj);
      } catch {
        // fallback
      }
      return {
        label,
        values: {
          approved: d.approved,
          changesRequested: d.changesRequested,
        },
        total: d.approved + d.changesRequested,
      };
    });
  }, [editorQueue.processedByDay, lang]);

  const totalProcessed7Days = useMemo(() => {
    return editorQueue.processedByDay.reduce(
      (acc, d) => acc + (d.approved || 0) + (d.changesRequested || 0),
      0,
    );
  }, [editorQueue.processedByDay]);

  const chartSeries: StackedBarSeries[] = useMemo(
    () => [
      { key: 'approved', label: t('editorOverview.approved', 'Đã duyệt'), tone: 'ok' },
      {
        key: 'changesRequested',
        label: t('editorOverview.changesRequested', 'Yêu cầu sửa'),
        tone: 'bad',
      },
    ],
    [t],
  );

  // Lý do yêu cầu sửa (HBarList)
  const reasonItems: HBarItem[] = useMemo(() => {
    return changeRequestReasons.map((r) => ({
      label: r.label,
      value: r.value,
      countText: `${r.value}`,
      tone: 'bad',
    }));
  }, [changeRequestReasons]);

  const totalReasonCount = useMemo(() => {
    return changeRequestReasons.reduce((acc, r) => acc + (r.value || 0), 0);
  }, [changeRequestReasons]);

  // Nút mở hàng chờ duyệt
  const reviewQueueHref = `/workspaces/${encodeURIComponent(workspaceId)}/review-queue`;

  return (
    <div
      className='space-y-4 max-w-7xl mx-auto px-4 py-5 text-stone-900'
      data-testid='editor-studio-overview'
    >
      {/* 1. Header chào mừng & hành động */}
      <PageHeader
        title={t('editorOverview.greeting', { name: resolvedUserName }, 'Chào {name}')}
        description={
          <span>
            {t(
              'editorOverview.pendingSubtitle',
              { count: editorQueue.queue.length },
              'Hôm nay có {count} mục cần bạn xem',
            )}
          </span>
        }
        actions={
          <Link
            to={reviewQueueHref}
            className='inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors bg-[#EA580C] text-white shadow-soft-sm hover:bg-[#C2410C] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[#EA580C] min-h-9 px-4 py-1.5 text-sm cursor-pointer'
            data-testid='open-review-queue-btn'
          >
            {t('editorOverview.openQueue', 'Mở hàng chờ duyệt')}
          </Link>
        }
      />

      {/* 2. Lỗi nguồn hàng đợi nếu có */}
      {editorQueue.isError && (
        <Alert
          tone='danger'
          title={t('editorOverview.loadQueueErrorTitle', 'Lỗi tải hàng đợi')}
          action={
            <Button size='sm' variant='secondary' onClick={() => editorQueue.refetch()}>
              {t('common.retry', 'Thử lại')}
            </Button>
          }
        >
          {t(
            'editorOverview.loadQueueErrorDesc',
            'Không thể nạp dữ liệu duyệt bài. Vui lòng thử lại.',
          )}
        </Alert>
      )}

      {/* 3. KPI Row 4 cột (tự dồn khi ẩn tranh luận hoặc avgReviewHours null) */}
      {editorQueue.isLoading ? (
        <div className='grid grid-cols-4 max-md:grid-cols-2 gap-3.5'>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className='h-24 rounded-xl' />
          ))}
        </div>
      ) : (
        <KpiRow data-testid='overview-kpi-row'>
          {/* KPI 1: Chờ bạn duyệt */}
          <KpiCard
            label={t('editorOverview.kpi.waitingReview', 'Chờ bạn duyệt')}
            value={editorQueue.queue.length}
            subLine={kindSummary}
            data-testid='kpi-waiting-review'
          />

          {/* KPI 2: Yêu cầu sửa đang mở */}
          <KpiCard
            label={t('editorOverview.kpi.openChangeRequests', 'Yêu cầu sửa đang mở')}
            value={editorQueue.openChangeRequests}
            subLine={t(
              'editorOverview.kpi.resubmittedNote',
              { count: editorQueue.resubmittedCount },
              '{count} đã nộp lại chờ bạn xem',
            )}
            data-testid='kpi-open-cr'
          />

          {/* KPI 3: Đang tranh luận (Ẩn khi null - chưa có C2b) */}
          {editorQueue.disputedCount !== null && (
            <KpiCard
              label={t('editorOverview.kpi.disputed', 'Đang tranh luận')}
              value={editorQueue.disputedCount}
              subLine={
                editorQueue.disputedCount > 0
                  ? t('editorOverview.kpi.needDecision', 'Cần bạn quyết định')
                  : t('editorOverview.kpi.none', 'Không có')
              }
              subLineTone={editorQueue.disputedCount > 0 ? 'bad' : 'muted'}
              data-testid='kpi-disputed'
            />
          )}

          {/* KPI 4: Thời gian duyệt TB (Ẩn khi null) */}
          {editorQueue.avgReviewHours !== null && (
            <KpiCard
              label={t('editorOverview.kpi.avgReviewHours', 'Thời gian duyệt TB')}
              value={`${new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
                maximumFractionDigits: 1,
              }).format(editorQueue.avgReviewHours)} giờ`}
              subLine={
                editorQueue.avgReviewHoursPrevWeek !== null
                  ? editorQueue.avgReviewHours < editorQueue.avgReviewHoursPrevWeek
                    ? t('editorOverview.kpi.fasterThanLastWeek', 'Nhanh hơn tuần trước')
                    : editorQueue.avgReviewHours > editorQueue.avgReviewHoursPrevWeek
                      ? t('editorOverview.kpi.slowerThanLastWeek', 'Chậm hơn tuần trước')
                      : t('editorOverview.kpi.sameAsLastWeek', 'Bằng tuần trước')
                  : t('editorOverview.kpi.sevenDaysAvg', '7 ngày qua')
              }
              subLineTone={
                editorQueue.avgReviewHoursPrevWeek !== null
                  ? editorQueue.avgReviewHours < editorQueue.avgReviewHoursPrevWeek
                    ? 'ok'
                    : editorQueue.avgReviewHours > editorQueue.avgReviewHoursPrevWeek
                      ? 'bad'
                      : 'muted'
                  : 'muted'
              }
              data-testid='kpi-avg-hours'
            />
          )}
        </KpiRow>
      )}

      {/* 4. Lưới 2 cột: Làm ngay & Tình trạng việc theo series */}
      <div className='grid grid-cols-2 max-lg:grid-cols-1 gap-3.5 mt-3.5'>
        {/* Panel 1: Làm ngay */}
        <Panel
          title={t('editorOverview.doNow', 'Làm ngay')}
          note={t('editorOverview.doNowSubtitle', 'chờ lâu nhất trước')}
          data-testid='panel-do-now'
        >
          {editorQueue.isLoading ? (
            <div className='space-y-3 py-2'>
              <Skeleton className='h-12 w-full rounded-lg' />
              <Skeleton className='h-12 w-full rounded-lg' />
              <Skeleton className='h-12 w-full rounded-lg' />
            </div>
          ) : editorQueue.queue.length === 0 ? (
            <div className='py-8 text-center text-xs text-stone-400'>
              {t('editorOverview.emptyQueue', 'Không còn mục nào cần duyệt.')}
            </div>
          ) : (
            <div className='space-y-2' data-testid='do-now-list'>
              {editorQueue.queue.slice(0, 6).map((item, idx) => {
                const kindToken = editorQueueKindTokens[item.kind] ?? editorQueueKindTokens.Page;
                const desc = describeQueueItem(item, t as any);
                const targetHref = targetToHref(item.target, workspaceId, item.seriesId);

                return (
                  <div
                    key={item.id ?? `do-now-${idx}`}
                    className='flex items-center justify-between gap-3 p-2.5 rounded-lg border border-stone-200/80 bg-white hover:border-stone-300 transition-colors'
                    data-testid={`do-now-item-${idx}`}
                  >
                    <div className='flex items-center gap-2.5 min-w-0'>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded text-xs font-semibold border shrink-0',
                          kindToken.chip,
                        )}
                      >
                        {t(kindToken.labelKey, kindToken.defaultLabel)}
                      </span>
                      <div className='min-w-0'>
                        <div className='text-xs font-bold text-stone-900 truncate'>
                          {desc.title}
                        </div>
                        <div className='text-xs text-stone-500 truncate'>
                          {item.seriesTitle ? `${item.seriesTitle} · ` : ''}
                          {desc.subtitle}
                        </div>
                      </div>
                    </div>
                    <WaitChip
                      since={item.waitingSince || new Date().toISOString()}
                      href={targetHref}
                      data-testid={`wait-chip-${idx}`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* Panel 2: Tình trạng việc theo series */}
        <Panel
          title={t('editorOverview.seriesStatus', 'Tình trạng việc theo series')}
          note={t('editorOverview.seriesStatusSubtitle', 'trang × công đoạn đang mở')}
          data-testid='panel-series-status'
        >
          {isLoadingSeries ? (
            <div className='space-y-3 py-2'>
              <Skeleton className='h-8 w-full rounded' />
              <Skeleton className='h-8 w-full rounded' />
            </div>
          ) : isSeriesError ? (
            <Alert
              tone='warning'
              title={t('editorOverview.loadSeriesErrorTitle', 'Lỗi tải danh sách series')}
              action={
                <Button size='sm' variant='secondary' onClick={() => refetchSeries()}>
                  {t('common.retry', 'Thử lại')}
                </Button>
              }
            >
              {t('editorOverview.loadSeriesErrorDesc', 'Không thể nạp tiến độ series.')}
            </Alert>
          ) : assignedSeries.length === 0 ? (
            <div className='py-8 text-center text-xs text-stone-400'>
              {t(
                'editorOverview.noAssignedSeries',
                'Bạn chưa được phân công làm Editor cho series nào.',
              )}
            </div>
          ) : (
            <div className='space-y-2.5'>
              {assignedSeries.map((s) => {
                const prog = progressBySeriesId.get(s.id);
                const chapters: any[] = prog?.chapters || [];
                // Lấy chương đang sản xuất hoặc chương active đầu tiên
                const prodChap =
                  chapters.find((c) => c.status === 'Production' || c.status === 'InReview') ||
                  chapters[0];

                const stages: any[] = prodChap?.stages || [];
                const stageCounts: StageCounts = {
                  done: stages.reduce((acc, st) => acc + (st.approved || 0), 0),
                  review: stages.reduce(
                    (acc, st) => acc + (st.inReview || 0) + (st.submitted || 0),
                    0,
                  ),
                  doing: stages.reduce((acc, st) => acc + (st.inProgress || 0), 0),
                  fix: stages.reduce((acc, st) => acc + (st.changesRequested || 0), 0),
                  todo: stages.reduce((acc, st) => acc + (st.notStarted || 0), 0),
                };

                const totalStages =
                  (stageCounts.done || 0) +
                  (stageCounts.review || 0) +
                  (stageCounts.doing || 0) +
                  (stageCounts.fix || 0) +
                  (stageCounts.todo || 0);

                if (totalStages === 0) {
                  return (
                    <div
                      key={s.id}
                      className='flex items-center justify-between py-1 text-xs text-stone-500'
                    >
                      <span className='font-medium text-stone-700 truncate'>{s.title}</span>
                      <span className='text-stone-400'>
                        {t('editorOverview.noActiveTasks', 'Chưa có việc')}
                      </span>
                    </div>
                  );
                }

                return (
                  <StageStackBar
                    key={s.id}
                    label={s.title}
                    stages={stageCounts}
                    data-testid={`series-progress-${s.id}`}
                  />
                );
              })}

              <StageLegend showDoneHint={true} />
            </div>
          )}
        </Panel>
      </div>

      {/* 5. Lưới 2 cột: Bạn đã xử lý theo ngày (7 ngày) & Lý do yêu cầu sửa (tháng này) */}
      {(totalProcessed7Days > 0 || totalReasonCount > 0) && (
        <div className='grid grid-cols-2 max-lg:grid-cols-1 gap-3.5 mt-3.5'>
          {/* Panel Xử lý theo ngày (Ẩn nếu tổng 7 ngày = 0) */}
          {totalProcessed7Days > 0 && (
            <Panel
              title={t('editorOverview.processedByDay', 'Bạn đã xử lý theo ngày')}
              note={t('editorOverview.processedByDaySubtitle', '7 ngày')}
              className={totalReasonCount === 0 ? 'col-span-2 max-lg:col-span-1' : ''}
              data-testid='panel-processed-by-day'
            >
              <StackedBarChart
                data={chartData}
                series={chartSeries}
                height={160}
                data-testid='processed-by-day-chart'
              />
            </Panel>
          )}

          {/* Panel Lý do yêu cầu sửa (Ẩn nếu chưa có C2a hoặc rỗng) */}
          {totalReasonCount > 0 && (
            <Panel
              title={t('editorOverview.reasons', 'Lý do yêu cầu sửa')}
              note={t('editorOverview.reasonsSubtitle', 'tháng này')}
              className={totalProcessed7Days === 0 ? 'col-span-2 max-lg:col-span-1' : ''}
              data-testid='panel-reasons'
            >
              {isLoadingReasons ? (
                <div className='space-y-2 py-2'>
                  <Skeleton className='h-6 w-full rounded' />
                  <Skeleton className='h-6 w-full rounded' />
                </div>
              ) : isReasonsError ? (
                <Alert
                  tone='warning'
                  title={t('editorOverview.loadReasonsErrorTitle', 'Lỗi tải lý do')}
                  action={
                    <Button size='sm' variant='secondary' onClick={() => refetchReasons()}>
                      {t('common.retry', 'Thử lại')}
                    </Button>
                  }
                >
                  {t('editorOverview.loadReasonsErrorDesc', 'Không thể nạp thống kê lý do.')}
                </Alert>
              ) : (
                <HBarList items={reasonItems} data-testid='reasons-bar-list' />
              )}
            </Panel>
          )}
        </div>
      )}

      {/* 6. Danh sách Series phụ trách duyệt */}
      <div className='mt-6 pt-2'>
        <h2 className='text-base font-bold text-stone-900 mb-3'>
          {t('editorOverview.seriesSectionTitle', 'Series bạn phụ trách duyệt')}{' '}
          <span className='font-normal text-stone-500 text-xs'>
            ·{' '}
            {t('editorOverview.seriesSectionSubtitle', 'chọn để mở tài nguyên và sản xuất chương')}
          </span>
        </h2>

        {isLoadingSeries ? (
          <div className='grid grid-cols-3 max-lg:grid-cols-1 gap-3.5'>
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className='h-48 rounded-xl' />
            ))}
          </div>
        ) : assignedSeries.length === 0 ? (
          <div className='py-8 text-center text-xs text-stone-400 bg-white rounded-xl border border-stone-200/80 p-6'>
            {t(
              'editorOverview.noAssignedSeries',
              'Bạn chưa được phân công làm Editor cho series nào.',
            )}
          </div>
        ) : (
          <div
            className='grid grid-cols-3 max-lg:grid-cols-1 gap-3.5'
            data-testid='editor-series-grid'
          >
            {assignedSeries.map((s) => {
              const waitingCount = editorQueue.countsBySeries[s.id] ?? 0;
              const prog = progressBySeriesId.get(s.id);
              const chapters: any[] = prog?.chapters || [];
              const activeChapters = chapters.filter(
                (c) => c.status !== 'Published' && c.status !== 'Completed',
              );
              // Chương đang sản xuất đầu tiên
              const currentChap =
                activeChapters.find((c) => c.status === 'Production' || c.status === 'InReview') ||
                activeChapters[0];

              const seriesColor = (s as any).color || '#ea580c';
              const seriesOverviewUrl = `/workspaces/${encodeURIComponent(workspaceId)}/series/${encodeURIComponent(s.id)}`;
              const coverUrl = s.coverUrl || (s as any).coverImageUrl;

              return (
                <Link
                  key={s.id}
                  to={seriesOverviewUrl}
                  className='block p-4 rounded-xl border border-stone-200/80 bg-white hover:border-stone-400 hover:shadow-xs transition-all cursor-pointer group text-stone-900 focus-visible:outline-2 focus-visible:outline-orange-500'
                  data-testid={`editor-series-card-${s.id}`}
                >
                  {/* Bìa series */}
                  {coverUrl ? (
                    <div className='h-20 w-full rounded-lg overflow-hidden mb-3 bg-stone-100'>
                      <AuthenticatedImage
                        src={coverUrl}
                        alt={s.title}
                        className='w-full h-full object-cover group-hover:scale-102 transition-transform'
                      />
                    </div>
                  ) : (
                    <div
                      className='h-20 w-full rounded-lg mb-3 flex items-center justify-center font-bold text-sm tracking-wide'
                      style={{
                        background: `linear-gradient(135deg, ${seriesColor}22, ${seriesColor}44)`,
                        color: seriesColor,
                      }}
                    >
                      {s.title}
                    </div>
                  )}

                  {/* Tên series & Badge Chờ bạn */}
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-bold text-sm text-stone-900 truncate'>{s.title}</span>
                    {waitingCount > 0 ? (
                      <span className='px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0'>
                        {t('editorOverview.waitingYou', { count: waitingCount }, 'Chờ bạn {count}')}
                      </span>
                    ) : (
                      <span className='px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0'>
                        {t('editorOverview.allHandled', 'Đã xử lý hết')}
                      </span>
                    )}
                  </div>

                  {/* Các chương đang làm */}
                  {activeChapters.length > 0 && (
                    <div className='flex flex-wrap gap-1.5 mt-2.5'>
                      {activeChapters.slice(0, 3).map((c) => (
                        <PhasePill
                          key={c.chapterId}
                          chapterStatus={c.status}
                          variant='short'
                          className='text-xs'
                        />
                      ))}
                    </div>
                  )}

                  {/* Thanh 3 giai đoạn của chương đang SX */}
                  {currentChap && (
                    <div className='mt-3 pt-2.5 border-t border-stone-100'>
                      <PhaseBar
                        phases={[
                          currentChap.status === 'Draft' || currentChap.status === 'ScriptInReview'
                            ? Math.min(100, (currentChap.percentComplete || 0) * 2)
                            : 100,
                          currentChap.status === 'Production'
                            ? currentChap.percentComplete || 40
                            : currentChap.status === 'PostProduction' ||
                                currentChap.status === 'Completed'
                              ? 100
                              : 0,
                          currentChap.status === 'PostProduction'
                            ? currentChap.percentComplete || 30
                            : 0,
                        ]}
                      />
                      <div className='flex items-center justify-between text-xs text-stone-500 mt-1.5'>
                        <span>{`Ch.${currentChap.chapterNumber || ''}`}</span>
                        {currentChap.targetReleaseDate && (
                          <span>
                            {t(
                              'editorOverview.due',
                              { date: currentChap.targetReleaseDate },
                              'Hạn {date}',
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default EditorStudioOverview;
