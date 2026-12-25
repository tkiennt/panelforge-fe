import React, { useMemo } from 'react';
import { ArrowRight, Eye } from 'lucide-react';
import { formatWorkDayMonth } from '@/shared/lib/workDisplay';
import { useTranslation } from '@/lib/i18n';
import { Badge, Card, Skeleton } from '@/shared/ui';
import { PhaseBar } from '@/shared/ui/dashboard/PhaseBar';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { cn } from '@/lib/utils';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

export type SeriesCompactStatus = 'completed' | 'pre-prod' | 'in-prod';

export interface SeriesCompactRow {
  id: string;
  title: string;
  /** Wide image of the grid card; a dotted band is drawn when it is missing. */
  coverUrl?: string | null;
  /** COL-07: Writer nguyên tác của Series hợp tác. */
  originAuthor?: string | null;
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
  updatedAt?: string | null;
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
  /** list = bảng gọn (mặc định), grid = thẻ có ảnh ngang, directory = danh mục series. */
  variant?: 'list' | 'grid' | 'directory';
}

const PHASE_KEYS = ['preProduction', 'production', 'postProduction'] as const;

const GRID_CLASS = 'grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3';

const STATUS_DOT: Record<SeriesCompactStatus, string> = {
  completed: 'bg-emerald-500',
  'in-prod': 'bg-orange-500',
  'pre-prod': 'bg-stone-400',
};

const STATUS_TONE: Record<SeriesCompactStatus, 'success' | 'info' | 'neutral'> = {
  completed: 'success',
  'in-prod': 'info',
  'pre-prod': 'neutral',
};

/** Ảnh ngang đầu thẻ (kể cả ảnh /api cần đăng nhập); thiếu ảnh hoặc tải lỗi thì vẽ nền chấm. */
const GridCover: React.FC<{ id: string; coverUrl?: string | null }> = ({ id, coverUrl }) => {
  const fallback = (
    <span
      aria-hidden='true'
      data-testid={`series-cover-fallback-${id}`}
      className='block h-full w-full bg-studio-zone [background-image:radial-gradient(var(--studio-line-control)_1px,transparent_1.2px)] [background-size:12px_12px]'
    />
  );
  if (!coverUrl) return fallback;
  return (
    <AuthenticatedImage
      src={coverUrl}
      alt=''
      width={480}
      height={160}
      loading='lazy'
      className='h-full w-full object-cover object-[center_25%]'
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
        <Card key={n} className='space-y-2.5 p-3'>
          <Skeleton className='h-20 w-full rounded-lg' />
          <Skeleton className='h-4 w-3/4 rounded' />
          <Skeleton className='h-3 w-1/2 rounded' />
        </Card>
      ))}
    </div>
  ) : (
    <div
      data-variant='list'
      className='divide-y divide-studio-line-soft border-b border-studio-line-soft text-xs text-studio-ink'
      aria-busy='true'
    >
      {[0, 1, 2].map((n) => (
        <div key={n} className='flex items-center gap-3 px-3 py-3'>
          <Skeleton className='size-2.5 rounded-none' />
          <Skeleton className='h-3.5 w-40 rounded' />
          <Skeleton className='h-2 w-24 rounded' />
        </div>
      ))}
    </div>
  );

