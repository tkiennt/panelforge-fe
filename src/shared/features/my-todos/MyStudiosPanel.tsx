import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button, Panel } from '@/shared/ui';
import { buildStudioOverviewUrl } from '@/app/routePaths';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { describeTodoDeadline } from './myWorkBoard';
import type { MyStudioSummary } from './mySeriesSummary';
import { RoleCountChips } from './RoleCountChips';
import { BlockError } from './BlockError';

export interface MyStudiosPanelProps {
  studios: readonly MyStudioSummary[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  /** Có `onSelect`: mỗi dòng là bộ lọc studio, kèm dòng "Tất cả studio". */
  selectedId?: string;
  onSelect?: (workspaceId: string) => void;
  totalOpen?: number;
}

/** CTR-03 cấp 1 ⑥: mỗi studio một dòng — vai gộp, số việc mở, hạn gần nhất, nút vào studio. */
export const MyStudiosPanel: React.FC<MyStudiosPanelProps> = ({
  studios,
  loading,
  error,
  onRetry,
  selectedId = '',
  onSelect,
  totalOpen,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  if (!loading && !error && studios.length === 0) return null;

  const rowClass = (active: boolean) =>
    cn(
      'focus-ring min-w-0 flex-1 rounded-lg px-2 py-1.5 text-left',
      onSelect && 'cursor-pointer hover:bg-studio-hover',
      active && 'bg-studio-accent-soft hover:bg-studio-accent-soft',
    );

  const details = (s: MyStudioSummary) => (
    <>
      <p className='truncate text-sm font-bold text-studio-ink'>{s.workspaceName}</p>
      <div className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-studio-ink-subtle'>
        <RoleCountChips roles={s.roles} />
        <span>{t('workspace.myWorkHub.openCount', { count: s.openTodos })}</span>
        {s.nextDueDate &&
          (() => {
            const due = describeTodoDeadline(s.nextDueDate);
            return due.kind === 'overdue' ? (
              <span
                className='inline-flex items-center gap-1 font-semibold text-studio-danger'
                title={t('workspace.myWorkHub.overdue')}
              >
                <AlertCircle className='size-3.5' aria-hidden='true' />
                <span className='sr-only'>{t('workspace.myWorkHub.overdue')} </span>
                {formatWorkDeadline(s.nextDueDate, lang)}
              </span>
            ) : (
              <span>
                {t('workspace.myWorkHub.due', { date: formatWorkDeadline(s.nextDueDate, lang) })}
              </span>
            );
          })()}
      </div>
    </>
  );

  return (
    <Panel
      title={t(onSelect ? 'workspace.myWorkHub.byStudio' : 'workspace.myWorkHub.activeStudios')}
      headingLevel='h2'
      emphasis='quiet'
      className='rounded-none border-0 bg-transparent p-0 shadow-none!'
      headerClassName='[&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-studio-ink'
      count={loading || error ? undefined : studios.length}
      loading={loading}
      data-testid='my-studios'
    >
      {error ? (
        <BlockError message={error} onRetry={onRetry} testId='my-studios-error' />
      ) : (
        <ul className='divide-y divide-studio-line-soft'>
          {onSelect && (
            <li className='py-1'>
              <button
                type='button'
                aria-pressed={selectedId === ''}
                onClick={() => onSelect('')}
                className={cn(
                  rowClass(selectedId === ''),
                  'flex w-full items-center justify-between',
                )}
                data-testid='my-studio-all'
              >
                <span className='text-sm font-bold text-studio-ink'>
                  {t('workspace.myWorkHub.allStudios')}
                </span>
                {totalOpen !== undefined && (
                  <span className='text-xs text-studio-ink-subtle'>
                    {t('workspace.myWorkHub.openCount', { count: totalOpen })}
                  </span>
                )}
              </button>
            </li>
          )}
          {studios.map((s) => {
            const active = selectedId === s.workspaceId;
            return (
              <li
                key={s.workspaceId}
                className='flex items-center gap-2 py-1'
                data-testid={`my-studio-${s.workspaceId}`}
              >
                {onSelect ? (
                  <button
                    type='button'
                    aria-pressed={active}
                    onClick={() => onSelect(active ? '' : s.workspaceId)}
                    className={rowClass(active)}
                    data-testid={`my-studio-filter-${s.workspaceId}`}
                  >
                    {details(s)}
                  </button>
                ) : (
                  <div className='min-w-0 flex-1 py-1'>{details(s)}</div>
                )}
                {onSelect ? (
                  <Button
                    size='sm'
                    variant='ghost'
                    aria-label={t('workspace.myWorkHub.enterStudioNamed', {
                      name: s.workspaceName,
                    })}
                    title={t('workspace.myWorkHub.enterStudio')}
                    onClick={() => navigate(buildStudioOverviewUrl(s.workspaceId))}
                  >
                    <ArrowRight className='h-4 w-4' aria-hidden='true' />
                  </Button>
                ) : (
                  <Button
                    size='sm'
                    variant='secondary'
                    onClick={() => navigate(buildStudioOverviewUrl(s.workspaceId))}
                  >
                    {t('workspace.myWorkHub.enterStudio')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
};
