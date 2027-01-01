import React from 'react';
import { Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PenLine, SlidersHorizontal, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { seriesService } from '@/services/series.service';
import { scriptPoolService } from '@/services/scriptPool.service';
import {
  isVerticalScroll,
  toReadingDirection,
} from '@/shared/features/chapter-reader/readingDirection';
import { buildBibleUrl, buildSeriesPath } from '@/app/routePaths';
import { Badge, Button, Pressable } from '@/shared/ui';
import {
  SeriesWorkSlotsDialog,
  countSlotHolders,
  useWorkSlots,
} from '@/shared/features/series-work/SeriesWorkSlotsDialog';
import { SeriesSchedulePolicyDialog } from '@/shared/features/series-work/SeriesSchedulePolicyDialog';
import { useAccountWorkspaces, useIsPersonalWorkspace } from '@/hooks/queries/useWorkspaces';
import { EditSeriesBasicsDialog } from './EditSeriesBasicsDialog';

export type SeriesHeaderTab = 'overview' | 'script-pool' | 'story';

/** Spec V3 §13: Kho kịch bản cho Producer, Writer, Editor (V-Q1 chốt 2026-12-16); Cốt truyện cho mọi vai. */
const SCRIPT_POOL_ROLES = new Set(['PRODUCER', 'WRITER', 'EDITOR']);

export const seriesHeaderTabs = (role: string): SeriesHeaderTab[] =>
  SCRIPT_POOL_ROLES.has(role) ? ['overview', 'script-pool', 'story'] : ['overview', 'story'];

const TAB_LABEL_KEY: Record<SeriesHeaderTab | 'bible', string> = {
  overview: 'navigation.seriesHeader.tabs.overview',
  'script-pool': 'navigation.seriesHeader.tabs.scriptPool',
  story: 'navigation.seriesHeader.tabs.story',
  bible: 'navigation.seriesHeader.tabs.bible',
};

/**
 * Thanh tiêu đề Series cấp 3 (RDS-V01, RDS-V02): tên Series, dải tab là route con, nút Phân việc (plan 41)
 * mở hộp khe việc cho Producer. `?crew=1` (đích chuyển hướng của route `crew` cũ) mở sẵn hộp.
 */
export const SeriesHeader: React.FC<{ role: string }> = ({ role }) => {
  const { t } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const crewOpen = search.get('crew') === '1';
  const isPersonal = useIsPersonalWorkspace(workspaceId);
  const [editOpen, setEditOpen] = React.useState(false);
  const [policyOpen, setPolicyOpen] = React.useState(false);

  const { data: series } = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const canAssignWork = role === 'PRODUCER' && !isPersonal;
  const { data: slots } = useWorkSlots(seriesId, canAssignWork);

  // Spec V3 §13: Writer không đi qua Studio nên tên Studio hiện thành nhãn của series.
  const { data: workspaces } = useAccountWorkspaces();
  const studioName =
    role === 'WRITER' && !isPersonal
      ? workspaces?.find((ws) => ws.id === workspaceId)?.name
      : undefined;
  const tabs = seriesHeaderTabs(role);
  const displayTabs: (SeriesHeaderTab | 'bible')[] = isPersonal
    ? ['overview', 'story', 'bible']
    : tabs;
  const { data: pool } = useQuery({
    queryKey: ['script-pool', seriesId],
    queryFn: () => scriptPoolService.get(seriesId),
    enabled: Boolean(seriesId) && !isPersonal && tabs.includes('script-pool'),
  });
  const poolCount = pool?.chapters.length ?? 0;
  // COL-16: Producer sửa ở Tổng quan studio; Writer có `canEditBasics` sửa tên, mô tả, bìa ở đây.
  const canEditBasics = Boolean(series?.canEditBasics) && role !== 'PRODUCER';
  const getTabPath = (tab: SeriesHeaderTab | 'bible') =>
    tab === 'bible'
      ? buildBibleUrl(workspaceId, seriesId)
      : buildSeriesPath(workspaceId, seriesId, tab);
  const activeTab = displayTabs.find((tab) => pathname === getTabPath(tab));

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

  // Dòng thông tin phụ: Studio (Writer), nguyên tác (COL-07), thể loại, hướng đọc, số chương.
  const metaItems: { key: string; text: string; node: React.ReactNode }[] = [];
  if (series) {
    if (studioName) {
      metaItems.push({
        key: 'studio',
        text: studioName,
        node: <span data-testid='series-studio-name'>{studioName}</span>,
      });
    }
    if (series.ownershipMode === 'CoProduced' && series.originAuthorName) {
      const originText = t('navigation.seriesHeader.originAuthor', {
        name: series.originAuthorName,
      });
      metaItems.push({
        key: 'origin',
        text: originText,
        node: <span data-testid='series-origin-author'>{originText}</span>,
      });
    }
    if (series.genre) {
      metaItems.push({ key: 'genre', text: series.genre, node: series.genre });
    }
    // COL-19: hướng đọc chỉ chọn khi Studio nhận hợp tác, không gian viết riêng chưa có.
    if (series.readerLayout && !isPersonal) {
      const readingText = t(
        `navigation.seriesHeader.reading.${
          isVerticalScroll(series.readerLayout)
            ? 'VerticalScroll'
            : toReadingDirection(series.readingDirection)
        }`,
      );
      metaItems.push({ key: 'reading', text: readingText, node: readingText });
    }
    if (typeof series.chaptersCount === 'number') {
      const chaptersText = t('navigation.seriesHeader.chapters', { count: series.chaptersCount });
      metaItems.push({ key: 'chapters', text: chaptersText, node: chaptersText });
    }
  }
  const metaText = metaItems.map((item) => item.text).join(' · ');
  const metaContent = metaItems.map((item, index) => (
    <React.Fragment key={item.key}>
      {index > 0 && ' · '}
      {item.node}
    </React.Fragment>
  ));

  const holderCount = countSlotHolders(slots);

  const actionButtons = (
    <>
      {canEditBasics && series && (
        <Button
          variant='secondary'
          size='sm'
          onClick={() => setEditOpen(true)}
          leadingIcon={<PenLine className='w-4 h-4' aria-hidden='true' />}
          data-testid='series-header-edit-basics'
        >
          {t('navigation.seriesHeader.editBasics.button')}
        </Button>
      )}
      {canAssignWork && (
        <>
          <Button
            variant='secondary'
            size='sm'
            onClick={() => setCrewOpen(true)}
            leadingIcon={<Users className='w-4 h-4' aria-hidden='true' />}
            aria-label={t('navigation.seriesHeader.workSlotsButtonLabel', { count: holderCount })}
            data-testid='series-header-work-slots'
          >
            {t('navigation.seriesHeader.workSlots')}
            {slots && (
              <Badge size='sm' data-testid='series-header-work-slots-count'>
                {holderCount}
              </Badge>
            )}
          </Button>
          <Button
            variant='secondary'
            size='sm'
            onClick={() => setPolicyOpen(true)}
            leadingIcon={<SlidersHorizontal className='w-4 h-4' aria-hidden='true' />}
            aria-label={t('navigation.seriesHeader.schedulePolicyButtonLabel')}
            data-testid='series-header-schedule-policy'
          >
            {t('navigation.seriesHeader.schedulePolicy')}
          </Button>
        </>
      )}
    </>
  );

  const ownershipStyle = isPersonal
    ? {
        label: t('navigation.seriesHeader.ownership.personal'),
        text: 'text-studio-ink-subtle',
        dot: 'bg-studio-line-control',
      }
    : series?.ownershipMode === 'CoProduced'
      ? {
          label: t('navigation.seriesHeader.ownership.coProduced'),
          text: 'text-studio-accent-text',
          dot: 'bg-studio-accent',
        }
      : {
          label: t('navigation.seriesHeader.ownership.studioOwned'),
          text: 'text-studio-ink-muted',
          dot: 'bg-studio-ink-muted',
        };

  return (
    <>
      <div className='px-7 pt-5 max-md:px-4 max-md:pt-4' data-testid='series-header'>
        <div className='flex flex-col justify-between gap-4 border-b border-studio-line pb-5 md:flex-row md:items-end'>
          <div className='min-w-0 flex-1'>
            <div className='mb-1 flex flex-wrap items-center gap-2 text-xs'>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 font-medium whitespace-nowrap',
                  ownershipStyle.text,
                )}
              >
                <span
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', ownershipStyle.dot)}
                  aria-hidden='true'
                />
                {ownershipStyle.label}
              </span>
              {metaItems.length > 0 && (
                <>
                  <span className='text-studio-ink-faint' aria-hidden='true'>
                    ·
                  </span>
                  <p title={metaText} className='min-w-0 text-xs text-studio-ink-subtle'>
                    {metaContent}
                  </p>
                </>
              )}
            </div>
            <h1 className='font-serif text-2xl font-bold text-studio-ink'>{series?.title ?? ''}</h1>
            {series?.synopsis && (
              <p className='mt-1 max-w-2xl text-sm text-studio-ink-muted'>{series.synopsis}</p>
            )}
          </div>
          {(canEditBasics || canAssignWork) && (
            <div className='flex shrink-0 flex-wrap items-center gap-2'>{actionButtons}</div>
          )}
        </div>
        <div
          role='tablist'
          aria-label={t('navigation.seriesHeader.tabsLabel')}
          className='mt-1 flex items-center gap-7 overflow-x-auto border-b border-studio-line'
        >
          {displayTabs.map((tab) => {
            const selected = (activeTab ?? 'overview') === tab;
            return (
              <Pressable
                key={tab}
                type='button'
                role='tab'
                aria-selected={selected}
                data-testid={`series-header-tab-${tab}`}
                onClick={() => navigate(getTabPath(tab))}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 border-b-2 py-3 text-sm font-medium whitespace-nowrap transition-colors',
                  selected
                    ? 'border-studio-accent text-studio-ink'
                    : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
                )}
              >
                <span>{t(TAB_LABEL_KEY[tab])}</span>
                {tab === 'script-pool' && poolCount > 0 && (
                  <span className='font-mono text-xs text-studio-ink-subtle'>{poolCount}</span>
                )}
              </Pressable>
            );
          })}
        </div>
      </div>
      <Outlet />
      {series && editOpen && (
        <EditSeriesBasicsDialog
          series={series}
          isOpen
          allowCover={!isPersonal}
          onClose={() => setEditOpen(false)}
        />
      )}
      <SeriesWorkSlotsDialog
        isOpen={crewOpen && canAssignWork}
        onClose={() => setCrewOpen(false)}
        seriesId={seriesId}
      />
      <SeriesSchedulePolicyDialog
        isOpen={policyOpen && canAssignWork}
        onClose={() => setPolicyOpen(false)}
        seriesId={seriesId}
        series={series}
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
