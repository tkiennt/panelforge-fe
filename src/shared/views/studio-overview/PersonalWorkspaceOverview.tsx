import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { SeriesDto } from '@/services/series.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  IconButton,
  PageHeader,
  Skeleton,
} from '@/shared/ui';
import { MyCollaborationsPanel } from '@/shared/features/series-collaboration/MyCollaborationsPanel';
import { ProposeCollaborationDialog } from '@/shared/features/series-collaboration/ProposeCollaborationDialog';
import { StudioChaptersTable } from '@/shared/features/series-collaboration/StudioChaptersTable';
import {
  openCollaborationOf,
  useMyCollaborations,
} from '@/shared/features/series-collaboration/useMyCollaborations';

/**
 * COL-01: Tổng quan không gian viết riêng của Writer. Chỉ có Series và đề nghị hợp tác; không ê-kíp,
 * bảng việc, dung lượng hay doanh thu.
 */
export const PersonalWorkspaceOverview: React.FC<{
  workspaceId: string;
  ownerName?: string;
  seriesList: SeriesDto[];
  loading: boolean;
  onCreateSeries: () => void;
}> = ({ workspaceId, ownerName, seriesList, loading, onCreateSeries }) => {
  const { t } = useTranslation();
  const collaborations = useMyCollaborations();
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [proposing, setProposing] = useState<SeriesDto | null>(null);

  const row = (s: SeriesDto) => {
    const open = openCollaborationOf(collaborations.data ?? [], s.id);
    const active = open?.status === 'Active';
    const expanded = active && !closed[s.id];
    return (
      <li key={s.id}>
        <Card as='article' aria-label={s.title} data-testid={`personal-series-${s.id}`}>
          <div className='flex flex-wrap items-center justify-between gap-3 p-4'>
            <div className='flex min-w-0 items-center gap-2'>
              {active && (
                <IconButton
                  size='sm'
                  aria-label={t('workspace.collab.mine.chaptersOf', { title: s.title })}
                  aria-expanded={expanded}
                  onClick={() => setClosed((prev) => ({ ...prev, [s.id]: expanded }))}
                  icon={
                    expanded ? (
                      <ChevronDown aria-hidden='true' />
                    ) : (
                      <ChevronRight aria-hidden='true' />
                    )
                  }
                />
              )}
              <div className='min-w-0'>
                <h3 className='truncate text-base font-semibold text-studio-ink'>{s.title}</h3>
                <p className='text-xs text-studio-ink-muted'>
                  {t('workspace.personal.chapters', { count: s.chaptersCount ?? 0 })}
                </p>
              </div>
            </div>
            <div className='flex flex-wrap items-center gap-2'>
              {collaborations.isSuccess && (
                <Badge tone={active ? 'success' : open ? 'warning' : 'neutral'}>
                  {open
                    ? t(`workspace.personal.collab.${open.status}`, { studio: open.studioName })
                    : t('workspace.personal.collab.none')}
                </Badge>
              )}
              {collaborations.isSuccess && !open && (
                <Button
                  size='sm'
                  onClick={() => setProposing(s)}
                  data-testid={`personal-propose-${s.id}`}
                >
                  {t('workspace.collab.propose.button')}
                </Button>
              )}
              <ButtonLink
                to={buildSeriesOverviewUrl(workspaceId, s.id)}
                size='sm'
                variant='secondary'
                aria-label={`${t('workspace.personal.openSeries')}: ${s.title}`}
                data-testid={`personal-open-series-${s.id}`}
              >
                {t('workspace.personal.openShort')}
              </ButtonLink>
            </div>
          </div>
          {expanded && <StudioChaptersTable seriesId={s.id} seriesTitle={s.title} />}
        </Card>
      </li>
    );
  };

  return (
    <div
      className='mx-auto w-full max-w-[1160px] space-y-6 px-8 py-6 text-studio-ink'
      data-testid='personal-workspace-overview'
    >
      <PageHeader
        eyebrow={t('workspace.personal.title')}
        title={
          ownerName
            ? t('workspace.personal.deskOf', { name: ownerName })
            : t('workspace.personal.title')
        }
        description={t('workspace.personal.textOnly')}
      />
      <div className='grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_350px]'>
        <section
          aria-label={t('workspace.personal.seriesTitle')}
          className='min-w-0 space-y-3'
          aria-busy={loading}
        >
          <div className='flex items-center justify-between gap-3'>
            <h2 className='text-lg font-semibold text-studio-ink'>
              {t('workspace.personal.seriesTitle')}
            </h2>
            <Button variant='primary' onClick={onCreateSeries} data-testid='btn-create-series'>
              {t('workspace.personal.newSeries')}
            </Button>
          </div>
          {loading ? (
            <Skeleton className='h-20 w-full rounded-xl' />
          ) : seriesList.length === 0 ? (
            <EmptyState
              title={t('workspace.personal.emptyTitle')}
              description={t('workspace.personal.emptyDesc')}
            />
          ) : (
            <ul className='space-y-2'>{seriesList.map(row)}</ul>
          )}
        </section>
        <MyCollaborationsPanel />
      </div>
      {proposing && (
        <ProposeCollaborationDialog
          isOpen
          onClose={() => setProposing(null)}
          seriesId={proposing.id}
          seriesTitle={proposing.title}
        />
      )}
    </div>
  );
};
