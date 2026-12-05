import React, { useMemo } from 'react';
import { Eye } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Card } from '@/shared/ui';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { ScreentoneCover } from '@/shared/views/studio-overview/ScreentoneCover';

export type SeriesCompactStatus = 'completed' | 'pre-prod' | 'in-prod';

export interface SeriesCompactRow {
  id: string;
  title: string;
  /** Cover image; the grid variant draws a screentone cover when it is missing. */
  coverUrl?: string | null;
  /** Background class of the series colour dot. */
  colorClass: string;
  status: SeriesCompactStatus;
  statusLabel: string;
  formatLabel?: string | null;
  views?: number;
  isPending: boolean;
  isError: boolean;
  /** Chapter shown with its phase bar; null when there is none or its data failed. */
  currentChapter: { chapterNumber: number; prog: [number, number, number] } | null;
  activeCount: number;
  /** Tổng số chương của series; lưới dùng cho series đã hoàn thành thay cho "0 đang làm". */
  chapterCount?: number;
  /** Nearest due date (epoch ms) among unpublished chapters. */
  nearestDue: number | null;
  isDueOverdue: boolean;
  openCr: number | null;
  /** Thay ô "CR mở" bằng nội dung riêng của vai (vd Editor: số việc chờ mình duyệt). */
  attention?: React.ReactNode;
}

export interface SeriesCompactListProps {
  rows: SeriesCompactRow[];
  onOpen: (seriesId: string) => void;
  renderMenu?: (seriesId: string) => React.ReactNode;
  /** list = bảng gọn (mặc định), grid = lưới bìa 3:4 như trang chọn truyện của Reader. */
  variant?: 'list' | 'grid';
}

// Lưới bìa giống thư viện của Reader / màn chọn series của thành viên
const GRID_CLASS =
  'grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 items-start';

const STATUS_DOT: Record<SeriesCompactStatus, string> = {
  completed: 'bg-emerald-500',
  'in-prod': 'bg-orange-500',
  'pre-prod': 'bg-stone-400',
};

/** Ảnh bìa (kể cả ảnh /api cần đăng nhập); thiếu ảnh hoặc tải lỗi thì vẽ bìa screentone. */
const GridCover: React.FC<{ id: string; title: string; coverUrl?: string | null }> = ({
  id,
  title,
  coverUrl,
}) => {
  const fallback = <ScreentoneCover id={id} title={title} testId={`series-cover-fallback-${id}`} />;
  if (!coverUrl) return fallback;
  return (
    <AuthenticatedImage
      src={coverUrl}
      alt=''
      width={300}
      height={400}
      loading='lazy'
      className='h-full w-full object-cover transition-studio-transform group-hover:scale-[1.03]'
      fallback={fallback}
    />
  );
};

export const SeriesCompactListSkeleton: React.FC<{ variant?: 'list' | 'grid' }> = ({
  variant = 'list',
}) =>
  variant === 'grid' ? (
    <div className={GRID_CLASS} aria-busy='true'>
      {[0, 1, 2, 3].map((n) => (
        <div key={n} className='space-y-2.5 animate-pulse'>
          <div className='aspect-[3/4] w-full rounded-xl bg-studio-track/70 dark:bg-stone-800' />
          <div className='h-4 w-3/4 rounded bg-studio-track/70 dark:bg-stone-800' />
          <div className='h-3 w-1/2 rounded bg-studio-hover dark:bg-stone-800' />
        </div>
      ))}
    </div>
  ) : (
    <Card
      className='divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'
      aria-busy='true'
    >
      {[0, 1, 2].map((n) => (
        <div key={n} className='flex items-center gap-3 px-4 py-3 animate-pulse'>
          <span className='size-2.5 rounded-full bg-studio-track dark:bg-stone-700' />
          <span className='h-3.5 w-40 rounded bg-studio-track dark:bg-stone-700' />
          <span className='h-2 w-24 rounded bg-studio-hover dark:bg-stone-800' />
        </div>
      ))}
    </Card>
  );

