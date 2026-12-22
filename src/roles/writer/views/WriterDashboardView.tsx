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
import { Button, OverviewLayout, Select } from '@/shared/ui';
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

  return (
    <div className='min-h-full bg-studio-paper-pure' data-testid='writer-dashboard'>
      <OverviewLayout
        className='mx-auto w-full max-w-[1440px]'
        header={
          <div>
            <h1 className='text-3xl font-bold tracking-tight text-studio-ink'>
              {t('workspace.writerDashboard.title')}
            </h1>
            <p className='mt-1 text-base text-studio-ink-muted'>
              {t('workspace.writerDashboard.description')}
            </p>
          </div>
        }
        turn={
          workspacesQuery.data && isWriter ? (
            <WriterSeriesSection
              personalWorkspaceId={workspacesQuery.data.find(isPersonalWorkspace)?.id ?? null}
              mySeries={seriesQuery.data ?? []}
              mySeriesLoading={seriesQuery.isLoading}
              mySeriesError={seriesQuery.isError && !seriesQuery.data}
              onRetryMySeries={() => void seriesQuery.refetch()}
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
            className='min-w-0 space-y-4'
            data-testid='writer-work'
          >
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <h2 id='writer-work-title' className='text-lg font-bold text-studio-ink'>
                {t('workspace.writerDashboard.work')}
              </h2>
              {(studioId || places.length > 1) && (
                <Select
                  className='w-auto max-w-full'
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
                </Select>
              )}
            </div>
            {filterLabel && (
              <button
                type='button'
                onClick={() =>
                  updateParams((params) => {
                    params.delete('due');
                    params.delete('day');
                  })
                }
                className='focus-ring inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-studio-accent-soft px-3 text-sm font-semibold text-studio-accent-text transition-colors hover:underline'
                data-testid='writer-work-clear'
              >
                {t('workspace.myWorkHub.clearDeadline', { label: filterLabel })}
                <X className='size-3.5' aria-hidden='true' />
              </button>
            )}
            {scoped.length > 0 && (
              <MyTodoStateTabs
                counts={countTodoStates(scoped)}
                selected={stateFilter}
                onChange={setStateFilter}
              />
            )}
            {workQuery.isLoading ? (
              <p role='status' className='text-sm text-studio-ink-muted'>
                {t('workspace.myWorkHub.loading')}
              </p>
            ) : workQuery.isError && !workQuery.data ? (
              <BlockError
                testId='writer-work-error'
                message={t('workspace.myWorkHub.loadError')}
                onRetry={() => void workQuery.refetch()}
              />
            ) : (
              <MyTodoList
                todos={shown}
                compactEmpty
                showStudio
                showRole={false}
                groupByChapter
                flat
                focusKey={focusTodo?.key ?? null}
                emptyTitle={t(
                  stateFilter || filterLabel || studioId
                    ? 'workspace.myWorkHub.emptyFiltered'
                    : 'workspace.writerDashboard.workEmpty',
                )}
              />
            )}
            {matched.length > INITIAL_TODOS && (
              <Button
                variant='ghost'
                size='sm'
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {expanded
                  ? t('workspace.writerDashboard.collapse')
                  : t('workspace.writerDashboard.showAllWork', { count: matched.length })}
              </Button>
            )}
          </section>
        }
      />
    </div>
  );
};
