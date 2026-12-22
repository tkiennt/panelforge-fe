import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  BookOpen,
  PenTool,
  ArrowRight,
  Bookmark,
  ChevronDown,
  Trophy,
  Flame,
  Library,
  Wallet,
  User,
  Compass,
  LogOut,
  Bell,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { catalogService, type PublicSeriesDto } from '@/services/catalog.service';
import { readerLibraryService, type ReaderLibraryDto } from '@/services/readerLibrary.service';
import { SeriesCover } from '@/shared/components/SeriesCover';
import { ReaderInterfaceLanguage } from '@/roles/reader/components/ReaderLanguagePicker';
import {
  distinctGenres,
  pickFeatured,
  latestChapters,
  sortByLatestUpdate,
} from '@/roles/reader/components/catalogSections';
import { catalogReadPath, catalogSeriesPath } from '@/roles/reader/readerPaths';
import hero from './hero.jpg';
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
    <form
      role='search'
      onSubmit={(event) => {
        event.preventDefault();
        navigate(target);
      }}
    >
      <Search />
      <input
        type='search'
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={t('home.search')}
        aria-label={t('home.search')}
      />
      {query && (
        <div className='matches'>
          {matches.map((s) => (
            <Link key={s.id} to={catalogSeriesPath(s.id)} state={back}>
              {s.title}
            </Link>
          ))}
          <Link to={target}>
            {t('home.more')} <ArrowRight />
          </Link>
        </div>
      )}
    </form>
  );
}

