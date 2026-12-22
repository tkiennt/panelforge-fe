import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ClipboardList, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { panelService } from '@/services/panel.service';
import { seriesService } from '@/services/series.service';
import { bibleService } from '@/services/bible.service';
import {
  countTodoStates,
  filterTodos,
  MY_TODO_STATES,
  todoState,
  type MyTodo,
  type MyTodoDueGroup,
  type MyTodoState,
} from '@/shared/lib/myTodos';
import { formatWorkDeadline, workRoleLabel } from '@/shared/lib/workDisplay';
import { Badge, OverviewLayout, Panel } from '@/shared/ui';
import { cn } from '@/lib/utils';
import { workspaceService } from '@/services/workspace.service';
import { normalizeWorkspaceRole } from '@/types/auth';
import { isPersonalWorkspace } from '@/types/workspace';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { MyTodoStateTabs } from '@/shared/features/my-todos/MyTodoStateTabs';
import { MY_DUE_GROUPS, MyDueSummary, localDayKey } from '@/shared/features/my-todos/MyDueSummary';
import { MyWorkBoard } from '@/shared/features/my-todos/MyWorkParts';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { WriterSeriesSection } from '@/shared/features/my-todos/WriterSeriesSection';
import { MyStudiosPanel } from '@/shared/features/my-todos/MyStudiosPanel';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { summarizeStudios } from '@/shared/features/my-todos/mySeriesSummary';
import { BibleArtistAssignments } from '@/shared/features/series-bible/BibleArtistAssignments';

interface MyWorkHubViewProps {
  /** Mở trong một studio: chỉ việc của studio này. Bỏ trống ở cấp 1 (mọi studio). */
  workspaceId?: string;
}

const isState = (value: string | null): value is MyTodoState =>
  MY_TODO_STATES.includes(value as MyTodoState);

/** Link cũ `?bucket=` từ Tổng quan studio: đổi ô KPI sang tab trạng thái; "quá hạn" là nhóm của danh sách. */
const LEGACY_BUCKET: Record<string, MyTodoState> = {
  rework: 'rework',
  inProgress: 'inProgress',
  startable: 'ready',
};

/**
 * CTR-03 cấp 1 (plan 17 §3.2): Bàn việc xuyên mọi studio, dùng cùng dữ liệu việc với sidebar.
 * Trong một studio (`workspaceId`) chỉ còn KPI, danh sách và hạn.
 */
