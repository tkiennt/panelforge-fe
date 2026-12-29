import React, { useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { useAccountSeries, useAccountWorkspaces } from '@/hooks/queries/useWorkspaces';
import { isPersonalWorkspace, isWriterSomewhere } from '@/types/workspace';
import {
  countTodoStates,
  filterTodos,
  todoState,
  type MyTodo,
  type MyTodoDueGroup,
  type MyTodoState,
} from '@/shared/lib/myTodos';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { MY_DUE_GROUPS, localDayKey } from '@/shared/features/my-todos/MyDueSummary';
import { MyTodoList } from '@/shared/features/my-todos/MyTodoList';
import { MyTodoStateTabs } from '@/shared/features/my-todos/MyTodoStateTabs';
import { pickFocusTodo } from '@/shared/features/my-todos/myWorkBoard';
import { useMyTodos } from '@/shared/features/my-todos/useMyTodos';
import { OverviewLayout, Pressable } from '@/shared/ui';
import { WriterSeriesSection } from '../components/dashboard/WriterSeriesSection';

const INITIAL_TODOS = 8;

/** Việc đang chờ người khác xuống cuối; còn lại hạn gần trước, rồi việc cần sửa, việc đang viết. */
const byUrgency = (a: MyTodo, b: MyTodo) =>
  Number(todoState(a) === 'waiting') - Number(todoState(b) === 'waiting') ||
  (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
  Number(b.bucket === 'rework') - Number(a.bucket === 'rework') ||
  Number(Boolean(b.isInProgress)) - Number(Boolean(a.isInProgress));

/** Dashboard riêng của Writer ở cấp tài khoản (spec V3 §13): series trước, rồi việc viết ở mọi nơi. */
export const WriterDashboardView: React.FC = () => {
  const { t, lang } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [stateFilter, setStateFilter] = useState<MyTodoState | null>(null);
  const [expanded, setExpanded] = useState(false);

  const workspacesQuery = useAccountWorkspaces();
  const seriesQuery = useAccountSeries();
  const { todos: allTodos, workQuery } = useMyTodos();

  const isWriter = isWriterSomewhere(workspacesQuery.data ?? []);
  // Dữ liệu cũ đang tải lại (vừa mở không gian viết) thì chờ, đừng chuyển nhầm.
  if (workspacesQuery.data && !isWriter && !workspacesQuery.isFetching)
    return <Navigate to={`/my-work?${searchParams}`} replace />;

  const studioId = searchParams.get('studio') ?? '';
  const due = MY_DUE_GROUPS.find((group) => group === searchParams.get('due')) as
    MyTodoDueGroup | undefined;
  const day = /^\d{4}-\d{2}-\d{2}$/.exec(searchParams.get('day') ?? '')?.[0];
  const scoped = filterTodos(allTodos, {
    role: 'WRITER',
    workspaceId: studioId || undefined,
  }).filter(
    (todo) =>
      (!due || todo.dueGroup === due) &&
      (!day || (todo.dueDate != null && localDayKey(todo.dueDate) === day)),
  );
  const matched = (
    stateFilter ? scoped.filter((todo) => todoState(todo) === stateFilter) : [...scoped]
  ).sort(byUrgency);
  const shown = expanded ? matched : matched.slice(0, INITIAL_TODOS);
  // Studio là bộ lọc, không phải một tầng (spec V3 §13): chỉ liệt kê nơi đang có việc viết.
  const workPlaces = new Set(
    allTodos.filter((todo) => todo.role === 'WRITER').map((todo) => todo.workspaceId),
  );
  if (studioId) workPlaces.add(studioId);
  const places = (workspacesQuery.data ?? []).filter((ws) => workPlaces.has(ws.id));
  const updateParams = (change: (params: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    change(next);
    setSearchParams(next, { replace: true });
  };
  const filterLabel = [
    due && t(`workspace.myTodos.group.${due}`),
    day && formatWorkDeadline(`${day}T12:00:00`, lang),
  ]
    .filter(Boolean)
    .join(' · ');
  const focusTodo = stateFilter || filterLabel || studioId ? null : pickFocusTodo(shown);
  const hasOpenWork = allTodos.some((todo) => todo.role === 'WRITER');

  return (
    <div className='min-h-full bg-studio-canvas' data-testid='writer-dashboard'>
      <h1 className='sr-only'>{t('workspace.writerDashboard.title')}</h1>
      <OverviewLayout
        className='mx-auto w-full max-w-[1440px]'
        turn={
          workspacesQuery.data && isWriter ? (
            <WriterSeriesSection
              personalWorkspaceId={workspacesQuery.data.find(isPersonalWorkspace)?.id ?? null}
              mySeries={seriesQuery.data ?? []}
              mySeriesLoading={seriesQuery.isLoading}
              mySeriesError={seriesQuery.isError && !seriesQuery.data}
              onRetryMySeries={() => void seriesQuery.refetch()}
              primaryCreate={!workQuery.isLoading && !hasOpenWork}
            />
          ) : workspacesQuery.isError ? (
            <BlockError
              testId='writer-dashboard-error'
              message={t('workspace.writerDashboard.loadError')}
              onRetry={() => void workspacesQuery.refetch()}
            />
          ) : (
            <p role='status' className='text-sm text-studio-ink-muted'>
              {t('workspace.writerDashboard.loading')}
            </p>
          )
        }
        main={
          <section
            aria-labelledby='writer-work-title'
            aria-busy={workQuery.isLoading || undefined}
            className='min-w-0 border border-studio-ink bg-studio-paper-pure'
            data-testid='writer-work'
          >
            <div className='flex min-h-13 flex-wrap items-center justify-between gap-3 border-b border-studio-line-soft px-5 py-2'>
              <h2
                id='writer-work-title'
                className='flex items-baseline gap-2.5 text-sm font-bold leading-snug text-studio-ink'
              >
                <span>{t('workspace.writerDashboard.work')}</span>
                {!workQuery.isLoading && !(workQuery.isError && !workQuery.data) && (
                  <span className='text-control font-semibold tabular-nums text-studio-ink-muted'>
                    {matched.length}
                  </span>
                )}
              </h2>
              {(studioId || places.length > 1) && (
                <select
                  className='h-9 w-auto max-w-full cursor-pointer rounded-none border border-studio-line bg-studio-paper-pure px-2.5 text-control font-medium text-studio-ink focus-ring'
                  aria-label={t('workspace.writerDashboard.placeFilter')}
                  value={studioId}
                  onChange={(e) =>
                    updateParams((params) => {
                      if (e.target.value) params.set('studio', e.target.value);
                      else params.delete('studio');
                    })
                  }
                  data-testid='writer-work-place'
                >
                  <option value=''>{t('workspace.writerDashboard.allPlaces')}</option>
                  {places.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {isPersonalWorkspace(ws) ? t('workspace.personal.seriesTitle') : ws.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {filterLabel && (
              <div className='flex flex-wrap items-center gap-3 px-5 pt-3 text-xs text-studio-ink-muted'>
                <span>{filterLabel}</span>
                <Pressable
                  type='button'
                  onClick={() =>
                    updateParams((params) => {
                      params.delete('due');
                      params.delete('day');
                    })
                  }
                  className='focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-none border border-studio-line bg-studio-paper-pure px-2.5 text-xs font-semibold text-studio-ink transition-colors hover:border-studio-ink hover:bg-studio-hover'
                  data-testid='writer-work-clear'
                >
                  <X className='size-3.5' aria-hidden='true' />
                  {t('workspace.myWorkHub.clearFilter')}
                </Pressable>
              </div>
            )}
            {scoped.length > 0 && (
              <div className='border-b border-studio-line-soft px-5 empty:hidden'>
                <MyTodoStateTabs
                  flat
                  counts={countTodoStates(scoped)}
                  selected={stateFilter}
                  onChange={setStateFilter}
                />
              </div>
            )}
            {workQuery.isLoading ? (
              <p role='status' className='px-5 py-4 text-sm text-studio-ink-muted'>
                {t('workspace.myWorkHub.loading')}
              </p>
            ) : workQuery.isError && !workQuery.data ? (
              <div className='p-5'>
                <BlockError
                  testId='writer-work-error'
                  message={t('workspace.myWorkHub.loadError')}
                  onRetry={() => void workQuery.refetch()}
                />
              </div>
            ) : shown.length === 0 ? (
              <p className='px-5 py-4 text-sm text-studio-ink-muted'>
                {t(
                  stateFilter || filterLabel || studioId
                    ? 'workspace.myWorkHub.emptyFiltered'
                    : 'workspace.writerDashboard.workEmpty',
                )}
              </p>
            ) : (
              <MyTodoList
                todos={shown}
                compactEmpty
                showStudio
                showRole={false}
                groupByChapter
                flat
                focusKey={focusTodo?.key ?? null}
                className='px-5 pb-2 [&_h2]:text-xs [&_h2]:text-studio-ink-muted [&_ul]:border-b-0'
              />
            )}
            {matched.length > INITIAL_TODOS && (
              <Pressable
                type='button'
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
                className='focus-ring min-h-11 w-full cursor-pointer border-t border-studio-line-soft px-5 text-left text-xs font-semibold text-studio-ink transition-colors hover:bg-studio-hover'
              >
                {expanded
                  ? t('workspace.writerDashboard.collapse')
                  : t('workspace.writerDashboard.showAllWork', { count: matched.length })}
              </Pressable>
            )}
          </section>
        }
      />
    </div>
  );
};
