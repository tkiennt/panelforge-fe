import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  ArrowRight,
  Bookmark,
  ChevronDown,
  Trophy,
  Library,
  Wallet,
  User,
  Compass,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatGenre } from '@/roles/reader/genreLabel';
import { catalogService, type PublicSeriesDto } from '@/services/catalog.service';
import { readerLibraryService, type ReaderLibraryDto } from '@/services/readerLibrary.service';
import { SiteHeader } from '@/roles/reader/layout/SiteHeader';
import {
  distinctGenres,
  pickFeatured,
  latestChapters,
  sortByLatestUpdate,
} from '@/roles/reader/components/catalogSections';
import { catalogReadPath, catalogSeriesPath } from '@/roles/reader/readerPaths';
import { HeroLine } from './HeroLine';
import { HomeStory } from './HomeStory';
import { BrushButton, InkFrame, InkSearchInput } from './Ink';
import { WetInkButton } from './WetInkButton';
import { useScrollActs } from './useScrollActs';
import artist from './art/artist.webp';
import flight from './art/flight.webp';
import story from './art/story.webp';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { SiteFooter } from '@/shared/components/SiteFooter';
import './home.css';

const browse = '/catalog?tab=browse';
const ranking = '/catalog?tab=ranking';
const back = { catalogBackTo: '/' };
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd');

function ComicSearch({ series }: { series: PublicSeriesDto[] }) {
  const { t } = useTranslation('landing');
  const [value, setValue] = useState('');
  const navigate = useNavigate();
  const query = value.trim();
  const target = query ? browse + '&q=' + encodeURIComponent(query) : browse;
  const matches = query
    ? series
        .filter((s) => fold(s.title + ' ' + (s.synopsis ?? '')).includes(fold(query)))
        .slice(0, 4)
    : [];
  return (
    <InkSearchInput
      label={t('home.search')}
      value={value}
      onChange={setValue}
      onSubmit={() => navigate(target)}
    >
      {query && (
        <>
          {matches.map((s) => (
            <Link key={s.id} to={catalogSeriesPath(s.id)} state={back}>
              {s.title}
            </Link>
          ))}
          <Link to={target}>
            {t('home.more')} <ArrowRight />
          </Link>
        </>
      )}
    </InkSearchInput>
  );
}

function publicationDate(value: string | null | undefined, lang: string, short = false) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const date = new Intl.DateTimeFormat(lang, {
    day: '2-digit',
    month: '2-digit',
    year: short ? undefined : 'numeric',
  }).format(new Date(value));
  // Tiếng Việt viết ngày-tháng bằng gạch nối (07-12) nhưng ngày đủ năm bằng gạch chéo: thống nhất gạch chéo.
  return date.replace('-', '/');
}

function ReadLink({
  series,
  showChapters,
  children,
}: {
  series: PublicSeriesDto;
  showChapters: boolean;
  children: ReactNode;
}) {
  const { t, lang } = useTranslation('landing');
  const { data, isPending, isError } = useQuery({
    queryKey: ['home', 'chapters', series.id],
    queryFn: () => catalogService.getPublicSeriesDetail(series.id),
  });
  const chapters = latestChapters(data?.chapters, data?.chapters?.length ?? 0);
  const first = chapters.at(-1);
  const price = new Intl.NumberFormat(lang, { style: 'currency', currency: 'VND' });
  return (
    <>
      {showChapters && (
        <div
          className='shelf-chapters'
          style={{
            gridTemplateRows: `repeat(${Math.min(series.publishedChapterCount, 4)}, minmax(47px, auto))`,
          }}
        >
          {isPending && <p role='status'>{t('landingReader.drawer.loading')}</p>}
          {isError && !data && <p>{t('landingReader.drawer.error')}</p>}
          {chapters.slice(0, 4).map((c) => {
            const free = c.isFree ?? (!c.priceVnd && !c.isLocked && !c.isUnlocked);
            const access = free
              ? t('workspace.reader.catalog.free')
              : c.isUnlocked
                ? t('workspace.reader.catalog.unlocked')
                : c.priceVnd
                  ? price.format(c.priceVnd)
                  : t('landingReader.catalog.badgePaid');
            return (
              <Link key={c.id} to={catalogReadPath(c.id)} state={back}>
                <b>{t('home.chapter', { count: c.chapterNumber })}</b>
                <span>{c.title?.replace(/^(?:Chương|Chapter)\s+\d+\s*[:–-]\s*/i, '')}</span>
                <small>
                  {[publicationDate(c.publishedAt, lang, true), access].filter(Boolean).join(' · ')}
                </small>
              </Link>
            );
          })}
        </div>
      )}
      <div className='shelf-actions'>
        <Link
          className='read'
          to={first ? catalogReadPath(first.id) : catalogSeriesPath(series.id)}
          state={back}
        >
          {t('home.now')} <ArrowRight />
        </Link>
        {children}
      </div>
    </>
  );
}

