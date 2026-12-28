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
import { buildSeriesPath } from '@/app/routePaths';
import { Badge, Button, PageHeader, Tabs } from '@/shared/ui';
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

const TAB_LABEL_KEY: Record<SeriesHeaderTab, string> = {
  overview: 'navigation.seriesHeader.tabs.overview',
  'script-pool': 'navigation.seriesHeader.tabs.scriptPool',
  story: 'navigation.seriesHeader.tabs.story',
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
  const { data: pool } = useQuery({
    queryKey: ['script-pool', seriesId],
    queryFn: () => scriptPoolService.get(seriesId),
    enabled: Boolean(seriesId) && !isPersonal && tabs.includes('script-pool'),
  });
  const poolCount = pool?.chapters.length ?? 0;
  // COL-16: Producer sửa ở Tổng quan studio; Writer có `canEditBasics` sửa tên, mô tả, bìa ở đây.
  const canEditBasics = Boolean(series?.canEditBasics) && role !== 'PRODUCER';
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

  return (
    <>
      <div
        className={cn('px-7 pt-5 max-md:px-4 max-md:pt-4', !isPersonal && 'lg:pt-3')}
        data-testid='series-header'
      >
        {isPersonal ? (
          <PageHeader
            titleInTopbar
            title={series?.title ?? ''}
            eyebrow={t('navigation.seriesHeader.eyebrow')}
            description={metaItems.length > 0 ? metaContent : undefined}
            actions={<div className='flex flex-wrap items-center gap-2'>{actionButtons}</div>}
          />
        ) : (
          /* Series riêng: Tổng quan, Cốt truyện, Bible đều nằm ở sidebar (spec V3 §13). */
          <div className='relative lg:flex lg:items-center lg:gap-4 lg:border-b lg:border-studio-line-soft'>
            <div className='flex flex-col gap-3 border-b border-head-line pb-4 pt-1 sm:flex-row sm:items-center sm:justify-between v3:border-studio-ink v3:sm:items-end lg:contents'>
              <div className='min-w-0 lg:contents'>
                <PageHeader
                  titleInTopbar
                  accentRule={false}
                  title={series?.title ?? ''}
                  className='border-b-0 p-0 lg:sr-only'
                />
                {metaItems.length > 0 && (
                  <p
                    title={metaText}
                    className='mt-1 text-sm text-studio-ink-muted lg:order-2 lg:mt-0 lg:ml-auto lg:min-w-0 lg:truncate lg:text-xs'
                  >
                    {metaContent}
                  </p>
                )}
              </div>
              <div
                className={cn(
                  'flex shrink-0 flex-wrap items-center gap-2 lg:order-3 lg:flex-nowrap',
                  metaItems.length === 0 && 'lg:ml-auto',
                )}
              >
                {actionButtons}
              </div>
            </div>
            <Tabs
              className='mt-3 lg:order-1 lg:mt-0 lg:-mb-px lg:self-end lg:shrink-0 lg:border-b-0'
              aria-label={t('navigation.seriesHeader.tabsLabel')}
              value={activeTab ?? 'overview'}
              onChange={(tab) => navigate(buildSeriesPath(workspaceId, seriesId, tab))}
              items={tabs.map((tab) => ({
                id: tab,
                label: t(TAB_LABEL_KEY[tab]),
                count: tab === 'script-pool' && poolCount > 0 ? poolCount : undefined,
                testId: `series-header-tab-${tab}`,
              }))}
            />
          </div>
        )}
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
