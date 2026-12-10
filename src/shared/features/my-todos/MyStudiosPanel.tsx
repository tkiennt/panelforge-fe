import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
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
}

/** CTR-03 cấp 1 ⑥: mỗi studio một dòng — vai gộp, số việc mở, hạn gần nhất, nút vào studio. */
export const MyStudiosPanel: React.FC<MyStudiosPanelProps> = ({
  studios,
  loading,
  error,
  onRetry,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  if (!loading && !error && studios.length === 0) return null;
  return (
    <Panel
      title={t('workspace.myWorkHub.activeStudios')}
      icon={Building2}
      count={loading || error ? undefined : studios.length}
      loading={loading}
      data-testid='my-studios'
    >
      {error ? (
        <BlockError message={error} onRetry={onRetry} testId='my-studios-error' />
      ) : (
        <ul className='divide-y divide-studio-line-soft'>
          {studios.map((s) => (
            <li
              key={s.workspaceId}
              className='flex flex-wrap items-center gap-x-3 gap-y-1 py-2'
              data-testid={`my-studio-${s.workspaceId}`}
            >
              <div className='min-w-0 flex-1'>
                <p className='truncate text-sm font-bold text-studio-ink'>{s.workspaceName}</p>
                <div className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-studio-ink-subtle'>
                  <RoleCountChips roles={s.roles} />
                  <span>{t('workspace.myWorkHub.openCount', { count: s.openTodos })}</span>
                  {s.nextDueDate && (() => {
                    const due = describeTodoDeadline(s.nextDueDate);
                    return due.kind === 'overdue' ? (
                      <span className='font-semibold text-rose-700'>
                        {t('workspace.myWorkHub.overdue')} ({formatWorkDeadline(s.nextDueDate, lang)})
                      </span>
                    ) : (
                      <span>
                        {t('workspace.myWorkHub.due', {
                          date: formatWorkDeadline(s.nextDueDate, lang),
                        })}
                      </span>
                    );
                  })()}
                </div>
              </div>
              <Button
                size='sm'
                variant='secondary'
                onClick={() => navigate(buildStudioOverviewUrl(s.workspaceId))}
              >
                {t('workspace.myWorkHub.enterStudio')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};