function FeaturedPanel({ series, children }: { series: PublicSeriesDto; children: ReactNode }) {
  const { t } = useTranslation('landing');
  const format = series.format?.trim().toLowerCase();
  const label =
    format === 'manga'
      ? t('landingReader.catalog.formatManga')
      : format === 'webtoon'
        ? t('landingReader.catalog.formatWebtoon')
        : null;
  const path = catalogSeriesPath(series.id);
  return (
    <article className='shelf-panel shelf-feature'>
      <Link className='shelf-art' to={path} state={back}>
        <SeriesCover className='shelf-cover' title={series.title} coverUrl={series.coverUrl} />
      </Link>
      <div className='shelf-info'>
        <Link className='shelf-summary' to={path} state={back}>
          <div className='shelf-tags'>
            <span>{t('home.featured')}</span>
            {label && <span>{label.toUpperCase()}</span>}
          </div>
          <h3>{series.title}</h3>
          {series.synopsis && <p>{series.synopsis}</p>}
        </Link>
        <ReadLink series={series} showChapters>
          {children}
        </ReadLink>
      </div>
    </article>
  );
}

interface Props {
  signedIn: boolean;
  userId?: string;
  studioPath: string;
  onLogout: () => void;
}
export default function HomePage({ signedIn, userId, studioPath, onLogout }: Props) {
  const { t, lang } = useTranslation('landing');
  const navigate = useNavigate();
  const client = useQueryClient();
  const [genre, setGenre] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useScrollActs(root);
  useEffect(() => {
    const previous = document.title;
    const meta = document.querySelector('meta[name="description"]');
    const description = meta?.getAttribute('content');
    document.title = t('pageTitle');
    meta?.setAttribute('content', t('pageMetaDesc'));
    return () => {
      document.title = previous;
      if (description != null) meta?.setAttribute('content', description);
    };
  }, [t]);
  const catalog = useQuery({
    queryKey: ['home', 'series'],
    queryFn: () => catalogService.getPublicSeries({ pageIndex: 1, pageSize: 50 }),
    refetchOnMount: 'always',
  });
  const series = sortByLatestUpdate(catalog.data?.items ?? []);
  const genres = distinctGenres(series);
  const filter = genres.length > 1 && genres.includes(genre) ? genre : '';
  const featured = !filter && series.length > 2 ? pickFeatured(series) : null;
  const visible = series
    .filter((s) => (filter ? s.genre?.trim() === filter : s.id !== featured?.id))
    .slice(0, featured ? 4 : 6);
  const libraryKey = ['home', 'library', userId];
  const library = useQuery({
    queryKey: libraryKey,
    queryFn: () => readerLibraryService.get(),
    enabled: signedIn,
    gcTime: 0,
    staleTime: 0,
  });
  const save = useMutation({
    mutationFn: ({ id, add }: { id: string; add: boolean }) =>
      readerLibraryService.set('read-later', id, add),
    onSuccess: (_, { id, add }) =>
      client.setQueryData<ReaderLibraryDto>(
        libraryKey,
        (old) =>
          old && {
            ...old,
            readLater: add ? [...old.readLater, id] : old.readLater.filter((x) => x !== id),
          },
      ),
  });
  function saveButton(s: PublicSeriesDto) {
    const saved = signedIn && !!library.data?.readLater.includes(s.id);
    return (
      <button
        className='save'
        aria-label={t('home.later') + ' · ' + s.title}
        aria-pressed={saved}
        disabled={signedIn && (!library.data || save.isPending)}
        onClick={() =>
          signedIn ? save.mutate({ id: s.id, add: !saved }) : navigate('/login?redirect=%2F')
        }
      >
        <Bookmark fill={saved ? 'currentColor' : 'none'} />
      </button>
    );
  }
  return (
    <div className='pf-home' ref={root}>
      <SiteHeader
        signedIn={signedIn}
        studioPath={studioPath}
        onLogout={onLogout}
        search={<ComicSearch series={series} />}
      />
      <main>
        <section className='hero' data-act='pin'>
          <div className='hero-stage'>
            <div className='hero-frame'>
              <img className='distant' src={flight} alt='' />
              <HeroLine />
              <div className='wrap intro'>
                <h1>
                  {t('home.read')}
                  <br />
                  <em>{t('home.create')}</em>
                </h1>
                <p>{t('home.intro')}</p>
                <div className='actions'>
                  <BrushButton tone='flame' to='/catalog'>
                    <BookOpen />
                    {t('home.browse')}
                  </BrushButton>
                  <WetInkButton to={studioPath}>{t('home.studio')}</WetInkButton>
                </div>
              </div>
              <div className='drawing'>
                <div className='pen'>
                  <img src={artist} alt={t('home.art')} fetchPriority='high' />
                </div>
              </div>
              <div className='manuscript proof' aria-hidden='true'>
                <img src={story} alt='' />
              </div>
              <div className='manuscript final-page' aria-hidden='true'>
                <img src={story} alt='' />
              </div>
              <img className='flyby' src={flight} alt='' />
            </div>
          </div>
        </section>
        <section className='wrap shelf'>
          <div className='toolbar'>
            <h2>
              <svg
                className='shelf-flow'
                viewBox='0 0 430 172'
                preserveAspectRatio='none'
                aria-hidden='true'
              >
                <path d='M392 34C402 62 432 128 392 152C330 172 150 160 4 168' />
              </svg>
              <span>{t('home.latest')}</span>
            </h2>
            <div className='filters'>
              {genres.length > 1 && (
                <label>
                  <InkFrame />
                  <select
                    aria-label={t('home.genres')}
                    value={filter}
                    onChange={(e) => setGenre(e.target.value)}
                  >
                    <option value=''>{t('home.genres')}</option>
                    {genres.map((g) => (
                      <option key={g} value={g}>
                        {formatGenre(g, lang)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              <Link to={browse}>
                {t('home.all')}
                <ArrowRight />
              </Link>
            </div>
          </div>
          {catalog.isPending ? (
            <p role='status'>{t('home.loading')}</p>
          ) : catalog.isError && !catalog.data ? (
            <p role='alert'>
              {t('home.error')} <button onClick={() => catalog.refetch()}>{t('home.retry')}</button>
            </p>
          ) : !series.length ? (
            <p>{t('home.empty')}</p>
          ) : null}
          {signedIn && library.isError && (
            <p role='alert'>
              {t('errors.services.readerLibrary.loadFailed')}{' '}
              <button onClick={() => library.refetch()}>{t('home.retry')}</button>
            </p>
          )}
          {save.isError && <p role='alert'>{t('errors.services.readerLibrary.updateFailed')}</p>}
          <div className={featured ? 'shelf-body' : 'shelf-grid'}>
            {featured && (
              <FeaturedPanel key={featured.id} series={featured}>
                {saveButton(featured)}
              </FeaturedPanel>
            )}
            <div className='shelf-list'>
              {visible.map((s) => (
                <article className='shelf-panel shelf-mini' key={s.id}>
                  <Link
                    className='shelf-detail'
                    to={catalogSeriesPath(s.id)}
                    state={back}
                    aria-label={s.title}
                  >
                    <SeriesCover className='shelf-cover' title={s.title} coverUrl={s.coverUrl} />
                    <div>
                      <h3>{s.title}</h3>
                      <small>
                        {[s.studioName, formatGenre(s.genre, lang)].filter(Boolean).join(' · ')}
                      </small>
                      <small>
                        {[
                          t('home.chapters', { count: s.publishedChapterCount }),
                          publicationDate(s.latestPublishedAt, lang),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </div>
                  </Link>
                  {!featured && visible.length <= 2 ? (
                    <ReadLink series={s} showChapters={visible.length === 1}>
                      {saveButton(s)}
                    </ReadLink>
                  ) : (
                    saveButton(s)
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>
        <HomeStory studioPath={studioPath} />
      </main>
      <SiteFooter signedIn={signedIn} studioPath={studioPath} />
      <div className='mobile'>
        <Link to='/catalog'>
          <Compass />
          {t('home.explore')}
        </Link>
        <Link to={ranking}>
          <Trophy />
          {t('home.rank')}
        </Link>
        <Link to='/catalog/library'>
          <Library />
          {t('home.library')}
        </Link>
        <Link to='/catalog/wallet'>
          <Wallet />
          {t('home.wallet')}
        </Link>
        <Link to='/catalog/profile'>
          <User />
          {t('home.profile')}
        </Link>
      </div>
    </div>
  );
}
