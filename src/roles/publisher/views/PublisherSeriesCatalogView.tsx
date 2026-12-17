import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { publisherPaths } from '../lib/publisherPaths';
import { BookMarked, BookOpen, ChevronRight, ArrowUpDown, X } from 'lucide-react';
import { publisherService } from '@/services/publisher.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import {
  Badge,
  Button,
  ButtonLink,
  EmptyState,
  PageHeader,
  Pagination,
  Panel,
  SearchInput,
  SegTabs,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

interface PublisherSeriesCatalogViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

type FilterTab = 'all' | 'needs_review' | 'scheduled';
type SortOption = 'latest' | 'az';

const RELEASE_PREVIEW_SIZE = 8;
const CATALOG_PAGE_SIZE = 20;

export const PublisherSeriesCatalogView: React.FC<PublisherSeriesCatalogViewProps> = ({
  onShowToast,
}) => {
  const navigate = useNavigate();
  const { t, lang } = useTranslation('publisher');

  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  // Spec Q44: Tổng quan studio của Publisher, phạm vi là Studio trên đường dẫn.
  const { workspaceId: selectedWorkspaceId = '' } = useParams<{ workspaceId: string }>();
  const [sortBy, setSortBy] = useState<SortOption>('latest');
  const search = searchQuery.trim();
  const releaseQueue = useQuery({
    queryKey: ['publisher', selectedWorkspaceId, 'pending-chapters'],
    queryFn: () =>
      publisherService.getChapters({
        workspaceId: selectedWorkspaceId,
        status: 'ChapterApproved',
        pageIndex: 1,
        pageSize: RELEASE_PREVIEW_SIZE,
      }),
    enabled: Boolean(selectedWorkspaceId),
  });

  const catalog = useQuery({
    queryKey: ['publisher', selectedWorkspaceId, 'catalog', activeTab, search, sortBy],
    queryFn: () =>
      publisherService.getSeries({
        filter: activeTab === 'all' ? undefined : activeTab,
        workspaceId: selectedWorkspaceId || undefined,
        search: search || undefined,
        sortBy,
      }),
  });

  useEffect(() => {
    if (catalog.error && onShowToast) {
      onShowToast(t('catalog.loadErrorTitle'), catalog.error.message);
    }
  }, [catalog.error, onShowToast, t]);

  const seriesList = catalog.data ?? [];
  const seriesPage = useClientPagination(
    seriesList,
    CATALOG_PAGE_SIZE,
    `${activeTab}|${search}|${sortBy}`,
  );

  return (
    <div className='min-h-full bg-studio-paper p-4 sm:p-6 lg:p-8 space-y-6'>
      {/* Top Banner */}
      <PageHeader
        variant='card'
        icon={<BookMarked className='w-6 h-6' />}
        title={t('catalog.title')}
        description={t('catalog.subtitle')}
        actions={
          <div className='flex items-center gap-2.5 flex-wrap'>
            <Button
              variant='secondary'
              size='sm'
              onClick={() => navigate('/catalog')}
              leadingIcon={<BookOpen className='w-3.5 h-3.5 text-studio-ink-subtle' />}
            >
              {t('catalog.publicCatalog')}
            </Button>
          </div>
        }
      />

      {selectedWorkspaceId && (
        <Panel
          title={t('desk.title')}
          count={releaseQueue.isSuccess ? releaseQueue.data.totalCount : undefined}
          loading={releaseQueue.isPending}
          emphasis={releaseQueue.data?.items.length ? 'attention' : 'default'}
          actions={
            <ButtonLink to={publisherPaths.queue(selectedWorkspaceId)} size='sm' variant='ghost'>
              {t('catalog.openReleaseQueue')}
            </ButtonLink>
          }
          data-testid='publisher-studio-release-queue'
        >
          {releaseQueue.isSuccess &&
            releaseQueue.data.totalCount > releaseQueue.data.items.length && (
              <p className='pb-2 text-xs text-studio-ink-muted'>
                {t('overviewScope.studio', { count: releaseQueue.data.items.length })}
              </p>
            )}
          {releaseQueue.isError ? (
            <InlineRetry
              block
              message={t('desk.loadErrorTitle')}
              onRetry={() => void releaseQueue.refetch()}
            />
          ) : releaseQueue.data?.items.length ? (
            <ul className='divide-y divide-studio-line-soft'>
              {releaseQueue.data.items.map((chapter) => (
                <li
                  key={chapter.id}
                  className='flex flex-wrap items-center justify-between gap-2 py-2.5'
                >
                  <div className='min-w-0'>
                    <p className='text-sm font-semibold text-studio-ink'>
                      {t('desk.chapterNumber', { number: chapter.chapterNumber })}
                      {chapter.title && ` · ${chapter.title}`}
                    </p>
                    <p className='text-xs text-studio-ink-muted'>
                      {chapter.seriesTitle}
                      {chapter.targetReleaseDate &&
                        ` · ${t('desk.targetReleaseDate', {
                          date: formatWorkDeadline(chapter.targetReleaseDate, lang),
                        })}`}
                    </p>
                  </div>
                  <ButtonLink
                    to={`${publisherPaths.chapter(selectedWorkspaceId, chapter.seriesId, chapter.id)}?section=editions`}
                    size='sm'
                    variant='secondary'
                  >
                    {t('catalog.openEditionPricing')}
                  </ButtonLink>
                </li>
              ))}
            </ul>
          ) : releaseQueue.isSuccess ? (
            <EmptyState size='sm' title={t('desk.emptyApprovedTitle')} />
          ) : null}
        </Panel>
      )}

      {/* Filter Tabs and Search Bar */}
      <div className='bg-studio-zone border border-studio-line-card rounded-2xl p-4 space-y-4'>
        {/* Tabs */}
        <div className='-mx-1 overflow-x-auto px-1'>
          <SegTabs
            aria-label={t('catalog.title')}
            value={activeTab}
            onChange={(id) => setActiveTab(id as FilterTab)}
            items={[
              {
                id: 'all',
                label: t('catalog.tabAll'),
              },
              {
                id: 'needs_review',
                label: t('catalog.tabNeedsReview'),
                count: releaseQueue.isSuccess ? releaseQueue.data.totalCount : undefined,
              },
              {
                id: 'scheduled',
                label: t('catalog.tabScheduled'),
              },
            ]}
          />
        </div>

        {/* Search, Studio dropdown, Sort dropdown */}
        <div className='flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3'>
          <div className='flex flex-wrap items-center gap-3 flex-1'>
            {/* Search */}
            <SearchInput
              type='text'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('catalog.searchPlaceholder')}
              clearLabel={t('common.clear')}
              onClear={() => setSearchQuery('')}
              className='flex-1 min-w-[220px]'
            />

            {/* Sort Dropdown */}
            <div className='flex items-center gap-1.5'>
              <ArrowUpDown className='w-4 h-4 text-studio-ink-subtle shrink-0' />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className='text-xs font-medium bg-studio-paper-pure border border-studio-line-control rounded-xl px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[140px]'
              >
                <option value='latest'>{t('catalog.sortLatest')}</option>
                <option value='az'>{t('catalog.sortAZ')}</option>
              </select>
            </div>

            {searchQuery && (
              <Button size='sm' onClick={() => setSearchQuery('')} leadingIcon={<X />}>
                {t('shared.clearFilter')}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Series Grid (2-column layout like Manga catalog) */}
      {catalog.isPending ? (
        <div
          role='status'
          className='bg-studio-paper-card border border-studio-line rounded-2xl p-16 text-center text-studio-ink-muted space-y-3 shadow-2xs'
        >
          <Spinner size='xl' tone='brand' className='mx-auto' />
          <p className='text-xs font-semibold'>{t('catalog.loading')}</p>
        </div>
      ) : catalog.isError ? (
        <Panel title={t('catalog.title')}>
          <InlineRetry
            block
            message={t('catalog.loadErrorTitle')}
            onRetry={() => void catalog.refetch()}
            data-testid='publisher-catalog-error'
          />
        </Panel>
      ) : seriesList.length === 0 ? (
        <EmptyState
          size='sm'
          title={t(
            search
              ? 'catalog.emptyTitle'
              : activeTab === 'needs_review'
                ? 'catalog.emptyNeedsReview'
                : activeTab === 'scheduled'
                  ? 'catalog.emptyScheduled'
                  : 'catalog.emptyStudio',
          )}
          data-testid='publisher-catalog-empty'
        />
      ) : (
        <div className='rounded-2xl border border-studio-line bg-studio-paper-card shadow-2xs'>
          <ul
            className='divide-y divide-studio-line-soft px-4'
            data-testid='publisher-catalog-list'
          >
            {seriesPage.pageItems.map((s) => {
              const seriesTargetId = s.seriesId || s.id;
              const seriesHref = publisherPaths.series(selectedWorkspaceId, seriesTargetId);
              const coverSrc = s.coverImageUrl || s.coverUrl;
              const genres = s.genres?.length ? s.genres.join(', ') : s.genre;
              const meta = [
                genres,
                !s.ageRating || s.ageRating === 'All' ? t('detail.ageAll') : s.ageRating,
              ].filter(Boolean);
              const progress = [
                t('catalog.publishedLine', { count: s.publishedChaptersCount }),
                s.latestChapter
                  ? t('catalog.latestLine', {
                      number: s.latestChapter.chapterNumber,
                      title: s.latestChapter.title || t('catalog.finalVersion'),
                    })
                  : t('catalog.noChaptersYet'),
                s.latestChapter?.updatedAt &&
                  new Intl.DateTimeFormat(lang).format(new Date(s.latestChapter.updatedAt)),
              ].filter(Boolean);

              return (
                <li
                  key={seriesTargetId}
                  className='flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5'
                >
                  <Link
                    to={seriesHref}
                    tabIndex={-1}
                    aria-hidden='true'
                    className='w-12 shrink-0 overflow-hidden rounded-md border border-studio-line-soft bg-studio-paper-warm aspect-[3/4] flex items-center justify-center'
                  >
                    {coverSrc ? (
                      <AuthenticatedImage
                        src={coverSrc}
                        alt=''
                        loading='lazy'
                        className='h-full w-full object-cover'
                        fallback={<BookOpen className='h-5 w-5 text-studio-ink-faint' />}
                      />
                    ) : (
                      <BookOpen className='h-5 w-5 text-studio-ink-faint' />
                    )}
                  </Link>
                  <div className='min-w-[12rem] flex-1 space-y-0.5'>
                    <div className='flex flex-wrap items-center gap-2'>
                      <Link
                        to={seriesHref}
                        className='focus-ring rounded font-serif text-base font-bold text-studio-ink hover:text-studio-accent-text'
                      >
                        {s.title}
                      </Link>
                      {s.approvedChaptersCount > 0 && (
                        <Badge tone='brand' size='sm'>
                          {t('catalog.pendingBadge', { count: s.approvedChaptersCount })}
                        </Badge>
                      )}
                    </div>
                    <p className='text-xs text-studio-ink-muted'>{meta.join(' · ')}</p>
                    <p className='text-xs text-studio-ink-muted tabular-nums'>
                      {progress.join(' · ')}
                    </p>
                  </div>
                  <ButtonLink
                    to={seriesHref}
                    size='sm'
                    variant={s.approvedChaptersCount > 0 ? 'primary' : 'secondary'}
                    trailingIcon={<ChevronRight />}
                    className='ml-auto'
                  >
                    {s.approvedChaptersCount > 0
                      ? t('catalog.manageAndReview')
                      : t('catalog.openSeries')}
                  </ButtonLink>
                </li>
              );
            })}
          </ul>
          {seriesPage.totalPages > 1 && (
            <Pagination
              page={seriesPage.page}
              totalPages={seriesPage.totalPages}
              onPageChange={seriesPage.setPage}
              shown={seriesPage.pageItems.length}
              total={seriesPage.total}
              unit={t('catalog.seriesUnit')}
            />
          )}
        </div>
      )}
    </div>
  );
};
