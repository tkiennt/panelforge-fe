import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ClipboardList, Languages } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { panelService } from '@/services/panel.service';
import { seriesService } from '@/services/series.service';
import { bibleService } from '@/services/bible.service';
import { EDITION_STEP_TONE } from '@/shared/features/language-edition/editionFlow';
import {
  filterTodos,
  matchesTodoKpi,
  MY_TODO_KPIS,
  upcomingTodos,
  type MyTodo,
  type MyTodoKpi,
} from '@/shared/lib/myTodos';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import { Badge, Card, OverviewLayout, PageHeader, Panel } from '@/shared/ui';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { PersonalWorkStats } from '@/shared/features/my-todos/PersonalWorkStats';
import { MyTodoKpiRow } from '@/shared/features/my-todos/MyTodoKpiRow';
import { UpcomingDeadlines } from '@/shared/features/my-todos/UpcomingDeadlines';
import { FocusTaskCard, MyWorkBoard, MyWorkProgress } from '@/shared/features/my-todos/MyWorkParts';
import { pickFocusTodo, todoProgress } from '@/shared/features/my-todos/myWorkBoard';
import { MyStudiosPanel } from '@/shared/features/my-todos/MyStudiosPanel';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { summarizeStudios } from '@/shared/features/my-todos/mySeriesSummary';
import { BibleArtistAssignments } from '@/shared/features/series-bible/BibleArtistAssignments';

interface MyWorkHubViewProps {
  /** Mở trong một studio: chỉ việc của studio này. Bỏ trống ở cấp 1 (mọi studio). */
  workspaceId?: string;
}

const isKpi = (value: string | null): value is MyTodoKpi =>
  MY_TODO_KPIS.includes(value as MyTodoKpi);

/**
 * CTR-03 cấp 1 (plan 17 §3.2): Bàn việc xuyên mọi studio, dùng cùng dữ liệu việc với sidebar.
 * Trong một studio (`workspaceId`) chỉ còn KPI, danh sách và hạn.
 */
