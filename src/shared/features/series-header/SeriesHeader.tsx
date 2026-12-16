import React from 'react';
import { Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { seriesService } from '@/services/series.service';
import { buildSeriesPath } from '@/app/routePaths';
import { Badge, Button, PageHeader, Tabs } from '@/shared/ui';
import { SeriesCrewDialog } from '@/shared/features/series-crew/SeriesCrewDialog';

export type SeriesHeaderTab = 'overview' | 'script-pool' | 'story';

/** Spec V3 §13: Kho kịch bản cho Producer, Writer, Editor (V-Q1 chốt 2026-12-16); Cốt truyện cho mọi vai. */
const SCRIPT_POOL_ROLES = new Set(['PRODUCER', 'WRITER', 'EDITOR']);

export const seriesHeaderTabs = (role: string): SeriesHeaderTab[] =>
  SCRIPT_POOL_ROLES.has(role) ? ['overview', 'script-pool', 'story'] : ['overview', 'story'];

const TAB_LABEL_KEY: Record<SeriesHeaderTab, string> = {
  overview: 'navigation.seriesHeader.tabs.overview',
  'script-pool': 'navigation.seriesHeader.tabs.scriptPool',
  story: 'navigation.seriesHeader.tabs.story',
};

/**
 * Thanh tiêu đề Series cấp 3 (RDS-V01, RDS-V02): tên Series, dải tab là route con, nút Ê-kíp mở popup.
 * Dùng làm route layout bọc ba tab; `?crew=1` (đích chuyển hướng của route `crew` cũ) mở sẵn popup.
 */
export const SeriesHeader: React.FC<{ role: string }> = ({ role }) => {
  const { t } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const crewOpen = search.get('crew') === '1';

  const { data: series } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const { data: members } = useQuery({
    queryKey: ['series-members', seriesId],
    queryFn: () => seriesService.getSeriesMembers(workspaceId, seriesId),
    enabled: Boolean(seriesId),
  });

  const tabs = seriesHeaderTabs(role);
  const activeTab = tabs.find((tab) => pathname === buildSeriesPath(workspaceId, seriesId, tab));

  const setCrewOpen = (open: boolean) =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (open) next.set('crew', '1');
        else next.delete('crew');
        return next;
      },
      { replace: true },
    );

  const memberCount = members?.length ?? 0;

  return (
    <>
      <div className='px-7 pt-5 max-md:px-4 max-md:pt-4' data-testid='series-header'>
        <PageHeader
          title={series?.title ?? ''}
          actions={
            <Button
              variant='secondary'
              size='sm'
              onClick={() => setCrewOpen(true)}
              leadingIcon={<Users className='w-4 h-4' aria-hidden='true' />}
              aria-label={t('navigation.seriesHeader.crewButtonLabel', { count: memberCount })}
              data-testid='series-header-crew'
            >
              {t('navigation.seriesHeader.crew')}
              {members && (
                <Badge size='sm' data-testid='series-header-crew-count'>
                  {memberCount}
                </Badge>
              )}
            </Button>
          }
        />
        <Tabs
          className='mt-3'
          aria-label={t('navigation.seriesHeader.tabsLabel')}
          value={activeTab ?? 'overview'}
          onChange={(tab) => navigate(buildSeriesPath(workspaceId, seriesId, tab))}
          items={tabs.map((tab) => ({
            id: tab,
            label: t(TAB_LABEL_KEY[tab]),
            testId: `series-header-tab-${tab}`,
          }))}
        />
      </div>
      <Outlet />
      <SeriesCrewDialog
        isOpen={crewOpen}
        onClose={() => setCrewOpen(false)}
        workspaceId={workspaceId}
        seriesId={seriesId}
        seriesTitle={series?.title ?? ''}
        canManage={role === 'PRODUCER'}
        onMembersChanged={() =>
          void queryClient.invalidateQueries({ queryKey: ['series-members', seriesId] })
        }
      />
    </>
  );
};

/** Khung trống của tab Kho kịch bản và Cốt truyện; nội dung làm ở TASK-93.12 và TASK-93.7. */
export const SeriesTabPlaceholder: React.FC<{ tab: 'script-pool' | 'story' }> = ({ tab }) => {
  const { t } = useTranslation();
  return (
    <div className='px-7 pt-5 pb-10 max-md:p-4' data-testid={`series-tab-${tab}`}>
      <p className='text-sm text-studio-ink-muted'>
        {t(
          tab === 'story'
            ? 'navigation.seriesHeader.storyEmpty'
            : 'navigation.seriesHeader.scriptPoolEmpty',
        )}
      </p>
    </div>
  );
};

export default SeriesHeader;
