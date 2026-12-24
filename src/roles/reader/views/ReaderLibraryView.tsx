import React, { useEffect, useMemo, useState } from 'react';
import { RevealGrid } from '../components/Reveal';
import { Link, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { Alert, ButtonLink, Pagination, Skeleton, Tabs, useClientPagination } from '@/shared/ui';
import readingArt from '../components/art/reading.webp';
import { catalogService, type PublicSeriesDto } from '@/services/catalog.service';
import {
  readerLibraryService,
  type LibraryList,
  type ReaderLibraryDto,
  type ReadingProgressDto,
} from '@/services/readerLibrary.service';
import { useTranslation } from '@/lib/i18n';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { catalogSeriesPath } from '../readerPaths';

type LibraryTab = 'following' | 'read-later' | 'favorites' | 'history';
/** 4 hàng bìa ở khổ 6 cột. */
const LIBRARY_PAGE_SIZE = 24;

interface SeriesInfo {
  id: string;
  title: string;
  studioName: string;
  coverUrl?: string | null;
}

/** Thư viện của độc giả, đồng bộ với app mobile qua /api/users/me/library. */
export const ReaderLibraryView: React.FC = () => {
  const { t, lang } = useTranslation();
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }), [lang]);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<LibraryTab>(() =>
    searchParams.get('tab') === 'history' ? 'history' : 'following',
  );
  const [library, setLibrary] = useState<ReaderLibraryDto | null>(null);
  // null = chưa tải xong thông tin bộ truyện: hiện khung chờ, không báo thư viện trống.
  const [series, setSeries] = useState<Map<string, SeriesInfo> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await readerLibraryService.get();
        if (!active) return;
        setLibrary(data);
        const ids = new Set([
          ...data.readLater,
          ...data.favorites,
          ...data.following.map((f) => f.seriesId),
          ...data.history.map((h) => h.seriesId),
        ]);
        // Bộ mới nhất có sẵn trong trang đầu catalog; bộ còn lại tải chi tiết từng bộ.
        const first = await catalogService.getPublicSeries({ pageIndex: 1, pageSize: 50 });
        const found = new Map<string, SeriesInfo>();
        first.items
          .filter((s: PublicSeriesDto) => ids.has(s.id))
          .forEach((s) => found.set(s.id, s));
        const missing = [...ids].filter((id) => !found.has(id));
        const details = await Promise.allSettled(
          missing.map((id) => catalogService.getPublicSeriesDetail(id)),
        );
        details.forEach((r) => {
          if (r.status === 'fulfilled') found.set(r.value.id, r.value);
        });
        if (active) setSeries(found);
      } catch (err) {
        if (active) setError((err as Error).message);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const remove = async (list: LibraryList, seriesId: string) => {
    setError(null);
    try {
      await readerLibraryService.set(list, seriesId, false);
      setLibrary(await readerLibraryService.get());
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const idsFor = (which: Exclude<LibraryTab, 'history'>): string[] =>
    !library
      ? []
      : which === 'following'
        ? library.following.map((f) => f.seriesId)
        : which === 'read-later'
          ? library.readLater
          : library.favorites;

  const tabs = [
    { id: 'following', label: t('workspace.reader.library.tabFollowing') },
    { id: 'read-later', label: t('workspace.reader.library.tabReadLater') },
    { id: 'favorites', label: t('workspace.reader.library.tabFavorites') },
    { id: 'history', label: t('workspace.reader.library.tabHistory') },
  ];

  // Bộ đã gỡ khỏi catalog (không còn chương phát hành) thì không hiện.
  const entries: { id: string; progress?: ReadingProgressDto }[] = !library
    ? []
    : tab === 'history'
      ? library.history.map((h) => ({ id: h.seriesId, progress: h }))
      : idsFor(tab).map((id) => ({ id }));
  const visible = series ? entries.filter((e) => series.has(e.id)) : [];
  const pages = useClientPagination(visible, LIBRARY_PAGE_SIZE, tab);

  const card = (info: SeriesInfo, caption?: React.ReactNode, list?: LibraryList) => {
    const { id } = info;
    return (
      <li key={id} className='relative'>
        <Link
          to={catalogSeriesPath(id)}
          state={{ catalogBackTo: '/catalog/library' }}
          className='group flex flex-col gap-2'
        >
          <SeriesCover title={info.title} coverUrl={info.coverUrl} className='shadow-xs' />
          <div className='min-w-0'>
            <p className='truncate text-sm font-semibold text-studio-ink group-hover:text-studio-accent-hover'>
              {info.title}
            </p>
            <p className='truncate text-xs text-studio-ink-subtle'>{caption ?? info.studioName}</p>
          </div>
        </Link>
        {list && (
          <button
            type='button'
            onClick={() => void remove(list, id)}
            className='absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-studio-paper-pure/90 text-studio-ink-muted shadow-xs hover:text-rose-700'
            aria-label={t('workspace.reader.library.remove', { title: info.title })}
          >
            <X className='w-4 h-4' aria-hidden='true' />
          </button>
        )}
      </li>
    );
  };

  return (
    <main className='pf-page pf-reader-main pf-reader-frame flex-1 space-y-6'>
      <h1>{t('workspace.reader.library.title')}</h1>
      <Tabs
        items={tabs}
        value={tab}
        onChange={(id) => setTab(id as LibraryTab)}
        aria-label={t('workspace.reader.library.title')}
      />
      {error && (
        <Alert tone='danger' className='text-sm'>
          {error}
        </Alert>
      )}
      {(!library || !series) && !error ? (
        <RevealGrid className='grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6'>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className='aspect-[3/4] w-full' />
          ))}
        </RevealGrid>
      ) : !series ? null : visible.length === 0 ? (
        <div className='pf-library-empty' data-testid='library-empty'>
          <div>
            <p>
              {t(
                tab === 'history'
                  ? 'workspace.reader.library.emptyHistory'
                  : 'workspace.reader.library.emptyDesc',
              )}
            </p>
            <ButtonLink to='/catalog' variant='primary'>
              {t('workspace.reader.library.browse')}
            </ButtonLink>
          </div>
          <img src={readingArt} alt='' loading='lazy' />
        </div>
      ) : (
        <div>
          <ul className='grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6'>
            {pages.pageItems.map(({ id, progress }) =>
              card(
                series.get(id)!,
                progress && (
                  <>
                    {t('workspace.reader.library.historyCaption', {
                      number: progress.chapterNumber,
                      page: progress.lastPageNumber,
                      total: progress.totalPages,
                    })}{' '}
                    ·{' '}
                    <time dateTime={progress.readAt}>
                      {dateFormat.format(new Date(progress.readAt))}
                    </time>
                  </>
                ),
                tab === 'history' ? undefined : tab,
              ),
            )}
          </ul>
          {pages.totalPages > 1 && (
            <Pagination
              className='mt-6 px-0'
              page={pages.page}
              totalPages={pages.totalPages}
              onPageChange={pages.setPage}
              shown={pages.pageItems.length}
              total={pages.total}
              unit={t('workspace.reader.library.seriesUnit')}
            />
          )}
        </div>
      )}
    </main>
  );
};
