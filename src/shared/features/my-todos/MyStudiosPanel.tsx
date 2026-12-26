import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button, Panel, Pressable } from '@/shared/ui';
import { buildStudioOverviewUrl } from '@/app/routePaths';
import { formatWorkDeadline, workRoleLabel } from '@/shared/lib/workDisplay';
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
  /** `flat`: đầu mục 48px gạch mực, hàng 60px vuông, chọn bằng viền mực + ô vuông đen. */
  flat?: boolean;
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
  flat = false,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  if (!loading && !error && studios.length === 0) return null;

  if (flat) {
    const title = t(
      onSelect ? 'workspace.myWorkHub.byStudio' : 'workspace.myWorkHub.activeStudios',
    );
    const plainRoles = (s: MyStudioSummary) =>
      s.roles
        .map((r) => `${workRoleLabel(r.role, lang)}${r.count > 1 ? ` ×${r.count}` : ''}`)
        .join(' · ');

    const flatDetails = (s: MyStudioSummary) => {
      const due = s.nextDueDate ? describeTodoDeadline(s.nextDueDate) : null;
      return (
        <span className='block min-w-0'>
          <span className='block truncate text-sm font-bold text-studio-ink'>
            {s.workspaceName}
          </span>
          <span className='mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-studio-ink-muted'>
            {s.roles.length > 0 && <span>{plainRoles(s)}</span>}
            {s.roles.length > 0 && <span aria-hidden='true'>·</span>}
            <span>{t('workspace.myWorkHub.openCount', { count: s.openTodos })}</span>
            {s.nextDueDate && due && (
              <>
                <span aria-hidden='true'>·</span>
                {due.kind === 'overdue' ? (
                  <span className='font-semibold text-studio-danger'>
                    {t('workspace.myWorkHub.overdue')} {formatWorkDeadline(s.nextDueDate, lang)}
                  </span>
                ) : (
                  <span>
                    {t('workspace.myWorkHub.due', {
                      date: formatWorkDeadline(s.nextDueDate, lang),
                    })}
                  </span>
                )}
              </>
            )}
          </span>
        </span>
      );
    };

    return (
      <section className='min-w-0' data-testid='my-studios' aria-busy={loading || undefined}>
        <div className='flex min-h-12 items-center gap-2.5 border-b border-studio-line'>
          <h2 className='text-lg font-bold leading-snug text-studio-ink'>{title}</h2>
          {!loading && !error && (
            <span className='text-control font-semibold tabular-nums text-studio-ink-muted'>
              {studios.length}
            </span>
          )}
        </div>
        {error ? (
          <div className='pt-3'>
            <BlockError message={error} onRetry={onRetry} testId='my-studios-error' />
          </div>
        ) : loading ? (
          <p className='py-4 text-xs text-studio-ink-muted' role='status'>
            {t('workspace.myWorkHub.loading')}
          </p>
        ) : (
          <ul className='divide-y divide-studio-line-soft border-b border-studio-line-soft'>
            {onSelect && (
              <li>
                <Pressable
                  type='button'
                  aria-pressed={selectedId === ''}
                  onClick={() => onSelect('')}
                  data-testid='my-studio-all'
                  className={cn(
                    'focus-ring flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-none px-2 py-2 text-left transition-colors hover:bg-studio-hover',
                    selectedId === '' && 'ring-1 ring-inset ring-studio-ink',
                  )}
                >
                  <span
                    aria-hidden='true'
                    className={cn(
                      'size-2 shrink-0',
                      selectedId === '' ? 'bg-studio-ink' : 'border border-studio-line',
                    )}
                  />
                  <span
                    className={cn(
                      'min-w-0 flex-1 text-sm text-studio-ink',
                      selectedId === '' ? 'font-bold' : 'font-medium',
                    )}
                  >
                    {t('workspace.myWorkHub.allStudios')}
                  </span>
                  {totalOpen !== undefined && (
                    <span className='shrink-0 text-xs tabular-nums text-studio-ink-muted'>
                      {t('workspace.myWorkHub.openCount', { count: totalOpen })}
                    </span>
                  )}
                </Pressable>
              </li>
            )}
            {studios.map((s) => {
              const active = selectedId === s.workspaceId;
              return (
                <li
                  key={s.workspaceId}
                  data-testid={`my-studio-${s.workspaceId}`}
                  className={cn(
                    'flex min-h-15 items-center gap-2',
                    !onSelect && 'flex-wrap justify-between px-1.5 py-2.5 hover:bg-studio-hover',
                  )}
                >
                  {onSelect ? (
                    <>
                      <Pressable
                        type='button'
                        aria-pressed={active}
                        onClick={() => onSelect(active ? '' : s.workspaceId)}
                        data-testid={`my-studio-filter-${s.workspaceId}`}
                        className={cn(
                          'focus-ring flex min-h-15 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-none px-2 py-2.5 text-left transition-colors hover:bg-studio-hover',
                          active && 'ring-1 ring-inset ring-studio-ink',
                        )}
                      >
                        <span
                          aria-hidden='true'
                          className={cn(
                            'size-2 shrink-0',
                            active ? 'bg-studio-ink' : 'border border-studio-line',
                          )}
                        />
                        {flatDetails(s)}
                      </Pressable>
                      <Pressable
                        type='button'
                        aria-label={t('workspace.myWorkHub.enterStudioNamed', {
                          name: s.workspaceName,
                        })}
                        title={t('workspace.myWorkHub.enterStudio')}
                        onClick={() => navigate(buildStudioOverviewUrl(s.workspaceId))}
                        className='focus-ring grid size-9 shrink-0 cursor-pointer place-items-center rounded-none text-studio-ink-muted transition-colors hover:bg-studio-hover hover:text-studio-ink'
                      >
                        <ArrowRight className='size-4' aria-hidden='true' />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <div className='min-w-0 flex-1'>{flatDetails(s)}</div>
                      <Pressable
                        type='button'
                        onClick={() => navigate(buildStudioOverviewUrl(s.workspaceId))}
                        className='focus-ring inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 px-1.5 text-xs font-semibold text-studio-ink hover:underline'
                      >
                        <span>{t('workspace.myWorkHub.enterStudio')}</span>
                        <ArrowRight className='size-3.5' aria-hidden='true' />
                      </Pressable>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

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
              <Pressable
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
              </Pressable>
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
                  <Pressable
                    type='button'
                    aria-pressed={active}
                    onClick={() => onSelect(active ? '' : s.workspaceId)}
                    className={rowClass(active)}
                    data-testid={`my-studio-filter-${s.workspaceId}`}
                  >
                    {details(s)}
                  </Pressable>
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