export const MyWorkHubView: React.FC<MyWorkHubViewProps> = ({ workspaceId }) => {
  const { t, lang } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const accountLevel = !workspaceId;
  const studioFilter = workspaceId ?? searchParams.get('studio') ?? '';
  const roleFilter = searchParams.get('role') ?? '';
  const workKind = searchParams.get('kind') ?? 'all';
  const stateParam =
    searchParams.get('state') ?? LEGACY_BUCKET[searchParams.get('bucket') ?? ''] ?? null;
  const stateFilter = isState(stateParam) ? stateParam : null;
  const dueParam = searchParams.get('due');
  const dueFilter = MY_DUE_GROUPS.includes(dueParam as MyTodoDueGroup)
    ? (dueParam as MyTodoDueGroup)
    : null;
  const dayParam = searchParams.get('day');
  const dayFilter = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : null;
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
  const setFilters = (values: Record<string, string | null>) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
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
  const { data: myWorkspaces = [] } = useQuery({
    queryKey: ['workspaces', 'mine'],
    queryFn: () => workspaceService.getMyWorkspaces(),
    enabled: accountLevel,
    staleTime: 60 * 1000,
  });
  const personalWorkspace = myWorkspaces.find(isPersonalWorkspace);
  const isWriter =
    Boolean(personalWorkspace) ||
    myWorkspaces.some((ws) => normalizeWorkspaceRole(ws.currentUserRole) === 'WRITER') ||
    (seriesQuery.data ?? []).some((series) => series.myRole.toUpperCase() === 'WRITER');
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
      workspaceName: series.workspaceName,
      seriesId: series.seriesId,
      seriesTitle: series.title,
    })),
  );
  const refetchBible = () => {
    void Promise.all(bibleQueries.map((query) => query.refetch()));
  };

  const scoped = useMemo(
    () =>
      filterTodos(allTodos, { workspaceId: studioFilter || undefined, role: roleFilter }).filter(
        (todo) => workKind !== 'chapter' || todo.kind !== 'bible',
      ),
    [allTodos, studioFilter, roleFilter, workKind],
  );
  const dueScoped = useMemo(
    () =>
      scoped.filter(
        (todo) =>
          (!dueFilter || todo.dueGroup === dueFilter) &&
          (!dayFilter || (todo.dueDate != null && localDayKey(todo.dueDate) === dayFilter)),
      ),
    [scoped, dueFilter, dayFilter],
  );
  const shown = useMemo(
    () => (stateFilter ? dueScoped.filter((todo) => todoState(todo) === stateFilter) : dueScoped),
    [dueScoped, stateFilter],
  );
  const roles = useMemo(() => [...new Set(allTodos.map((i) => i.role))].sort(), [allTodos]);
  const roleScoped = useMemo(
    () => filterTodos(allTodos, { role: roleFilter }),
    [allTodos, roleFilter],
  );
  const studioSummaries = useMemo(
    () => summarizeStudios(seriesQuery.data ?? [], allTodos),
    [seriesQuery.data, allTodos],
  );
  // Tổng quan xuyên studio: mỗi việc ghi rõ studio nguồn, trừ khi đang lọc một studio.
  const showStudio = accountLevel && !studioFilter;
  const selectedStudio = studioSummaries.find((s) => s.workspaceId === studioFilter);
  const selectedStudioName = selectedStudio?.workspaceName;
  const onlyRole = selectedStudio?.roles.length === 1 ? selectedStudio.roles[0] : null;
  const responsibleWork = onlyRole
    ? t(`workspace.myWorkHub.responsibleWork.${onlyRole.role.toUpperCase()}`, undefined, '')
    : '';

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

  const viewMode = searchParams.get('view') === 'board' ? 'board' : 'list';
  // Id studio lạ trong link cũ: vẫn hiện danh sách studio để người dùng bỏ lọc.
  const showStudios =
    accountLevel &&
    !selectedStudio &&
    (seriesQuery.isLoading || loading || seriesQuery.isError || studioSummaries.length > 0);
  const deadlineFilterLabel = dayFilter
    ? formatWorkDeadline(`${dayFilter}T12:00:00`, lang)
    : dueFilter
      ? t(`workspace.myTodos.group.${dueFilter}`)
      : null;
  const hasAside = showStudios || (!loading && scoped.length > 0);
  const stateCounts = countTodoStates(dueScoped);
  const focusKey = stateFilter || dueFilter ? null : (pickFocusTodo(shown)?.key ?? null);
  const selectClass =
    'h-8 rounded-lg border border-studio-line-control bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]';

  const viewButton = (id: 'list' | 'board') => (
    <button
      type='button'
      aria-pressed={viewMode === id}
      onClick={() => setParam('view', id === 'board' ? 'board' : null)}
      className={cn(
        'focus-ring min-h-11 cursor-pointer px-3 text-sm transition-colors',
        viewMode === id
          ? 'font-bold text-studio-accent-text'
          : 'font-medium text-studio-ink-muted hover:text-studio-ink',
      )}
    >
      {t(`workspace.myTodos.view.${id}`)}
    </button>
  );

  return (
    <div className='min-h-full bg-studio-paper-pure'>
      <OverviewLayout
        className='mx-auto w-full max-w-[1440px]'
        header={
          <div>
            {accountLevel && studioFilter && (
              <Link
                to='/my-work'
                className='focus-ring mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-studio-accent-text hover:underline lg:hidden'
              >
                <ArrowLeft className='size-4' aria-hidden='true' />
                {t('workspace.myWorkHub.allStudios')}
              </Link>
            )}
            <div className='flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
              <div className='min-w-0'>
                <h1 className='text-3xl font-bold tracking-tight text-studio-ink'>
                  {selectedStudioName
                    ? t('workspace.myWorkHub.titleStudio', { name: selectedStudioName })
                    : t('workspace.myWorkHub.title')}
                </h1>
                <p className='mt-1 text-base text-studio-ink-muted'>
                  {responsibleWork && onlyRole
                    ? t('workspace.myWorkHub.responsible', {
                        work: responsibleWork,
                        count: onlyRole.count,
                      })
                    : selectedStudioName
                      ? t('workspace.myWorkHub.descriptionStudio', { name: selectedStudioName })
                      : t('workspace.myWorkHub.description')}
                </p>
              </div>
              {!isBibleTab && (
                <div
                  role='group'
                  aria-label={t('workspace.myTodos.view.label')}
                  className='flex items-center'
                  data-testid='my-work-view'
                >
                  {viewButton('list')}
                  <span className='h-5 w-px bg-studio-line-strong' aria-hidden='true' />
                  {viewButton('board')}
                </div>
              )}
            </div>
          </div>
        }
        turn={
          <>
            {accountLevel && !studioFilter && !isBibleTab && isWriter && (
              <WriterSeriesSection
                personalWorkspaceId={personalWorkspace?.id ?? null}
                mySeries={seriesQuery.data ?? []}
                mySeriesLoading={seriesQuery.isLoading}
                mySeriesError={seriesQuery.isError}
                onRetryMySeries={() => void seriesQuery.refetch()}
              />
            )}
            {!isBibleTab && roles.length >= 2 && (
              <div className='flex flex-wrap items-center gap-2'>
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
            {!isBibleTab && !loading && !isError && scoped.length > 0 && (
              <MyTodoStateTabs
                counts={stateCounts}
                selected={stateFilter}
                onChange={(state) => setFilters({ bucket: null, state })}
              />
            )}
          </>
        }
        main={
          isBibleTab ? (
            <Panel
              icon={ClipboardList}
              title={t('bible.productionBoard.bibleTab')}
              headingLevel='h2'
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
            <section
              aria-label={t('workspace.myWorkHub.todoTitle')}
              className='min-w-0'
              data-testid='my-work-list'
              aria-busy={loading || undefined}
            >
              {viewMode === 'board' && (
                <h2 className='sr-only'>{t('workspace.myWorkHub.todoTitle')}</h2>
              )}
              {deadlineFilterLabel && (
                <button
                  type='button'
                  onClick={() => setFilters({ due: null, day: null })}
                  className='focus-ring mb-4 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-studio-accent-soft px-3 text-sm font-semibold text-studio-accent-text transition-colors hover:underline'
                  data-testid='my-work-clear-deadline'
                >
                  {t('workspace.myWorkHub.clearDeadline', { label: deadlineFilterLabel })}
                  <X className='size-3.5' aria-hidden='true' />
                </button>
              )}
              {editionQuery.isError && (!roleFilter || roleFilter === 'LETTERER') && (
                <BlockError
                  testId='edition-tasks-error'
                  message={editionQuery.error?.message || t('workspace.myWorkHub.editionLoadError')}
                  onRetry={() => void editionQuery.refetch()}
                />
              )}
              {workQuery.isError && (
                <BlockError
                  message={workQuery.error?.message || t('workspace.myWorkHub.loadError')}
                  onRetry={() => void workQuery.refetch()}
                  testId='my-work-load-error'
                />
              )}
              {loading ? (
                <p className='text-xs text-studio-ink-subtle' role='status'>
                  {t('workspace.myWorkHub.loading')}
                </p>
              ) : viewMode === 'board' && (shown.length > 0 || !isError) ? (
                <MyWorkBoard todos={shown} showStudio={showStudio} />
              ) : shown.length > 0 || !isError ? (
                <MyTodoList
                  todos={shown}
                  compactEmpty
                  showStudio={showStudio}
                  showRole={roles.length > 1}
                  groupByChapter
                  flat
                  renderExtra={flaggedBadge}
                  focusKey={focusKey}
                  emptyTitle={
                    stateFilter || dueFilter
                      ? t('workspace.myWorkHub.emptyFiltered')
                      : t('workspace.myWorkHub.empty')
                  }
                />
              ) : null}
            </section>
          )
        }
        aside={
          hasAside && !isBibleTab ? (
            <div className='flex-1 border-studio-line max-@5xl:border-t max-@5xl:pt-6 @5xl:border-l @5xl:pl-8'>
              <div className='space-y-8 lg:sticky lg:top-4'>
                {!loading && scoped.length > 0 && (
                  <MyDueSummary
                    todos={scoped}
                    selected={dueFilter}
                    onChange={(group) => setFilters({ due: group, day: null })}
                    selectedDay={dayFilter}
                    onSelectDay={(day) => setFilters({ day, due: null })}
                    flat
                  />
                )}
                {showStudios && (
                  <MyStudiosPanel
                    studios={studioSummaries}
                    loading={seriesQuery.isLoading || loading}
                    error={seriesQuery.isError ? t('workspace.myWorkHub.studiosLoadError') : null}
                    onRetry={() => void seriesQuery.refetch()}
                    selectedId={studioFilter}
                    onSelect={
                      studioSummaries.length >= 2
                        ? (id) => setParam('studio', id || null)
                        : undefined
                    }
                    totalOpen={roleScoped.length}
                  />
                )}
              </div>
            </div>
          ) : undefined
        }
      />
    </div>
  );
};
