import React from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { SeriesDto } from '@/services/series.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { Button, ButtonLink, EmptyState, PageHeader, Panel } from '@/shared/ui';
import { MyCollaborationsPanel } from '@/shared/features/series-collaboration/MyCollaborationsPanel';

/**
 * COL-01: Tổng quan không gian viết riêng của Writer. Chỉ có Series và đề nghị hợp tác; không ê-kíp,
 * bảng việc, dung lượng hay doanh thu.
 */
export const PersonalWorkspaceOverview: React.FC<{
  workspaceId: string;
  workspaceName?: string;
  seriesList: SeriesDto[];
  loading: boolean;
  onCreateSeries: () => void;
}> = ({ workspaceId, workspaceName, seriesList, loading, onCreateSeries }) => {
  const { t } = useTranslation();
  return (
    <div
      className='mx-auto w-full max-w-[1100px] space-y-5 px-4 py-5 font-sans text-studio-ink md:px-8'
      data-testid='personal-workspace-overview'
    >
      <PageHeader
        title={workspaceName || t('workspace.personal.title')}
        description={t('workspace.personal.desc')}
        actions={
          <Button
            variant='primary'
            size='sm'
            leadingIcon={<Plus aria-hidden='true' />}
            onClick={onCreateSeries}
            data-testid='btn-create-series'
          >
            {t('workspace.personal.newSeries')}
          </Button>
        }
      />
      <Panel
        title={t('workspace.personal.seriesTitle')}
        icon={BookOpen}
        count={loading ? undefined : seriesList.length}
        loading={loading}
      >
        {seriesList.length === 0 ? (
          <EmptyState
            size='sm'
            title={t('workspace.personal.emptyTitle')}
            description={t('workspace.personal.emptyDesc')}
            actionLabel={t('workspace.personal.newSeries')}
            onAction={onCreateSeries}
          />
        ) : (
          <ul className='divide-y divide-studio-line-soft'>
            {seriesList.map((s) => (
              <li key={s.id} className='flex items-center justify-between gap-3 py-2.5'>
                <div className='min-w-0'>
                  <p className='truncate text-sm font-bold text-studio-ink'>{s.title}</p>
                  <p className='text-xs text-studio-ink-subtle'>
                    {t('workspace.personal.chapters', { count: s.chaptersCount ?? 0 })}
                  </p>
                </div>
                <ButtonLink
                  to={buildSeriesOverviewUrl(workspaceId, s.id)}
                  size='sm'
                  variant='secondary'
                  data-testid={`personal-open-series-${s.id}`}
                >
                  {t('workspace.personal.openSeries')}
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <MyCollaborationsPanel />
    </div>
  );
};
