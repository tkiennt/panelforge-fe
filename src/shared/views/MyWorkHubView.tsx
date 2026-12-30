import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowLeft, X } from 'lucide-react';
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
import { OverviewLayout, Pressable } from '@/shared/ui';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { MyTodoStateTabs } from '@/shared/features/my-todos/MyTodoStateTabs';
import { MY_DUE_GROUPS, MyDueSummary, localDayKey } from '@/shared/features/my-todos/MyDueSummary';
import { MyWorkBoard } from '@/shared/features/my-todos/MyWorkParts';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { workspaceService } from '@/services/workspace.service';
import { isPersonalWorkspace } from '@/types/workspace';
import { MyStudiosPanel } from '@/shared/features/my-todos/MyStudiosPanel';
import { AttentionPanel } from '@/shared/features/attention/AttentionPanel';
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
  // Không gian viết riêng không tính là studio.
  const { data: personalWorkspaceId } = useQuery({
    queryKey: ['workspaces', 'mine'],
    queryFn: () => workspaceService.getMyWorkspaces(),
    select: (list) => list?.find(isPersonalWorkspace)?.id,
    staleTime: 60 * 1000,
  });
  const studioSummaries = useMemo(
    () =>
      summarizeStudios(seriesQuery.data ?? [], allTodos).filter(
        (s) => s.workspaceId !== personalWorkspaceId,
      ),
    [seriesQuery.data, allTodos, personalWorkspaceId],
  );
  // Tổng quan xuyên studio: mỗi việc ghi rõ studio nguồn, trừ khi đang lọc một studio.
  // Mọi việc cùng một studio thì tên studio không giúp phân biệt.
  const showStudio =
    accountLevel && !studioFilter && new Set(allTodos.map((x) => x.workspaceId)).size > 1;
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
      <span
        className='inline-flex items-center border border-studio-line px-1.5 py-0.5 text-xs font-semibold text-studio-danger'
        data-testid={`my-work-flagged-panels-${item.key}`}
      >
        {nums.length > 0
          ? t('workspace.myWorkHub.flaggedPanels', { panels: nums.join(', ') })
          : t('workspace.myWorkHub.flaggedPanelsCount', { count: flaggedIds.length })}
      </span>
    );
  };

  const viewMode = searchParams.get('view') === 'board' ? 'board' : 'list';
  const noWorkAtAll =
    accountLevel && !studioFilter && !isBibleTab && !loading && !isError && allTodos.length === 0;
  // Chỉ hiện danh sách studio ở aside khi có nhiều studio để lọc, hoặc đang lỗi / lọc id lạ.
  const showStudiosAside =
    accountLevel &&
    !selectedStudio &&
    !noWorkAtAll &&
    (studioSummaries.length >= 2 || seriesQuery.isError || Boolean(studioFilter));
  const deadlineFilterLabel = dayFilter
    ? formatWorkDeadline(`${dayFilter}T12:00:00`, lang)
    : dueFilter
      ? t(`workspace.myTodos.group.${dueFilter}`)
      : null;
  const hasAside =
    !noWorkAtAll && !isBibleTab && (showStudiosAside || (!loading && scoped.length > 0));
  const stateCounts = countTodoStates(dueScoped);
  const focusKey =
    stateFilter || dueFilter || dayFilter ? null : (pickFocusTodo(shown)?.key ?? null);
  const selectClass =
    'h-9 max-w-full cursor-pointer rounded-none border border-studio-line bg-studio-paper-pure px-2.5 text-control font-medium text-studio-ink focus-ring';
  const showStateTabs = !isBibleTab && !noWorkAtAll && !loading && !isError && scoped.length > 0;
  const showRoleSelect = !isBibleTab && !noWorkAtAll && roles.length >= 2;
  const showViewSelect = !isBibleTab && !noWorkAtAll && !loading && !isError && scoped.length > 0;
  const hasFilterRow = showStateTabs || showBibleTab || showRoleSelect || showViewSelect;

  const pageTitle = selectedStudioName
    ? t('workspace.myWorkHub.titleStudio', { name: selectedStudioName })
    : t('workspace.myWorkHub.title');

  return (
    <div className='min-h-full bg-studio-canvas'>
      {!selectedStudioName && <h1 className='sr-only'>{pageTitle}</h1>}
      <OverviewLayout
        className='mx-auto w-full max-w-[1440px]'
        header={
          selectedStudioName ? (
            <div>
              {accountLevel && studioFilter && (
                <Link
                  to='/my-work'
                  className='focus-ring mb-1.5 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink hover:underline'
                >
                  <ArrowLeft className='size-3.5' aria-hidden='true' />
                  {t('workspace.myWorkHub.allStudios')}
                </Link>
              )}
              <h1 className='text-xl font-bold tracking-tight text-studio-ink'>{pageTitle}</h1>
              {responsibleWork && onlyRole && (
                <p className='mt-0.5 text-sm text-studio-ink-muted'>
                  {t('workspace.myWorkHub.responsible', {
                    work: responsibleWork,
                    count: onlyRole.count,
                  })}
                </p>
              )}
            </div>
          ) : undefined
        }
        turn={
          hasFilterRow ? (
            <div className='flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-studio-line'>
              <div className='min-w-0'>
                {showStateTabs && (
                  <MyTodoStateTabs
                    flat
                    counts={stateCounts}
                    selected={stateFilter}
                    onChange={(state) => setFilters({ bucket: null, state })}
                  />
                )}
              </div>
              {(showBibleTab || showRoleSelect || showViewSelect) && (
                <div className='flex flex-wrap items-center gap-2 pb-1.5'>
                  {showBibleTab && (
                    <select
                      aria-label={t('bible.productionBoard.workTypes')}
                      value={workKind}
                      onChange={(e) =>
                        setParam('kind', e.target.value === 'all' ? null : e.target.value)
                      }
                      data-testid='my-work-kind'
                      className={selectClass}
                    >
                      <option value='all'>{t('workspace.myWorkHub.allKinds')}</option>
                      <option value='bible'>{t('bible.productionBoard.bibleTab')}</option>
                      <option value='chapter'>{t('bible.productionBoard.chapterWork')}</option>
                    </select>
                  )}
                  {showRoleSelect && (
                    <select
                      aria-label={t('workspace.myWorkHub.filterRole')}
                      value={roleFilter}
                      onChange={(e) => setParam('role', e.target.value || null)}
                      data-testid='my-work-role'
                      className={selectClass}
                    >
                      <option value=''>{t('workspace.myWorkHub.allRoles')}</option>
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {workRoleLabel(r, lang)}
                        </option>
                      ))}
                    </select>
                  )}
                  {showViewSelect && (
                    <select
                      aria-label={t('workspace.myTodos.view.label')}
                      value={viewMode}
                      onChange={(e) =>
                        setParam('view', e.target.value === 'board' ? 'board' : null)
                      }
                      data-testid='my-work-view'
                      className={selectClass}
                    >
                      <option value='list'>{t('workspace.myTodos.view.list')}</option>
                      <option value='board'>{t('workspace.myTodos.view.board')}</option>
                    </select>
                  )}
                </div>
              )}
            </div>
          ) : undefined
        }
        main={
          isBibleTab ? (
            <section className='min-w-0 space-y-4'>
              <div className='flex min-h-12 items-center gap-2.5 border-b border-studio-line'>
                <h2 className='text-lg font-bold text-studio-ink'>
                  {t('bible.productionBoard.bibleTab')}
                </h2>
                <span className='text-control font-semibold tabular-nums text-studio-ink-muted'>
                  {bibleAssignments.length}
                </span>
              </div>
              {bibleQueries.some((query) => query.isError) && (
                <BlockError
                  testId='my-bible-work-error'
                  message={t('production.scriptBible.bibleError')}
                  onRetry={refetchBible}
                />
              )}
              {bibleQueries.some((query) => query.isLoading) ? (
                <p role='status' className='text-sm text-studio-ink-muted'>
                  {t('workspace.myWorkHub.loading')}
                </p>
              ) : (
                <BibleArtistAssignments assignments={bibleAssignments} onChanged={refetchBible} />
              )}
            </section>
          ) : noWorkAtAll ? (
            <section className='min-w-0 space-y-6' data-testid='my-work-list'>
              <AttentionPanel />
              <p className='text-sm text-studio-ink-muted'>{t('workspace.myWorkHub.empty')}</p>
              <MyStudiosPanel
                flat
                studios={studioSummaries}
                loading={seriesQuery.isLoading}
                error={seriesQuery.isError ? t('workspace.myWorkHub.studiosLoadError') : null}
                onRetry={() => void seriesQuery.refetch()}
              />
            </section>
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
              <div className='mb-6 empty:hidden'>
                <AttentionPanel />
              </div>
              {deadlineFilterLabel && (
                <div className='mb-4 flex flex-wrap items-center gap-3 text-xs text-studio-ink-muted'>
                  <span>{deadlineFilterLabel}</span>
                  <Pressable
                    type='button'
                    onClick={() => setFilters({ due: null, day: null })}
                    className='focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-none border border-studio-line bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink transition-colors hover:border-studio-ink hover:bg-studio-hover'
                    data-testid='my-work-clear-deadline'
                  >
                    <X className='size-3.5' aria-hidden='true' />
                    {t('workspace.myWorkHub.clearFilter')}
                  </Pressable>
                </div>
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
                <MyWorkBoard todos={shown} showStudio={showStudio} flat />
              ) : shown.length > 0 ? (
                <MyTodoList
                  todos={shown}
                  compactEmpty
                  showStudio={showStudio}
                  showRole={roles.length > 1}
                  groupByChapter
                  flat
                  renderExtra={flaggedBadge}
                  focusKey={focusKey}
                />
              ) : !isError ? (
                <p className='py-4 text-sm text-studio-ink-muted'>
                  {stateFilter || dueFilter || dayFilter
                    ? t('workspace.myWorkHub.emptyFiltered')
                    : t('workspace.myWorkHub.empty')}
                </p>
              ) : null}
            </section>
          )
        }
        aside={
          hasAside ? (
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
                {showStudiosAside && (
                  <MyStudiosPanel
                    flat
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