export const SeriesCompactList: React.FC<SeriesCompactListProps> = ({
  rows,
  onOpen,
  renderMenu,
  variant = 'list',
}) => {
  const { t, lang } = useTranslation('workspace');
  const numberFmt = useMemo(() => new Intl.NumberFormat(lang), [lang]);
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
              className='group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-studio-line bg-studio-raised text-xs shadow-xs transition-studio hover:shadow-md'
            >
              <button
                type='button'
                onClick={() => onOpen(row.id)}
                aria-label={openAria}
                title={openAria}
                data-testid={`series-cover-btn-${row.id}`}
                className='focus-ring block h-20 w-full cursor-pointer overflow-hidden border-b border-studio-line'
              >
                <GridCover id={row.id} coverUrl={row.coverUrl} />
              </button>

              {renderMenu && (
                <div
                  className='absolute right-2 top-2 rounded-lg bg-studio-raised shadow-xs panel:rounded-none panel:border panel:border-studio-ink panel:shadow-none'
                  data-testid={`series-menu-${row.id}`}
                >
                  {renderMenu(row.id)}
                </div>
              )}

              <div className='min-w-0 flex-1 space-y-1 p-3'>
                <div className='flex items-start justify-between gap-2'>
                  <button
                    type='button'
                    onClick={() => onOpen(row.id)}
                    title={openAria}
                    data-testid={`series-title-btn-${row.id}`}
                    className='focus-ring min-w-0 cursor-pointer rounded-sm text-left text-sm font-semibold leading-snug text-studio-ink line-clamp-2 hover:text-studio-accent-text'
                  >
                    {row.title}
                  </button>
                  <Badge size='sm' tone={STATUS_TONE[row.status]} className='shrink-0'>
                    {row.statusLabel}
                  </Badge>
                </div>
                {row.originAuthor && (
                  <p className='font-semibold text-studio-accent-text'>
                    {t('producerStudioOverview.series.originAuthor', { name: row.originAuthor })}
                  </p>
                )}
                <p className='flex flex-wrap items-center gap-x-1.5 gap-y-1 tabular-nums text-studio-ink-muted'>
                  <span>
                    {row.isPending
                      ? '…'
                      : row.isError
                        ? '—'
                        : row.status === 'pre-prod'
                          ? t('producerStudioOverview.series.noChapters')
                          : [
                              row.chapterCount !== undefined &&
                                t('producerStudioOverview.series.chapterCount', {
                                  count: numberFmt.format(row.chapterCount),
                                }),
                              row.status === 'in-prod' &&
                                t('producerStudioOverview.series.activeCount', {
                                  count: numberFmt.format(row.activeCount),
                                }),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                  </span>
                  {!row.isPending && row.nearestDue !== null && (
                    <span className={row.isDueOverdue ? 'font-semibold text-studio-danger' : ''}>
                      ·{' '}
                      {t('producerStudioOverview.series.due', {
                        date: formatWorkDayMonth(row.nearestDue, lang),
                      })}
                    </span>
                  )}
                  {row.views !== undefined && row.views > 0 && (
                    <span
                      className='inline-flex items-center gap-1'
                      data-testid={`series-views-${row.id}`}
                    >
                      <span aria-hidden='true'>·</span>
                      {t('workspace.studioHub.series.viewsCount', {
                        views: numberFmt.format(row.views),
                      })}
                    </span>
                  )}
                </p>
                {row.attention !== undefined
                  ? row.attention
                  : row.openCr !== null &&
                    row.openCr > 0 && (
                      <Badge size='sm' tone='danger'>
                        {t('producerStudioOverview.series.openCr', {
                          count: numberFmt.format(row.openCr),
                        })}
                      </Badge>
                    )}
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  if (variant === 'directory') {
    const today = new Date().toDateString();
    const dateFmt = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });
    return (
      <div className='so-list'>
        <div className='so-cols so-head' aria-hidden='true'>
          {['series', 'status', 'count', 'updated'].map((key) => (
            <span key={key}>{t('producerStudioOverview.home.' + key)}</span>
          ))}
        </div>
        {rows.map((row) => {
          const date = row.updatedAt ? new Date(row.updatedAt) : null;
          return (
            <article
              className='so-cols so-row'
              key={row.id}
              aria-label={row.title}
              data-status={row.status}
              data-testid={'series-card-' + row.id}
            >
              <div className='so-id'>
                <button
                  type='button'
                  className='so-book'
                  onClick={() => onOpen(row.id)}
                  data-testid={'series-title-btn-' + row.id}
                  title={openLabel + ': ' + row.title}
                >
                  <span className='so-cover'>
                    <GridCover {...row} />
                  </span>
                  <span className='min-w-0'>
                    <strong>{row.title}</strong>
                    <span className='so-format'>
                      {row.formatLabel}
                      {row.views !== undefined && row.views > 0 && (
                        <span data-testid={'series-views-' + row.id}>
                          <Eye size={14} />
                          {t('workspace.studioHub.series.viewsCount', {
                            views: numberFmt.format(row.views),
                          })}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </div>
              <div className='so-status'>
                <span>
                  <i className={STATUS_DOT[row.status]} />
                  {row.statusLabel}
                </span>
                {row.isError
                  ? '—'
                  : row.isPending
                    ? '…'
                    : row.activeCount > 0 && (
                        <small>
                          {t('producerStudioOverview.series.activeCount', {
                            count: numberFmt.format(row.activeCount),
                          })}
                        </small>
                      )}
                {row.currentChapter && (
                  <div className='flex items-center gap-1 text-xs'>
                    {t('producerStudioOverview.series.chapterShort', {
                      number: row.currentChapter.chapterNumber,
                    })}
                    <PhaseBar phases={row.currentChapter.prog} className='flex-1' />
                  </div>
                )}
                {row.nearestDue !== null && (
                  <small className={row.isDueOverdue ? 'text-red-700' : ''}>
                    {t('producerStudioOverview.series.due', {
                      date: formatWorkDayMonth(row.nearestDue, lang),
                    })}
                  </small>
                )}
                {row.openCr === null && !row.isPending
                  ? '—'
                  : !!row.openCr && (
                      <small className='text-red-700'>
                        {t('producerStudioOverview.series.openCr', {
                          count: numberFmt.format(row.openCr),
                        })}
                      </small>
                    )}
              </div>
              <span className='so-count'>
                {row.chapterCount ?? '—'}
                <span className='sr-only'> {t('producerStudioOverview.home.count')}</span>
              </span>
              <span className='so-mobile-count'>
                {row.chapterCount != null
                  ? t('producerStudioOverview.series.chapterCount', {
                      count: numberFmt.format(row.chapterCount),
                    })
                  : '—'}
              </span>
              <span className='so-date'>
                {date && Number.isFinite(date.getTime()) ? (
                  <time dateTime={row.updatedAt ?? undefined} title={dateFmt.format(date)}>
                    {date.toDateString() === today
                      ? t('producerStudioOverview.home.today')
                      : dateFmt.format(date)}
                  </time>
                ) : (
                  '—'
                )}
              </span>
              <div className='so-actions'>
                <button
                  type='button'
                  aria-label={openLabel + ': ' + row.title}
                  onClick={() => onOpen(row.id)}
                >
                  <ArrowRight size={19} />
                </button>
                <div data-testid={'series-menu-' + row.id}>{renderMenu?.(row.id)}</div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }
  const hasStatus = rows.some(
    (row) => row.attention !== undefined || row.nearestDue !== null || (row.openCr ?? 0) > 0,
  );
  return (
    <div
      data-variant='list'
      className='@container divide-y divide-studio-line-soft border-b border-studio-line-soft text-xs text-studio-ink'
    >
      {rows.map((row) => {
        const phaseIndex = row.currentChapter?.prog.findIndex((done) => done < 100) ?? 0;
        const phase = phaseTokens[PHASE_KEYS[phaseIndex] ?? 'postProduction'];
        const progressContent = row.isPending ? (
          <Skeleton className='h-2 rounded-none' />
        ) : row.isError ? (
          <span className='text-studio-ink-subtle'>—</span>
        ) : row.currentChapter ? (
          <div className='flex items-center gap-2'>
            <span className='shrink-0 text-studio-ink-subtle tabular-nums'>
              {t('producerStudioOverview.series.chapterShort', {
                number: row.currentChapter.chapterNumber,
              })}
            </span>
            <PhaseBar phases={row.currentChapter.prog} className='min-w-12 flex-1' />
            <span className='shrink-0 text-studio-ink-muted'>
              {t(`shared.${phase.shortLabelKey}`, phase.defaultShortLabel)}
            </span>
          </div>
        ) : row.activeCount > 0 ? (
          <span className='text-studio-ink-muted tabular-nums'>
            {t('producerStudioOverview.series.activeCount', {
              count: numberFmt.format(row.activeCount),
            })}
          </span>
        ) : row.chapterCount !== undefined ? (
          <span className='text-studio-ink-muted tabular-nums'>
            {t('producerStudioOverview.series.chapterCount', {
              count: numberFmt.format(row.chapterCount),
            })}
          </span>
        ) : null;

        const statusContent =
          row.attention !== undefined ? (
            row.attention
          ) : row.isPending ? (
            <span className='text-studio-ink-subtle tabular-nums'>…</span>
          ) : row.isError ? (
            <span className='text-studio-ink-subtle tabular-nums'>—</span>
          ) : row.nearestDue !== null && row.isDueOverdue ? (
            <span className='font-semibold text-studio-danger tabular-nums'>
              <span>
                {t('producerStudioOverview.series.due', {
                  date: formatWorkDayMonth(row.nearestDue, lang),
                })}
              </span>
              <span className='sr-only'> ({t('producerStudioOverview.deadlines.overdue')})</span>
            </span>
          ) : row.openCr !== null && row.openCr > 0 ? (
            <span className='font-semibold text-studio-danger tabular-nums'>
              {t('producerStudioOverview.series.openCr', {
                count: numberFmt.format(row.openCr),
              })}
            </span>
          ) : row.nearestDue !== null ? (
            <span className='text-studio-ink-muted tabular-nums'>
              {t('producerStudioOverview.series.due', {
                date: formatWorkDayMonth(row.nearestDue, lang),
              })}
            </span>
          ) : null;

        return (
          <div
            key={row.id}
            role='article'
            aria-label={row.title}
            data-status={row.status}
            data-testid={`series-card-${row.id}`}
            className={cn(
              'group relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1.5 py-2.5 transition-colors @xl:min-h-15 hover:bg-studio-hover motion-reduce:transition-none',
              renderMenu
                ? hasStatus
                  ? '@xl:grid-cols-[minmax(0,1.4fr)_minmax(7.5rem,1fr)_minmax(8rem,auto)_auto]'
                  : '@xl:grid-cols-[minmax(0,1.4fr)_minmax(7.5rem,1fr)_0px_auto]'
                : '@xl:grid-cols-[minmax(0,1.4fr)_minmax(7.5rem,1fr)_minmax(8rem,auto)]',
            )}
          >
            <div className='flex min-w-0 items-center gap-2.5'>
              <span
                className={cn('size-2.5 shrink-0 rounded-none', row.colorClass)}
                aria-hidden='true'
              />
              <div className='min-w-0'>
                <button
                  type='button'
                  onClick={() => onOpen(row.id)}
                  title={`${openLabel}: ${row.title}`}
                  data-testid={`series-title-btn-${row.id}`}
                  className="focus-ring block max-w-full cursor-pointer rounded-none text-left font-serif text-sm font-bold text-studio-ink transition-colors hover:text-studio-accent-text after:absolute after:inset-0 after:content-['']"
                >
                  <span className='block truncate'>{row.title}</span>
                </button>
                {row.formatLabel && (
                  <div className='truncate text-xs text-studio-ink-subtle'>{row.formatLabel}</div>
                )}
              </div>
            </div>

            {(progressContent !== null || statusContent !== null) && (
              <div className='col-span-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-5 @xl:contents'>
                <div className='min-w-0 flex-1 basis-28 @xl:flex-none @xl:basis-auto'>
                  {progressContent}
                </div>
                {statusContent !== null && (
                  <div className='shrink-0 text-right tabular-nums'>{statusContent}</div>
                )}
              </div>
            )}

            {renderMenu && (
              <div
                className='relative z-10 col-start-2 row-start-1 @xl:col-start-4 @xl:row-start-1'
                data-testid={`series-menu-${row.id}`}
              >
                {renderMenu(row.id)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