export const SeriesCompactList: React.FC<SeriesCompactListProps> = ({
  rows,
  onOpen,
  renderMenu,
  variant = 'list',
}) => {
  const { t, lang } = useTranslation('workspace');
  const numberFmt = useMemo(() => new Intl.NumberFormat(lang), [lang]);
  const dayMonthFmt = useMemo(
    () => new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }),
    [lang],
  );
  const openLabel = t('workspace.library.open.default');

  if (variant === 'grid') {
    return (
      <div className={GRID_CLASS} data-variant='grid'>
        {rows.map((row) => {
          const openAria = `${openLabel}: ${row.title}`;
          return (
            <article
              key={row.id}
              aria-label={row.title}
              data-status={row.status}
              data-testid={`series-card-${row.id}`}
              className='group relative flex min-w-0 flex-col gap-2.5 text-xs'
            >
              <button
                type='button'
                onClick={() => onOpen(row.id)}
                aria-label={openAria}
                title={openAria}
                data-testid={`series-cover-btn-${row.id}`}
                className={`focus-ring relative block aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-xl border bg-head-wash text-left shadow-xs transition-studio group-hover:shadow-md ${
                  row.isDueOverdue
                    ? 'border-rose-400 ring-2 ring-rose-200'
                    : 'border-studio-line-soft/80 group-hover:border-studio-accent-border dark:border-stone-700'
                }`}
              >
                <GridCover id={row.id} title={row.title} coverUrl={row.coverUrl} />
                <span className='ws-tile-scrim' aria-hidden='true' />

                <span
                  className={`absolute left-2 top-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded bg-studio-paper-pure/90 px-1.5 py-0.5 font-semibold text-studio-ink shadow-2xs ${renderMenu ? 'group-focus-within:max-w-[calc(100%-3rem)] group-hover:max-w-[calc(100%-3rem)] [@media(hover:none)]:max-w-[calc(100%-3rem)]' : ''}`}
                >
                  <span
                    className={`size-2 shrink-0 rounded-full ${STATUS_DOT[row.status]}`}
                    aria-hidden='true'
                  />
                  <span className='truncate'>{row.statusLabel}</span>
                </span>

                {row.currentChapter && (
                  <span className='absolute inset-x-2 bottom-2 flex items-center gap-2 rounded-lg bg-studio-paper-pure/90 px-2 py-1.5 shadow-2xs'>
                    <span className='shrink-0 font-semibold text-studio-ink-muted tabular-nums'>
                      {t('producerStudioOverview.series.chapterShort', {
                        number: row.currentChapter.chapterNumber,
                      })}
                    </span>
                    <PhaseBar phases={row.currentChapter.prog} className='flex-1' />
                  </span>
                )}
              </button>

              {renderMenu && (
                <div
                  className='absolute right-1.5 top-1.5 rounded-lg bg-studio-paper-pure/90 opacity-0 shadow-2xs transition-opacity focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100'
                  data-testid={`series-menu-${row.id}`}
                >
                  {renderMenu(row.id)}
                </div>
              )}

              <div className='min-w-0 space-y-1 px-0.5'>
                <button
                  type='button'
                  onClick={() => onOpen(row.id)}
                  title={openAria}
                  data-testid={`series-title-btn-${row.id}`}
                  className='focus-ring block max-w-full rounded-sm text-left font-serif text-base font-bold leading-snug text-studio-ink line-clamp-2 transition-colors hover:text-accent-dark dark:text-stone-100 cursor-pointer'
                >
                  {row.title}
                </button>
                <p className='flex items-center gap-1.5 truncate text-studio-ink-subtle dark:text-stone-400'>
                  {row.formatLabel && <span>{row.formatLabel}</span>}
                  {row.views !== undefined && row.views > 0 && (
                    <span
                      className='inline-flex items-center gap-1 tabular-nums'
                      data-testid={`series-views-${row.id}`}
                    >
                      {row.formatLabel && <span aria-hidden='true'>·</span>}
                      <Eye className='size-3.5 text-studio-ink-faint' aria-hidden='true' />
                      {t('workspace.studioHub.series.viewsCount', {
                        views: numberFmt.format(row.views),
                      })}
                    </span>
                  )}
                </p>
                <p className='flex flex-wrap items-center gap-x-2 gap-y-1 text-studio-ink-muted dark:text-stone-300 tabular-nums'>
                  <span>
                    {row.isPending
                      ? '…'
                      : row.isError
                        ? '—'
                        : row.status === 'completed' && row.chapterCount !== undefined
                          ? t('producerStudioOverview.series.chapterCount', {
                              count: numberFmt.format(row.chapterCount),
                            })
                          : row.status === 'pre-prod'
                            ? t('producerStudioOverview.series.noChapters')
                            : t('producerStudioOverview.series.activeCount', {
                                count: numberFmt.format(row.activeCount),
                              })}
                  </span>
                  {!row.isPending && row.nearestDue !== null && (
                    <span
                      className={
                        row.isDueOverdue ? 'font-semibold text-rose-700 dark:text-rose-300' : ''
                      }
                    >
                      ·{' '}
                      {t('producerStudioOverview.series.due', {
                        date: dayMonthFmt.format(new Date(row.nearestDue)),
                      })}
                    </span>
                  )}
                  {row.attention !== undefined
                    ? row.attention
                    : row.openCr !== null &&
                      row.openCr > 0 && (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${toneTokens.bad.chip}`}
                        >
                          {t('producerStudioOverview.series.openCr', {
                            count: numberFmt.format(row.openCr),
                          })}
                        </span>
                      )}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <Card className='@container divide-y divide-studio-line-soft dark:divide-stone-800 text-xs'>
      {rows.map((row) => (
        <div
          key={row.id}
          role='article'
          aria-label={row.title}
          data-status={row.status}
          data-testid={`series-card-${row.id}`}
          className='flex flex-wrap @3xl:grid @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7rem_6.5rem_7rem_auto] items-center gap-x-4 gap-y-1.5 px-4 py-2.5 hover:bg-studio-paper-warm/70 dark:hover:bg-stone-800/40 transition-colors'
        >
          <div className='flex items-center gap-2.5 min-w-0 basis-full @3xl:basis-auto'>
            <span
              className={`size-2.5 rounded-full shrink-0 ${row.colorClass}`}
              aria-hidden='true'
            />
            <div className='min-w-0'>
              <button
                type='button'
                onClick={() => onOpen(row.id)}
                title={`${openLabel}: ${row.title}`}
                data-testid={`series-title-btn-${row.id}`}
                className='focus-ring block max-w-full truncate rounded-sm text-left font-serif text-sm font-bold text-studio-ink dark:text-stone-100 hover:text-accent-dark transition-colors cursor-pointer'
              >
                {row.title}
              </button>
              <div className='flex items-center gap-1.5 text-studio-ink-subtle dark:text-stone-400 truncate'>
                <span>{row.statusLabel}</span>
                {row.formatLabel && (
                  <>
                    <span aria-hidden='true'>·</span>
                    <span>{row.formatLabel}</span>
                  </>
                )}
                {row.views !== undefined && row.views > 0 && (
                  <span
                    className='inline-flex items-center gap-1 tabular-nums'
                    data-testid={`series-views-${row.id}`}
                  >
                    <span aria-hidden='true'>·</span>
                    <Eye className='size-3.5 text-studio-ink-faint' aria-hidden='true' />
                    {t('workspace.studioHub.series.viewsCount', {
                      views: numberFmt.format(row.views),
                    })}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className='min-w-0 w-32 @3xl:w-auto'>
            {row.isPending ? (
              <span className='block h-2 rounded-full bg-studio-hover dark:bg-stone-800 animate-pulse' />
            ) : row.currentChapter ? (
              <div className='flex items-center gap-2'>
                <span className='shrink-0 text-studio-ink-subtle tabular-nums'>
                  {t('producerStudioOverview.series.chapterShort', {
                    number: row.currentChapter.chapterNumber,
                  })}
                </span>
                <PhaseBar phases={row.currentChapter.prog} />
              </div>
            ) : (
              <span className='text-studio-ink-subtle'>—</span>
            )}
          </div>

          <span className='text-studio-ink-muted dark:text-stone-300 tabular-nums'>
            {row.isPending
              ? '…'
              : row.isError
                ? '—'
                : t('producerStudioOverview.series.activeCount', {
                    count: numberFmt.format(row.activeCount),
                  })}
          </span>

          <span
            className={`tabular-nums ${
              row.isDueOverdue
                ? 'text-rose-700 dark:text-rose-300 font-semibold'
                : 'text-studio-ink-muted dark:text-stone-300'
            }`}
          >
            {row.isPending
              ? '…'
              : row.nearestDue !== null
                ? t('producerStudioOverview.series.due', {
                    date: dayMonthFmt.format(new Date(row.nearestDue)),
                  })
                : t('producerStudioOverview.series.noDue')}
          </span>

          <span className='tabular-nums'>
            {row.attention !== undefined ? (
              row.attention
            ) : row.openCr === null ? (
              <span className='text-studio-ink-subtle'>—</span>
            ) : row.openCr > 0 ? (
              <span
                className={`inline-flex items-center rounded-full border px-2 py-0.5 font-medium ${toneTokens.bad.chip}`}
              >
                {t('producerStudioOverview.series.openCr', {
                  count: numberFmt.format(row.openCr),
                })}
              </span>
            ) : (
              <span className='text-studio-ink-subtle'>
                {t('producerStudioOverview.series.noOpenCr')}
              </span>
            )}
          </span>

          {renderMenu && (
            <div className='ml-auto @3xl:ml-0' data-testid={`series-menu-${row.id}`}>
              {renderMenu(row.id)}
            </div>
          )}
        </div>
      ))}
    </Card>
  );
};
