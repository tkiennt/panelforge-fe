import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, Languages } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatPageRanges } from '@/shared/lib/taskGridSelection';
import { assignmentService } from '@/services/assignment.service';
import { panelService } from '@/services/panel.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { seriesService } from '@/services/series.service';
import { EDITION_STEP_TONE } from '@/shared/features/language-edition/editionFlow';
import {
  filterTodos,
  matchesTodoKpi,
  MY_TODO_KPIS,
  todosFromEditions,
  todosFromMyWork,
  upcomingTodos,
  type MyTodo,
  type MyTodoKpi,
} from '@/shared/lib/myTodos';
import { workRoleLabel } from '@/shared/lib/workDisplay';
import { Badge, Card, EmptyState, PageHeader } from '@/shared/ui';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { PageContainer } from '@/shared/components/PageContainer';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { MyTodoKpiRow } from '@/shared/features/my-todos/MyTodoKpiRow';
import { UpcomingDeadlines } from '@/shared/features/my-todos/UpcomingDeadlines';
import { UnreadNotificationsPanel } from '@/shared/features/my-todos/UnreadNotificationsPanel';
import { MyStudiosPanel } from '@/shared/features/my-todos/MyStudiosPanel';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { summarizeStudios } from '@/shared/features/my-todos/mySeriesSummary';

interface MyWorkHubViewProps {
  /** Mở trong một studio: chỉ việc của studio này. Bỏ trống ở cấp 1 (mọi studio). */
  workspaceId?: string;
}

const isKpi = (value: string | null): value is MyTodoKpi =>
  MY_TODO_KPIS.includes(value as MyTodoKpi);

/**
 * CTR-03 cấp 1 (plan 17 §3.2): Bàn việc xuyên mọi studio. Số việc đếm từ `todosFromMyWork`
 * trên cùng truy vấn `['me','work']` với sidebar, nên hai nơi luôn khớp.
 * Trong một studio (`workspaceId`) chỉ còn KPI, danh sách và hạn.
 */
