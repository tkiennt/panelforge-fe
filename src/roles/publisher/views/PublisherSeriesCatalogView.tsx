import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { publisherPaths } from '../lib/publisherPaths';
import { BookOpen, ChevronRight, ArrowUpDown, X } from 'lucide-react';
import { publisherService } from '@/services/publisher.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import {
  Button,
  ButtonLink,
  EmptyState,
  Pagination,
  Panel,
  SearchInput,
  Tabs,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { workDeadlineBucket, formatWorkDeadline } from '@/shared/lib/workDisplay';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';

interface PublisherSeriesCatalogViewProps {
  onShowToast?: (title: string, desc: string) => void;
}

type FilterTab = 'all' | 'needs_review' | 'scheduled';
type SortOption = 'latest' | 'az';

const RELEASE_PREVIEW_SIZE = 8;
const CATALOG_PAGE_SIZE = 20;

export const PublisherSeriesCatalogView: React.FC<PublisherSeriesCatalogViewProps> = () => {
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

  const seriesList = catalog.data ?? [];
  const seriesPage = useClientPagination(
    seriesList,
    CATALOG_PAGE_SIZE,
    `${activeTab}|${search}|${sortBy}`,
  );

  return (
    <div className='min-w-0 space-y-4 px-4 py-4 md:px-7 md:pt-5 md:pb-10 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_a]:min-h-10 max-sm:[&_input:not([type=checkbox]):not([type=radio])]:min-h-10 max-sm:[&_select]:min-h-10'>
      <header className='flex flex-wrap gap-2 items-center justify-between'>
        <h1 className='text-xl font-bold'>{t('catalog.title')}</h1>
        <div className='flex items-center gap-2.5 flex-wrap'>
          <Button
            variant='secondary'
            onClick={() => navigate('/catalog')}
            leadingIcon={<BookOpen />}
          >
            {t('catalog.publicCatalog')}
          </Button>
        </div>
      </header>

      {selectedWorkspaceId && (
        <Panel
          title={t('desk.title')}
          count={releaseQueue.isSuccess ? releaseQueue.data.totalCount || undefined : undefined}
          loading={releaseQueue.isPending}
          emphasis='frame'
          actions={
            <ButtonLink
              to={publisherPaths.queue(selectedWorkspaceId)}
              size='sm'
              variant={releaseQueue.data?.totalCount ? 'primary' : 'secondary'}
            >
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
                    <p className='text-xs text-studio-ink-muted'>{chapter.seriesTitle}</p>
                    <p
                      className={
                        workDeadlineBucket(chapter.targetReleaseDate) === 'overdue'
                          ? 'text-xs text-studio-danger'
                          : 'text-xs text-studio-ink-muted'
                      }
                    >
                      {chapter.targetReleaseDate &&
                        t('desk.targetReleaseDate', {
                          date: formatWorkDeadline(chapter.targetReleaseDate, lang),
                        })}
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

      <section className='border border-studio-ink bg-studio-paper-pure'>
        <Tabs
          className='px-3 max-sm:[&_button]:px-1.5 max-sm:[&_button]:text-xs'
          idPrefix='catalog'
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
            },
            {
              id: 'scheduled',
              label: t('catalog.tabScheduled'),
            },
          ]}
        />
        <div
          role='tabpanel'
          id={`catalog-panel-${activeTab}`}
          aria-labelledby={`catalog-tab-${activeTab}`}
        >
          <div className='p-4 border-b border-studio-line-soft'>
            <div className='flex flex-wrap items-center gap-3 flex-1'>
              {/* Search */}
              <SearchInput
                type='text'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t('catalog.searchPlaceholder')}
                placeholder={t('catalog.searchPlaceholder')}
                clearLabel={t('common.clear')}
                onClear={() => setSearchQuery('')}
                className='flex-1 min-w-[220px]'
              />

              {/* Sort Dropdown */}
              <div className='flex items-center gap-1.5 max-sm:w-full max-sm:[&_select]:flex-1'>
                <ArrowUpDown className='w-4 h-4 text-studio-ink-subtle shrink-0' />
                <select
                  aria-label={t('catalog.sort')}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className='text-xs font-medium bg-studio-paper-pure border border-studio-line-control rounded-none px-3 py-2 text-studio-ink focus:outline-none focus:ring-2 focus:ring-studio-accent/30 cursor-pointer min-w-[140px]'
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

          {catalog.isPending ? (
            <div role='status' className='py-6 text-center text-studio-ink-muted space-y-3'>
              <Spinner size='xl' tone='brand' className='mx-auto' />
              <p className='text-xs font-semibold'>{t('catalog.loading')}</p>
            </div>
          ) : catalog.isError ? (
            <InlineRetry
              block
              message={t('catalog.loadErrorTitle')}
              onRetry={() => void catalog.refetch()}
              data-testid='publisher-catalog-error'
            />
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
            <div>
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
                    s.publishedChaptersCount > 0 &&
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
                        className='w-12 shrink-0 overflow-hidden rounded-none border border-studio-line-soft bg-studio-hover aspect-[3/4] flex items-center justify-center'
                      >
                        {coverSrc ? (
                          <AuthenticatedImage
                            src={coverSrc}
                            alt=''
                            loading='lazy'
                            className='h-full w-full object-cover'
                            fallback={<BookOpen className='h-5 w-5 text-studio-ink-subtle' />}
                          />
                        ) : (
                          <BookOpen className='h-5 w-5 text-studio-ink-subtle' />
                        )}
                      </Link>
                      <div className='min-w-[12rem] flex-1 space-y-0.5'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <Link
                            to={seriesHref}
                            className='focus-ring inline-flex min-w-10 items-center font-semibold text-sm text-studio-ink hover:underline [overflow-wrap:anywhere]'
                          >
                            {s.title}
                          </Link>
                          {s.approvedChaptersCount > 0 && (
                            <StatusText tone='todo'>
                              {t('catalog.pendingBadge', { count: s.approvedChaptersCount })}
                            </StatusText>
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
                        variant='secondary'
                        trailingIcon={<ChevronRight />}
                        className='ml-auto max-sm:w-full'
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
      </section>
    </div>
  );
};
