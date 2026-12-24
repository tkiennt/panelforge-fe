import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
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
import { ReaderInterfaceLanguage } from '@/roles/reader/components/ReaderLanguagePicker';
import {
  distinctGenres,
  pickFeatured,
  latestChapters,
  sortByLatestUpdate,
} from '@/roles/reader/components/catalogSections';
import { catalogReadPath, catalogSeriesPath } from '@/roles/reader/readerPaths';
import { HomeStory } from './HomeStory';
import { BrushButton, InkFrame, InkSearchInput, InkUnderline } from './Ink';
import { useScrollActs } from './useScrollActs';
import artist from './art/artist.webp';
import flight from './art/flight.webp';
import story from './art/story.webp';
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
    </InkSearchInput>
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
        <InkFrame />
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

const Brand = () => (
  <Link className='brand' to='/'>
    <svg viewBox='0 0 256 256' fill='currentColor' aria-hidden='true'>
      <path d='M32 32H96V224H32Z M112 32H168A56 56 0 0 1 168 144H112Z' />
      <path className='brand-mark' d='M112 160H224V224H112Z' />
    </svg>
    PanelForge
  </Link>
);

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
    <div className='pf-home' ref={root}>
      <header>
        <div className='wrap bar'>
          <Brand />
          <nav>
            <Link to='/catalog' className='active'>
              {t('home.explore')}
            </Link>
            <Link to={ranking}>{t('home.rank')}</Link>
            <Link to='/catalog/pricing'>{t('home.pricing')}</Link>
          </nav>
          <ComicSearch series={series} />
          <div className='lang-ink'>
            <InkFrame shape='tight' />
            <ReaderInterfaceLanguage />
          </div>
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
            <Link className='login' to='/login'>
              {t('nav.login')}
              <InkUnderline />
            </Link>
          )}
          <BrushButton tone='ink' compact to={studioPath}>
            <PenTool />
            {t('home.studio')}
          </BrushButton>
        </div>
      </header>
      <main>
        <section className='hero' data-act='pin'>
          <div className='hero-stage'>
            <div className='hero-frame'>
              <img className='distant' src={flight} alt='' />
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
                  <BrushButton tone='ink' to={studioPath}>
                    <PenTool />
                    {t('home.studio')}
                  </BrushButton>
                </div>
              </div>
              <div className='drawing'>
                <div className='pen'>
                  <img src={artist} alt={t('home.art')} fetchPriority='high' />
                  <svg viewBox='0 0 1000 1000' fill='none' aria-hidden='true'>
                    <path
                      pathLength='1'
                      d='M14 949 C-280 1180 -1090 983 -904 641 S-203 650 -532 814 S-671 175 -57 302 Q388 396 733 92'
                    />
                  </svg>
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
            <h2>{t('home.latest')}</h2>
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
          <div className={'shelf-body' + (featured ? '' : ' solo')}>
            {featured && (
              <div className='spot'>
                <Link to={catalogSeriesPath(featured.id)} state={back}>
                  <span>
                    <Flame />
                    {t('home.featured')}
                  </span>
                  <strong>{featured.title}</strong>
                  {featured.synopsis && <p>{featured.synopsis}</p>}
                </Link>
                <ReadLink series={featured} />
              </div>
            )}
            <div className='rows'>
              {visible.map((s) => {
                const saved = signedIn && !!library.data?.readLater.includes(s.id);
                return (
                  <article key={s.id}>
                    <Link to={catalogSeriesPath(s.id)} state={back}>
                      <strong>{s.title}</strong>
                      <small>
                        {[
                          s.studioName,
                          s.genre,
                          t('home.chapters', { count: s.publishedChapterCount }),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </Link>
                    {visible.length <= 2 && (
                      <ReadLink series={s} showChapters={visible.length === 1} />
                    )}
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
                  </article>
                );
              })}
            </div>
          </div>
        </section>
        <HomeStory studioPath={studioPath} />
      </main>
      <footer>
        <div className='wrap foot-top'>
          <div>
            <Brand />
            <p>{t('home.intro')}</p>
          </div>
          <div>
            <h3>{t('home.footRead')}</h3>
            <ul>
              <li>
                <Link to='/catalog'>{t('home.catalog')}</Link>
              </li>
              <li>
                <Link to={ranking}>{t('home.rank')}</Link>
              </li>
              <li>
                <Link to='/catalog/library'>{t('home.library')}</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>{t('home.footCreate')}</h3>
            <ul>
              <li>
                <Link to={studioPath}>{t('home.studio')}</Link>
              </li>
              <li>
                <Link to='/catalog/pricing'>{t('home.pricing')}</Link>
              </li>
            </ul>
          </div>
          <div>
            <h3>{t('home.footAccount')}</h3>
            <ul>
              {signedIn ? (
                <>
                  <li>
                    <Link to='/catalog/profile'>{t('home.profile')}</Link>
                  </li>
                  <li>
                    <Link to='/catalog/wallet'>{t('home.wallet')}</Link>
                  </li>
                  <li>
                    <Link to='/catalog/notifications'>{t('home.notifications')}</Link>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <Link to='/login'>{t('nav.login')}</Link>
                  </li>
                  <li>
                    <Link to='/register'>{t('nav.register')}</Link>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>
        <div className='wrap foot-end'>
          <span>© PanelForge {new Date().getFullYear()}</span>
          <Link to='/terms'>{t('home.terms')}</Link>
        </div>
        <div className='giant' data-act='rise' aria-hidden='true'>
          {[...'Panel'].map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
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