export const MyWorkHubView: React.FC<MyWorkHubViewProps> = ({ workspaceId }) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const accountLevel = !workspaceId;
  const studioFilter = workspaceId ?? searchParams.get('studio') ?? '';
  const roleFilter = searchParams.get('role') ?? '';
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

  const workQuery = useQuery({
    queryKey: ['me', 'work'],
    queryFn: () => assignmentService.getMyWork(),
    staleTime: 30 * 1000,
  });
  // BR-34: việc dịch ấn bản không nằm trên lưới, nên lấy riêng
  const editionQuery = useQuery({
    queryKey: ['me', 'edition-tasks'],
    queryFn: () => chapterEditionService.getMyEditionTasks(),
    staleTime: 30 * 1000,
  });
  const seriesQuery = useQuery({
    queryKey: ['me', 'series', null],
    queryFn: () => seriesService.getMySeries(),
    enabled: accountLevel,
    staleTime: 60 * 1000,
  });

  const studios = useMemo(() => workQuery.data ?? [], [workQuery.data]);
  const allTodos = useMemo(() => todosFromMyWork(studios), [studios]);
  const scoped = useMemo(
    () => filterTodos(allTodos, { workspaceId: studioFilter || undefined, role: roleFilter }),
    [allTodos, studioFilter, roleFilter],
  );
  const shown = useMemo(
    () => (kpi ? scoped.filter((i) => matchesTodoKpi(i, kpi)) : scoped),
    [scoped, kpi],
  );
  const roles = useMemo(() => [...new Set(allTodos.map((i) => i.role))].sort(), [allTodos]);
  const roleScoped = useMemo(
    () => filterTodos(allTodos, { role: roleFilter }),
    [allTodos, roleFilter],
  );
  const editionTodos = useMemo(
    () =>
      filterTodos(
        todosFromEditions(
          editionQuery.data ?? [],
          Object.fromEntries(studios.map((s) => [s.workspaceId, s.workspaceName])),
        ),
        { workspaceId: studioFilter || undefined },
      ),
    [editionQuery.data, studios, studioFilter],
  );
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
  const hasAside = accountLevel || workQuery.isLoading || upcomingTodos(scoped).length > 0;
  const selectClass =
    'h-8 rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink';
  const loading = workQuery.isLoading;

  return (
    <PageContainer className='max-w-[1440px] mx-auto space-y-5 py-6 md:py-8'>
      <PageHeader
        icon={<ClipboardList className='h-5 w-5' aria-hidden='true' />}
        title={t('workspace.myWorkHub.title')}
        description={
          loading || workQuery.isError
            ? t('workspace.myWorkHub.description')
            : t('workspace.myWorkHub.needsYou', { count: scoped.length })
        }
      />

      <div className='flex flex-wrap items-center gap-2'>
        {multiStudio && (
          <SegTabs
            aria-label={t('workspace.myWorkHub.filterStudio')}
            value={studioFilter}
            onChange={(id) => setParam('studio', id || null)}
            items={[
              { id: '', label: t('workspace.myWorkHub.allStudios'), count: roleScoped.length },
              ...studios.map((s) => ({
                id: s.workspaceId,
                label: s.workspaceName,
                count: roleScoped.filter((i) => i.workspaceId === s.workspaceId).length,
              })),
            ]}
          />
        )}
        {roles.length >= 2 && (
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

      {!workQuery.isError && (
        <MyTodoKpiRow
          todos={scoped}
          active={kpi}
          loading={loading}
          onChange={(next) => setParam('bucket', next)}
        />
      )}

      <div className={hasAside ? 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]' : 'grid gap-5'}>
        <div className='min-w-0 space-y-5'>
          {(editionTodos.length > 0 || editionQuery.isError) && (
            <section className='space-y-2' data-testid='my-translation-tasks'>
              <h2 className='flex items-center gap-1.5 text-sm font-bold text-studio-ink'>
                <Languages className='h-4 w-4 text-studio-ink-subtle' aria-hidden='true' />
                {t('production.translationEdition.myTasksTitle')}
              </h2>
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
                            e.key === 'Enter' && !e.nativeEvent.isComposing && navigate(todo.href)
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
                              {t('production.translationEdition.pageCount', { n: task.pageCount })}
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
            </section>
          )}

          <section className='space-y-2' data-testid='my-work-list'>
            <h2 className='text-sm font-bold text-studio-ink'>
              {t('workspace.myWorkHub.todoTitle')}
            </h2>
            {workQuery.isError ? (
              <EmptyState
                title={t('workspace.myWorkHub.loadError')}
                description={(workQuery.error as Error)?.message}
                actionLabel={t('workspace.myWorkHub.retry')}
                onAction={() => void workQuery.refetch()}
              />
            ) : loading ? (
              <p className='text-xs text-studio-ink-subtle' role='status'>
                {t('workspace.myWorkHub.loading')}
              </p>
            ) : (
              <MyTodoList
                todos={shown}
                showStudio={multiStudio}
                renderExtra={flaggedBadge}
                emptyTitle={
                  kpi ? t('workspace.myWorkHub.emptyFiltered') : t('workspace.myWorkHub.empty')
                }
              />
            )}
          </section>
        </div>

        {hasAside && (
          <aside className='min-w-0 space-y-5'>
            <UpcomingDeadlines
              todos={scoped}
              days={14}
              limit={6}
              showStrip
              showStudio={multiStudio}
              loading={loading}
              title={t('workspace.myWorkHub.next14Days')}
            />
            {accountLevel && <UnreadNotificationsPanel />}
            {accountLevel && (
              <MyStudiosPanel
                studios={studioSummaries}
                loading={seriesQuery.isLoading || loading}
                error={seriesQuery.isError ? t('workspace.myWorkHub.studiosLoadError') : null}
                onRetry={() => void seriesQuery.refetch()}
              />
            )}
          </aside>
        )}
      </div>
    </PageContainer>
  );
};