function ReadLink({ series, showChapters }: { series: PublicSeriesDto; showChapters?: boolean }) {
  const { t } = useTranslation('landing');
  const { data } = useQuery({
    queryKey: ['home', 'chapters', series.id],
    queryFn: () => catalogService.getPublicSeriesDetail(series.id),
  });
  const chapters = latestChapters(data?.chapters, data?.chapters?.length ?? 0);
  const first = chapters.at(-1);
  return (
    <>
      <Link
        className='read'
        to={first ? catalogReadPath(first.id) : catalogSeriesPath(series.id)}
        state={back}
      >
        {t('home.now')} <ArrowRight />
      </Link>
      {showChapters && chapters.length > 1 && (
        <div className='recent'>
          {chapters.slice(0, 3).map((c) => (
            <Link key={c.id} to={catalogReadPath(c.id)} state={back}>
              <span>{t('home.chapter', { count: c.chapterNumber })}</span>
              <small>{c.title?.replace(/^(?:Chương|Chapter)\s+\d+\s*[:–-]\s*/i, '')}</small>
              <ArrowRight />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

interface Props {
  signedIn: boolean;
  userId?: string;
  studioPath: string;
  onLogout: () => void;
}
export default function HomePage({ signedIn, userId, studioPath, onLogout }: Props) {
  const { t } = useTranslation('landing');
  const navigate = useNavigate();
  const client = useQueryClient();
  const [genre, setGenre] = useState('');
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
  const featured = series.length > 2 ? pickFeatured(series) : null;
  const visible = series
    .filter((s) => (filter ? s.genre?.trim() === filter : s.id !== featured?.id))
    .slice(0, 6);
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
  return (
    <div className='pf-home'>
      <header>
        <div className='wrap bar'>
          <Link className='brand' to='/'>
            <svg viewBox='0 0 256 256' fill='currentColor' aria-hidden='true'>
              <path d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z' />
              <path fill='#ff742e' d='M112 160H224V224H112Z' />
            </svg>
            PanelForge
          </Link>
          <nav>
            <Link to='/catalog' className='active'>
              {t('home.explore')}
            </Link>
            <Link to={ranking}>{t('home.rank')}</Link>
            <Link to='/catalog/pricing'>{t('home.pricing')}</Link>
          </nav>
          <ComicSearch series={series} />
          <ReaderInterfaceLanguage />
          <Link className='later' to='/catalog/library' aria-label={t('home.library')}>
            <Bookmark />
          </Link>
          {signedIn ? (
            <>
              <Link to='/catalog/notifications' aria-label={t('home.notifications')}>
                <Bell />
              </Link>
              <Link className='profile' to='/catalog/profile' aria-label={t('home.profile')}>
                <User />
              </Link>
              <button aria-label={t('home.logout')} onClick={onLogout}>
                <LogOut />
              </button>
            </>
          ) : (
            <Link to='/login'>{t('nav.login')}</Link>
          )}
          <Link className='btn primary small' to={studioPath}>
            <PenTool />
            {t('home.studio')}
          </Link>
        </div>
      </header>
      <main>
        <section className={'hero' + (featured ? '' : ' plain')}>
          <img src={hero} alt={t('home.art')} fetchPriority='high' />
          <div className='wrap stage'>
            <div className='intro'>
              <div className='kicker'>{t('home.kicker')}</div>
              <h1>
                {t('home.read')}
                <br />
                <em>{t('home.create')}</em>
              </h1>
              <p>{t('home.intro')}</p>
              <div className='actions'>
                <Link className='btn primary' to='/catalog'>
                  <BookOpen />
                  {t('home.browse')}
                </Link>
                <Link className='btn' to={studioPath}>
                  <PenTool />
                  {t('home.studio')}
                </Link>
              </div>
            </div>
            {featured && (
              <div className='spot'>
                <Link to={catalogSeriesPath(featured.id)} state={back}>
                  <span>
                    <Flame />
                    {t('home.featured')}
                  </span>
                  <strong>{featured.title}</strong>
                </Link>
                <ReadLink series={featured} />
              </div>
            )}
          </div>
        </section>
        <section className='wrap shelf'>
          <div className='toolbar'>
            <h2>{t('home.latest')}</h2>
            <div className='filters'>
              {genres.length > 1 && (
                <label>
                  <select
                    aria-label={t('home.genres')}
                    value={filter}
                    onChange={(e) => setGenre(e.target.value)}
                  >
                    <option value=''>{t('home.genres')}</option>
                    {genres.map((g) => (
                      <option key={g}>{g}</option>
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
          <div className={'grid' + (visible.length <= 2 ? ' compact' : '')}>
            {visible.map((s) => {
              const saved = signedIn && !!library.data?.readLater.includes(s.id);
              return (
                <article key={s.id}>
                  <Link to={catalogSeriesPath(s.id)} state={back}>
                    <SeriesCover title={s.title} coverUrl={s.coverUrl} className='cover'>
                      <span className='count'>
                        {t('home.chapters', { count: s.publishedChapterCount })}
                      </span>
                    </SeriesCover>
                    <div className='info'>
                      <strong>{s.title}</strong>
                      <small>{[s.studioName, s.genre].filter(Boolean).join(' · ')}</small>
                      {visible.length <= 2 && s.synopsis && <p>{s.synopsis}</p>}
                    </div>
                  </Link>
                  <button
                    className='save'
                    aria-label={t('home.later') + ' · ' + s.title}
                    aria-pressed={saved}
                    disabled={signedIn && (!library.data || save.isPending)}
                    onClick={() =>
                      signedIn
                        ? save.mutate({ id: s.id, add: !saved })
                        : navigate('/login?redirect=%2F')
                    }
                  >
                    <Bookmark fill={saved ? 'currentColor' : 'none'} />
                  </button>
                  {visible.length <= 2 && (
                    <ReadLink series={s} showChapters={visible.length === 1} />
                  )}
                </article>
              );
            })}
          </div>
        </section>
        <section className='wrap studio'>
          <div>
            <div className='kicker'>PanelForge Studio</div>
            <h2>{t('home.studioTitle')}</h2>
            <p>{t('home.studioBody')}</p>
            <Link className='btn primary' to='/catalog/pricing'>
              {t('home.plans')} <ArrowRight />
            </Link>
          </div>
          <div className='art'>
            {['sketch', 'ink', 'color'].map((x) => (
              <img
                key={x}
                alt={t('home.' + x)}
                loading='lazy'
                src={'/images/landing/journey-' + x + '.webp'}
              />
            ))}
          </div>
        </section>
      </main>
      <footer className='wrap'>
        <Link to='/terms'>{t('home.terms')}</Link>
        <Link to='/catalog'>
          {t('home.catalog')} <ArrowRight />
        </Link>
      </footer>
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
