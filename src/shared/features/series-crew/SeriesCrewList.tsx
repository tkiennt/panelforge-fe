import React, { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService, type SeriesMemberDto } from '@/services/series.service';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Card } from '@/shared/ui';
import { AvatarInitials } from '@/shared/ui/dashboard';
import { getStoredCurrentUserId } from '@/types/workspace';
import { CrewRow, crewListClass } from './CrewRow';

export interface SeriesCrewColumn {
  key: string;
  header: React.ReactNode;
  render: (member: SeriesMemberDto) => React.ReactNode;
  className?: string;
}

interface SeriesCrewListProps {
  seriesId: string;
  /** Extra read-only columns after the member column (Editor shows chapter workload). */
  columns?: SeriesCrewColumn[];
  /** Caller-side loading state merged with the members query. */
  loading?: boolean;
  /** Caller-side error merged with the members query. */
  error?: unknown;
  /** Called on retry, in addition to refetching the members. */
  onRetry?: () => void;
}

/** Read-only series member list (name + series role). No add/edit/remove actions. */
export const SeriesCrewList: React.FC<SeriesCrewListProps> = ({
  seriesId,
  columns = [],
  loading = false,
  error,
  onRetry,
}) => {
  const { t } = useTranslation();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();

  const membersQuery = useQuery({
    queryKey: ['series-members', seriesId],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(seriesId),
  });

  const members = useMemo(
    () => (membersQuery.data ?? []).filter((m) => m.status === undefined || m.status === 'Active'),
    [membersQuery.data],
  );

  const roleLabel = (role: string | null | undefined) => {
    const raw = String(role ?? '');
    if (!raw) return '';
    return t(`workspace.shelf.role.${raw.toLowerCase()}`, raw);
  };

  const isLoading = membersQuery.isLoading || loading;
  const loadError = membersQuery.error ?? error;

  if (isLoading) return <Skeleton className='h-40 w-full' />;

  if (loadError) {
    return (
      <Alert
        tone='danger'
        title={t('production.seriesCrew.loadError', 'Không tải được nhân sự')}
        action={
          <Button
            size='sm'
            variant='secondary'
            onClick={() => {
              void membersQuery.refetch();
              onRetry?.();
            }}
          >
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      />
    );
  }

  if (members.length === 0) {
    return (
      <EmptyState
        icon={<Users className='h-4 w-4' aria-hidden='true' />}
        title={t('production.seriesCrew.emptyTitle', 'Series chưa có thành viên')}
        description={t(
          'production.seriesCrew.emptyDesc',
          'Producer thêm thành viên và phân công trong màn Nhân sự của series.',
        )}
      />
    );
  }

  if (columns.length === 0)
    return (
      <ul className={crewListClass}>
        {members.map((m) => (
          <CrewRow
            key={m.userId}
            id={m.userId}
            name={m.fullName}
            detail={m.email}
            avatarUrl={m.avatarUrl}
            tag={
              m.userId === getStoredCurrentUserId()
                ? t('production.producer.seriesMembersModal.you')
                : undefined
            }
          >
            <span className='text-sm text-studio-ink-muted'>{roleLabel(m.seriesRole)}</span>
          </CrewRow>
        ))}
      </ul>
    );

  return (
    <Card className='overflow-hidden p-0'>
      <div className='overflow-x-auto'>
        <table className={`w-full text-left text-sm ${columns.length > 0 ? 'min-w-[640px]' : ''}`}>
          {columns.length > 0 && (
            <thead>
              <tr className='border-b border-studio-line-soft text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'>
                <th className='px-4 py-2.5 font-medium'>
                  {t('production.seriesCrew.member', 'Thành viên')}
                </th>
                {columns.map((c) => (
                  <th key={c.key} className={c.className ?? 'p-2 font-medium'}>
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {members.map((m) => (
              <tr
                key={m.userId}
                className='border-b border-studio-line-soft last:border-b-0 dark:border-stone-800'
              >
                <td className='px-4 py-2.5'>
                  <span className='flex items-center gap-2'>
                    <AvatarInitials id={m.userId} name={m.fullName} />
                    <span>
                      <span className='block font-semibold text-studio-ink dark:text-stone-100'>
                        {m.fullName}
                      </span>
                      <span className='block text-xs text-studio-ink-subtle dark:text-stone-400'>
                        {roleLabel(m.seriesRole)}
                      </span>
                    </span>
                  </span>
                </td>
                {columns.map((c) => (
                  <td key={c.key} className='p-2 text-xs text-studio-ink-muted dark:text-stone-300'>
                    {c.render(m)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};