export const MyWorkHubView: React.FC<MyWorkHubViewProps> = ({ workspaceId }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const accountLevel = !workspaceId;
  const studioFilter = workspaceId ?? searchParams.get('studio') ?? '';
  const roleFilter = searchParams.get('role') ?? '';
  const workKind = searchParams.get('kind') ?? 'all';
  const kpiParam = searchParams.get('bucket');
  const kpi = isKpi(kpiParam) ? kpiParam : null;
  const [panelNumberById, setPanelNumberById] = useState<Record<string, number>>({});

  const setParam = (key: string, value: string | null) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const { todos: allTodos, workQuery, editionQuery, isLoading: loading, isError } = useMyTodos();
  const seriesQuery = useQuery({
    queryKey: ['me', 'series', workspaceId ?? null],
    queryFn: () =>
      workspaceId ? seriesService.getMySeries(workspaceId) : seriesService.getMySeries(),
    staleTime: 60 * 1000,
  });
  const artistSeriesById = new Map(
    (seriesQuery.data ?? [])
      .filter((series) => series.myRole.toUpperCase() === 'ARTIST')
      .map((series) => [series.seriesId, series]),
  );
  const artistSeries = [...artistSeriesById.values()].filter(
    (series) => !studioFilter || series.workspaceId === studioFilter,
  );
  const showBibleTab = artistSeriesById.size > 0;
  const isBibleTab = workKind === 'bible' && showBibleTab;
  const bibleQueries = useQueries({
    queries: artistSeries.map((series) => ({
      queryKey: ['bible-design-queue', series.seriesId, 'assigned'],
      queryFn: () =>
        bibleService.getBibleDesignQueue(series.seriesId, {
          includeCompleted: true,
          assignedToMe: true,
        }),
      enabled: isBibleTab,
      refetchInterval: 30_000,
    })),
  });
  const bibleAssignments = artistSeries.flatMap((series, index) =>
    (bibleQueries[index]?.data ?? []).map((item) => ({
      item,
      workspaceId: series.workspaceId,
      seriesId: series.seriesId,
      seriesTitle: series.title,
    })),
  );
  const refetchBible = () => {
    void Promise.all(bibleQueries.map((query) => query.refetch()));
  };

  const studios = useMemo(() => workQuery.data ?? [], [workQuery.data]);
  const scoped = useMemo(
    () =>
      filterTodos(allTodos, { workspaceId: studioFilter || undefined, role: roleFilter }).filter(
        (todo) => workKind !== 'chapter' || todo.kind !== 'bible',
      ),
    [allTodos, studioFilter, roleFilter, workKind],
  );
  const shown = useMemo(
    () => (kpi ? scoped.filter((todo) => matchesTodoKpi(todo, kpi)) : scoped),
    [scoped, kpi],
  );
  const roles = useMemo(() => [...new Set(allTodos.map((i) => i.role))].sort(), [allTodos]);
  const roleScoped = useMemo(
    () => filterTodos(allTodos, { role: roleFilter }),
    [allTodos, roleFilter],
  );
  const editionTodos = shown.filter((todo) => todo.kind === 'edition');
  const standardTodos = shown.filter((todo) => todo.kind !== 'edition');
  const studioSummaries = useMemo(
    () => summarizeStudios(seriesQuery.data ?? [], allTodos),
    [seriesQuery.data, allTodos],
  );
  const multiStudio = accountLevel && studios.length >= 2;

  // TASK-381.4: số Panel bị gắn cờ cần sửa trên từng dòng việc
  useEffect(() => {
    if (typeof panelService?.getPanelsByPage !== 'function') return;
    const pageIds = Array.from(
      new Set(allTodos.flatMap((i) => i.flaggedTargets.map((ft) => ft.pageId))),
    );
    if (pageIds.length === 0) return;
    let alive = true;
    Promise.all(pageIds.map((pid) => panelService.getPanelsByPage(pid).catch(() => []))).then(
      (lists) => {
        if (!alive) return;
        const map: Record<string, number> = {};
        for (const panels of lists) {
          panels.forEach((p, idx) => {
            if (p?.id) map[p.id] = p.panelNumber || p.readingOrder || idx + 1;
          });
        }
        if (Object.keys(map).length > 0) setPanelNumberById((prev) => ({ ...prev, ...map }));
      },
    );
    return () => {
      alive = false;
    };
  }, [allTodos]);

  const flaggedBadge = (item: MyTodo) => {
    if (item.flaggedTargets.length === 0) return null;
    const flaggedIds = item.flaggedTargets.flatMap((ft) => ft.panelIds);
    const nums = Array.from(
      new Set(
        flaggedIds
          .map((pid) => panelNumberById[pid])
          .filter((n): n is number => Number.isFinite(n)),
      ),
    ).sort((a, b) => a - b);
    return (
      <Badge tone='danger' size='sm' data-testid={`my-work-flagged-panels-${item.key}`}>
        {nums.length > 0
          ? t('workspace.myWorkHub.flaggedPanels', { panels: nums.join(', ') })
          : t('workspace.myWorkHub.flaggedPanelsCount', { count: flaggedIds.length })}
      </Badge>
    );
  };

  // Trong một studio cột phải chỉ có hạn: không có hạn thì danh sách chiếm hết bề ngang.
  const hasAside =
    accountLevel || workQuery.isLoading || scoped.length > 0 || upcomingTodos(scoped).length > 0;
  const viewMode = searchParams.get('view') === 'board' ? 'board' : 'list';
  const progress = useMemo(() => todoProgress(scoped), [scoped]);
  const focusTodo = useMemo(() => pickFocusTodo(scoped), [scoped]);
  const selectClass =
    'h-8 rounded-lg border border-studio-line-control bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]';

  return (
    <OverviewLayout
      className='mx-auto w-full max-w-[1440px]'
      header={
        <PageHeader
          icon={<ClipboardList className='h-5 w-5' aria-hidden='true' />}
          title={t('workspace.myWorkHub.title')}
          description={
            loading || isError
              ? t('workspace.myWorkHub.description')
              : t('workspace.myWorkHub.needsYou', { count: scoped.length })
          }
        />
      }
      turn={
        <>
          {(multiStudio || roles.length >= 2) && (
            <div className='flex flex-wrap items-center gap-2'>
              {multiStudio && (
                <SegTabs
                  aria-label={t('workspace.myWorkHub.filterStudio')}
                  value={studioFilter}
                  onChange={(id) => setParam('studio', id || null)}
                  items={[
                    {
                      id: '',
                      label: t('workspace.myWorkHub.allStudios'),
                      count: roleScoped.length,
                    },
                    ...studios.map((s) => ({
                      id: s.workspaceId,
                      label: s.workspaceName,
                      count: roleScoped.filter((i) => i.workspaceId === s.workspaceId).length,
                    })),
                  ]}
                />
              )}
              {!isBibleTab && roles.length >= 2 && (
                <select
                  aria-label={t('workspace.myWorkHub.filterRole')}
                  value={roleFilter}
                  onChange={(e) => setParam('role', e.target.value || null)}
                  className={`${selectClass} ml-auto`}
                >
                  <option value=''>{t('workspace.myWorkHub.allRoles')}</option>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {workRoleLabel(r, lang)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {showBibleTab && (
            <SegTabs
              aria-label={t('bible.productionBoard.workTypes')}
              value={workKind}
              onChange={(id) => setParam('kind', id === 'all' ? null : id)}
              items={[
                { id: 'all', label: t('bible.productionBoard.allWork') },
                { id: 'bible', label: t('bible.productionBoard.bibleTab') },
                { id: 'chapter', label: t('bible.productionBoard.chapterWork') },
              ]}
            />
          )}
          {!isBibleTab && !isError && (
            <MyTodoKpiRow
              todos={scoped}
              active={kpi}
              loading={loading}
              onChange={(next) => setParam('bucket', next)}
            />
          )}
          {!isBibleTab && !isError && <MyWorkProgress {...progress} loading={loading} />}
          {!isBibleTab && !isError && !loading && <PersonalWorkStats todos={shown} />}
        </>
      }
      main={
        isBibleTab ? (
          <Panel
            icon={ClipboardList}
            title={t('bible.productionBoard.bibleTab')}
            count={bibleAssignments.length}
          >
            {bibleQueries.some((query) => query.isError) && (
              <BlockError
                testId='my-bible-work-error'
                message={t('production.scriptBible.bibleError')}
                onRetry={refetchBible}
              />
            )}
            {bibleQueries.some((query) => query.isLoading) ? (
              <p role='status'>{t('workspace.myWorkHub.loading')}</p>
            ) : (
              <BibleArtistAssignments assignments={bibleAssignments} onChanged={refetchBible} />
            )}
          </Panel>
        ) : (
          <>
            {viewMode === 'list' &&
              (editionTodos.length > 0 ||
                (editionQuery.isError && (!roleFilter || roleFilter === 'LETTERER'))) && (
                <Panel
                  icon={Languages}
                  title={t('production.translationEdition.myTasksTitle')}
                  count={editionQuery.isError ? undefined : editionTodos.length}
                  emphasis={editionTodos.length > 0 ? 'attention' : 'default'}
                  data-testid='my-translation-tasks'
                >
                  {editionQuery.isError ? (
                    <BlockError
                      testId='edition-tasks-error'
                      message={
                        (editionQuery.error as Error)?.message ||
                        t('workspace.myWorkHub.editionLoadError')
                      }
                      onRetry={() => void editionQuery.refetch()}
                    />
                  ) : (
                    <ul className='space-y-2'>
                      {editionTodos.map((todo) => {
                        const task = todo.edition!;
                        const studioName = multiStudio ? todo.workspaceName : undefined;
                        return (
                          <li key={task.editionId}>
                            <Card
                              as='article'
                              interactive
                              role='link'
                              tabIndex={0}
                              onClick={() => navigate(todo.href)}
                              onKeyDown={(e) =>
                                e.key === 'Enter' &&
                                !e.nativeEvent.isComposing &&
                                navigate(todo.href)
                              }
                              className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 cursor-pointer'
                              data-testid={`my-translation-task-${task.editionId}`}
                            >
                              <div className='min-w-0 flex-1'>
                                <p className='truncate text-sm font-bold text-studio-ink'>
                                  {task.seriesTitle} ·{' '}
                                  {t('workspace.myWorkHub.chapter', { n: task.chapterNumber })}
                                  {task.chapterTitle ? `: ${task.chapterTitle}` : ''}
                                </p>
                                <p className='text-xs text-studio-ink-subtle'>
                                  {studioName ? `${studioName} · ` : ''}
                                  {task.originalLanguage.toUpperCase()} →{' '}
                                  {task.languageCode.toUpperCase()} ·{' '}
                                  {t('production.translationEdition.pageCount', {
                                    n: task.pageCount,
                                  })}
                                  {task.myPageNumbers.length > 0
                                    ? ` · ${t('production.lettererLoc.myPages', {
                                        pages: formatPageRanges(task.myPageNumbers, ''),
                                      })}`
                                    : ''}
                                  {task.lastReviewComment && task.status === 'Draft'
                                    ? ` · ${t('production.translationEdition.lastReview', {
                                        comment: task.lastReviewComment,
                                      })}`
                                    : ''}
                                </p>
                              </div>
                              {task.isSourceOutdated && (
                                <Badge tone='warning'>
                                  {t('production.translationEdition.sourceOutdatedShort')}
                                </Badge>
                              )}
                              <Badge tone={EDITION_STEP_TONE[task.status]}>
                                {t(`production.translationEdition.step.${task.status}`)}
                              </Badge>
                            </Card>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Panel>
              )}

            <Panel
              icon={ClipboardList}
              title={t('workspace.myWorkHub.todoTitle')}
              count={loading || workQuery.isError ? undefined : standardTodos.length}
              emphasis={standardTodos.length > 0 ? 'attention' : 'default'}
              actions={
                <SegTabs
                  aria-label={t('workspace.myTodos.view.label')}
                  value={viewMode}
                  onChange={(id) => setParam('view', id === 'board' ? 'board' : null)}
                  items={[
                    { id: 'list', label: t('workspace.myTodos.view.list') },
                    { id: 'board', label: t('workspace.myTodos.view.board') },
                  ]}
                  data-testid='my-work-view'
                />
              }
              data-testid='my-work-list'
            >
              {workQuery.isError ? (
                <BlockError
                  message={workQuery.error?.message || t('workspace.myWorkHub.loadError')}
                  onRetry={() => void workQuery.refetch()}
                  testId='my-work-load-error'
                />
              ) : loading ? (
                <p className='text-xs text-studio-ink-subtle' role='status'>
                  {t('workspace.myWorkHub.loading')}
                </p>
              ) : viewMode === 'board' ? (
                <MyWorkBoard todos={shown} showStudio={multiStudio} />
              ) : standardTodos.length > 0 || editionTodos.length === 0 ? (
                <MyTodoList
                  todos={standardTodos}
                  compactEmpty
                  showStudio={multiStudio}
                  renderExtra={flaggedBadge}
                  emptyTitle={
                    kpi ? t('workspace.myWorkHub.emptyFiltered') : t('workspace.myWorkHub.empty')
                  }
                />
              ) : null}
            </Panel>
          </>
        )
      }
      aside={
        hasAside && !isBibleTab ? (
          <>
            <FocusTaskCard todo={focusTodo} loading={loading} />
            <UpcomingDeadlines
              todos={scoped}
              days={14}
              limit={6}
              showStrip
              showStudio={multiStudio}
              loading={loading}
              title={t('workspace.myWorkHub.next14Days')}
            />
            {accountLevel && (
              <MyStudiosPanel
                studios={studioSummaries}
                loading={seriesQuery.isLoading || loading}
                error={seriesQuery.isError ? t('workspace.myWorkHub.studiosLoadError') : null}
                onRetry={() => void seriesQuery.refetch()}
              />
            )}
          </>
        ) : undefined
      }
    />
  );
};
