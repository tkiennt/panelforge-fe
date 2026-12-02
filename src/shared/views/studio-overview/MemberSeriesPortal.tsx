import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Search,
  Sliders,
  X,
} from 'lucide-react';
import { assignmentService } from '@/services/assignment.service';
import type { SeriesDto } from '@/services/series.service';
import type { AssignmentStatus, WorkspaceAssignmentDto } from '@/types/pipeline';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { PageHeader, SectionHeader } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { formatGenre, formatReadingDirection } from './formatters';
// Dùng chung banner / lớp mờ đáy thẻ với màn chọn Studio
import '../workspaceShelf.css';
import { ScreentoneCover } from './ScreentoneCover';

export interface MemberSeriesPortalProps {
  workspaceId?: string;
  workspaceName?: string;
  userName?: string;
  workspaceRole: string | null;
  seriesList: SeriesDto[];
  loading: boolean;
  onOpenSeries: (seriesId: string) => void;
  onOpenAutomation?: () => void;
}

const STATUS_KEYS = [
  'Assigned',
  'InProgress',
  'Submitted',
  'UnderReview',
  'Approved',
  'ReworkRequired',
  'Blocked',
] as const;
type StatusKey = (typeof STATUS_KEYS)[number];

// Backend may serialise the enum as its numeric index.
const toStatusKey = (status: AssignmentStatus): StatusKey =>
  typeof status === 'number' ? (STATUS_KEYS[status] ?? 'Assigned') : (status as StatusKey);

const STATUS_PILL: Record<StatusKey, string> = {
  Assigned: 'bg-stone-100 text-stone-700 border-stone-200',
  InProgress: 'bg-blue-50 text-blue-800 border-blue-200',
  Submitted: 'bg-amber-50 text-amber-800 border-amber-200',
  UnderReview: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ReworkRequired: 'bg-rose-50 text-rose-800 border-rose-200',
  Blocked: 'bg-rose-50 text-rose-800 border-rose-200',
};

const isOpenTask = (a: WorkspaceAssignmentDto) => toStatusKey(a.status) !== 'Approved';
const isUrgentTask = (a: WorkspaceAssignmentDto) => {
  const s = toStatusKey(a.status);
  return s === 'ReworkRequired' || s === 'Blocked' || a.priority === 'Urgent';
};

const getRoleBadgeClass = (role: string | null): string => {
  const upper = (role ?? '').toUpperCase();
  if (upper === 'EDITOR') return 'bg-blue-50 text-blue-800 border-blue-200';
  if (upper === 'PRODUCER') return 'bg-orange-50 text-orange-800 border-orange-200';
  return 'bg-kraft text-kraft-ink border-head-line';
};

const PortalSeriesCoverFallback: React.FC<{ id: string; title: string }> = ({ id, title }) => (
  <ScreentoneCover id={id} title={title} testId='portal-cover-fallback' />
);

export const MemberSeriesPortal: React.FC<MemberSeriesPortalProps> = ({
  workspaceId,
  workspaceName,
  userName,
  workspaceRole,
  seriesList,
  loading,
  onOpenSeries,
  onOpenAutomation,
}) => {
  const { t, lang } = useTranslation();
  const [assignments, setAssignments] = useState<WorkspaceAssignmentDto[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    assignmentService
      .getMyWorkspaceAssignments(workspaceId)
      .then((list) => {
        if (!cancelled) setAssignments(list ?? []);
      })
      .catch(() => {
        if (!cancelled) setAssignments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  const openTasks = useMemo(() => assignments.filter(isOpenTask), [assignments]);

  const tasksBySeries = useMemo(() => {
    const map = new Map<string, WorkspaceAssignmentDto[]>();
    for (const a of openTasks) {
      const list = map.get(a.seriesId) ?? [];
      list.push(a);
      map.set(a.seriesId, list);
    }
    // Urgent first, then nearest deadline.
    for (const list of map.values()) {
      list.sort((x, y) => {
        const u = Number(isUrgentTask(y)) - Number(isUrgentTask(x));
        if (u !== 0) return u;
        return (x.dueDate ?? '9999').localeCompare(y.dueDate ?? '9999');
      });
    }
    return map;
  }, [openTasks]);

  const visibleSeries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return seriesList;
    return seriesList.filter((s) =>
      [s.title, s.synopsis, s.genre, s.format].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [seriesList, query]);

  // DESIGN_RULES §4.8.4: at most 1 featured card per view (urgent > has open tasks > sole series).
  const featuredSeriesId = useMemo(() => {
    const urgentSeries = visibleSeries.find((s) =>
      (tasksBySeries.get(s.id) ?? []).some(isUrgentTask),
    );
    if (urgentSeries) return urgentSeries.id;
    const activeSeries = visibleSeries.find((s) => (tasksBySeries.get(s.id) ?? []).length > 0);
    if (activeSeries) return activeSeries.id;
    return visibleSeries.length === 1 ? (visibleSeries[0]?.id ?? null) : null;
  }, [visibleSeries, tasksBySeries]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit' }),
    [lang],
  );
  const prioritizedOpenTasks = useMemo(
    () =>
      [...openTasks].sort((x, y) => {
        const u = Number(isUrgentTask(y)) - Number(isUrgentTask(x));
        if (u !== 0) return u;
        return (x.dueDate ?? '9999').localeCompare(y.dueDate ?? '9999');
      }),
    [openTasks],
  );

  const seriesTitleById = useMemo(
    () => new Map(seriesList.map((s) => [s.id, s.title])),
    [seriesList],
  );

  const roleKey = workspaceRole ?? 'default';
  const roleBadgeClass = getRoleBadgeClass(workspaceRole);
  // Lưới bìa 4:3 gọn gàng hơn để thấy nhiều series và việc cần làm trong một màn hình
  const gridClass =
    'grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 items-start';

  const renderCover = (s: SeriesDto) => {
    const displayCoverUrl = s.coverUrl || s.avatarUrl;
    return displayCoverUrl ? (
      <AuthenticatedImage
        src={displayCoverUrl}
        alt=''
        width={300}
        height={400}
        loading='lazy'
        className='w-full h-full object-cover transition-studio-transform group-hover:scale-[1.03]'
        fallback={<PortalSeriesCoverFallback id={s.id} title={s.title} />}
      />
    ) : (
      <PortalSeriesCoverFallback id={s.id} title={s.title} />
    );
  };

  // Banner nổi bật kiểu Reader: bộ truyện đang có việc (khi có từ 2 bộ truyện)
  const heroSeries =
    visibleSeries.length > 1 &&
    featuredSeriesId &&
    (tasksBySeries.get(featuredSeriesId) ?? []).length
      ? (visibleSeries.find((s) => s.id === featuredSeriesId) ?? null)
      : null;

  // Khối "Việc cần làm" nổi bật ngay đầu trang để thành viên (đặc biệt là Artist) thấy việc ưu tiên trước khi chọn series
  const renderMyTasksHighlight = () => {
    if (prioritizedOpenTasks.length === 0) return null;
    const urgentCount = prioritizedOpenTasks.filter(isUrgentTask).length;
    const visibleTasks = prioritizedOpenTasks.slice(0, 5);
    return (
      <section
        aria-label={t('workspace.portal.tasksHeading')}
        data-testid='portal-my-tasks'
        className='rounded-xl border border-stone-200/90 border-l-4 border-l-orange-500 bg-white shadow-xs overflow-hidden'
      >
        <div className='flex flex-wrap items-center justify-between gap-2 border-b border-orange-100/80 bg-orange-50/70 px-4 py-2.5'>
          <div className='flex flex-wrap items-center gap-2'>
            <ClipboardList className='w-4 h-4 text-orange-600' aria-hidden='true' />
            <h2 className='text-sm font-bold text-stone-900'>
              {t('workspace.portal.tasksHeading')}
            </h2>
            <span className='rounded-full bg-orange-600 px-2 py-0.5 font-mono text-xs font-bold text-white tabular-nums'>
              {prioritizedOpenTasks.length}
            </span>
            {urgentCount > 0 && (
              <span className='inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 tabular-nums'>
                <AlertCircle className='w-3 h-3' aria-hidden='true' />
                {t('workspace.portal.priority')}: {urgentCount}
              </span>
            )}
          </div>
          {heroSeries && (
            <button
              type='button'
              onClick={() => onOpenSeries(heroSeries.id)}
              data-testid='portal-hero-cta'
              className='focus-ring inline-flex items-center gap-1.5 rounded-full bg-orange-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-orange-700 cursor-pointer'
            >
              <span>
                {t('workspace.portal.openMyWork')} · {heroSeries.title}
              </span>
              <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
            </button>
          )}
        </div>
        <ul className='divide-y divide-stone-100 px-4' role='list'>
          {visibleTasks.map((a) => {
            const status = toStatusKey(a.status);
            const urgent = isUrgentTask(a);
            const seriesTitle = seriesTitleById.get(a.seriesId) ?? '';
            return (
              <li key={a.id} className='py-2'>
                <button
                  type='button'
                  onClick={() => onOpenSeries(a.seriesId)}
                  className='focus-ring group flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-orange-50/60 cursor-pointer'
                >
                  <div className='min-w-0 flex-1'>
                    <p
                      className={`truncate text-xs sm:text-sm ${
                        urgent ? 'font-bold text-rose-900' : 'font-semibold text-stone-900'
                      }`}
                    >
                      {a.scopeLabel || a.stageName}
                      {seriesTitle ? (
                        <span className='font-normal text-stone-600'> · {seriesTitle}</span>
                      ) : null}
                      {a.brief ? (
                        <span className='font-normal text-stone-500'> · {a.brief}</span>
                      ) : null}
                    </p>
                  </div>
                  <div className='flex items-center gap-2 shrink-0'>
                    {a.dueDate && (
                      <span className='inline-flex items-center gap-1 text-xs font-medium text-amber-800 tabular-nums'>
                        <Clock className='w-3 h-3 text-amber-600' aria-hidden='true' />
                        {dateFmt.format(new Date(a.dueDate))}
                      </span>
                    )}
                    <span
                      className={`rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_PILL[status]}`}
                    >
                      {t(`workspace.portal.status.${status}`)}
                    </span>
                    <ArrowRight
                      className='w-3.5 h-3.5 text-stone-400 transition-transform group-hover:translate-x-0.5 group-hover:text-orange-600'
                      aria-hidden='true'
                    />
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
        {prioritizedOpenTasks.length > visibleTasks.length && (
          <p className='border-t border-stone-100 bg-stone-50/60 px-4 py-1.5 text-xs text-stone-500'>
            {t('workspace.portal.moreTasks', {
              count: prioritizedOpenTasks.length - visibleTasks.length,
            })}
          </p>
        )}
      </section>
    );
  };

  const getSeriesStatusBadge = (s: SeriesDto) => {
    if (s.isCompleted) {
      return {
        label: t('workspace.studioHub.series.statusCompleted'),
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        icon: <CheckCircle2 className='w-3.5 h-3.5 text-emerald-600' aria-hidden='true' />,
      };
    }
    if ((s.chaptersCount ?? 0) === 0) {
      return {
        label: t('workspace.studioHub.series.statusPreProd'),
        badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
        icon: <Clock className='w-3.5 h-3.5 text-stone-500' aria-hidden='true' />,
      };
    }
    return {
      label: t('workspace.studioHub.series.statusInProd'),
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
      icon: <Layers className='w-3.5 h-3.5 text-blue-600' aria-hidden='true' />,
    };
  };

  return (
    <div
      data-testid='member-series-portal'
      className='flex-1 bg-[#FAF9F5] min-h-full px-4 md:px-8 xl:px-10 py-4 space-y-4 text-stone-900 font-sans'
    >
      <PageHeader
        icon={<BookOpen className='w-5 h-5' aria-hidden='true' />}
        eyebrow={workspaceName || t('workspace.hub')}
        title={t('workspace.portal.title')}
        description={
          userName
            ? t('workspace.portal.greeting', { name: userName })
            : t(`workspace.library.subtitle.${roleKey}`, t('workspace.library.subtitle.default'))
        }
        actions={
          onOpenAutomation ? (
            <button
              type='button'
              onClick={onOpenAutomation}
              className='focus-ring inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 shadow-2xs transition-colors cursor-pointer'
            >
              <Sliders className='w-4 h-4 text-accent-dark' aria-hidden='true' />
              <span>{t('workspace.automationTab.openAutomation')}</span>
            </button>
          ) : undefined
        }
      />

      {seriesList.length > 0 && (
        <SectionHeader
          title={t('workspace.studioHub.series.title')}
          count={t('workspace.portal.showing', {
            shown: visibleSeries.length,
            total: seriesList.length,
          })}
          actions={
            <label className='relative w-full sm:w-72'>
              <span className='sr-only'>{t('workspace.portal.searchLabel')}</span>
              <Search
                className='absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none'
                aria-hidden='true'
              />
              <input
                type='search'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('workspace.portal.searchPlaceholder')}
                className='w-full rounded-full border border-studio-line-soft bg-studio-paper-warm py-2 pl-9 pr-8 text-xs placeholder:text-studio-ink-faint focus:border-studio-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-studio-accent focus-visible:outline-offset-2'
              />
              {query && (
                <button
                  type='button'
                  onClick={() => setQuery('')}
                  aria-label={t('workspace.portal.clearSearch')}
                  className='focus-ring absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-stone-400 hover:text-stone-700 cursor-pointer'
                >
                  <X className='w-3.5 h-3.5' aria-hidden='true' />
                </button>
              )}
            </label>
          }
        />
      )}

      {loading && seriesList.length === 0 ? (
        <div
          className={gridClass}
          aria-busy='true'
          aria-label={t('workspace.seriesShelf.loadingAria')}
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className='space-y-2 animate-pulse'>
              <div className='aspect-[4/3] w-full rounded-xl bg-stone-200/70' />
              <div className='h-4 w-4/5 rounded bg-stone-200/70' />
              <div className='h-3 w-1/2 rounded bg-stone-200/70' />
            </div>
          ))}
        </div>
      ) : visibleSeries.length === 0 ? (
        <div className='border-2 border-dashed border-head-line bg-head-wash/60 rounded-xl p-8 flex flex-col items-center justify-center gap-3 text-center'>
          <div
            className='bg-accent-soft text-accent-dark p-3 rounded-xl shadow-2xs'
            aria-hidden='true'
          >
            {seriesList.length === 0 ? (
              <BookOpen className='w-6 h-6' />
            ) : (
              <Search className='w-6 h-6' />
            )}
          </div>
          <p className='font-serif text-base font-bold text-stone-900'>
            {seriesList.length === 0
              ? t('workspace.portal.emptyTitle')
              : t('workspace.portal.noResults')}
          </p>
          {query && (
            <button
              type='button'
              onClick={() => setQuery('')}
              className='focus-ring inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200 hover:bg-orange-100 text-xs font-semibold text-orange-800 transition-colors cursor-pointer'
            >
              <X className='w-3.5 h-3.5' aria-hidden='true' />
              <span>{t('workspace.portal.resetSearch')}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {renderMyTasksHighlight()}
          <div className={gridClass}>
            {visibleSeries.map((s) => {
              const tasks = tasksBySeries.get(s.id) ?? [];
              const lead = tasks[0];
              const hasUrgent = tasks.some(isUrgentTask);
              const isFeatured = s.id === featuredSeriesId;
              const isPrimaryCta = isFeatured && tasks.length > 0;
              const readingDir = formatReadingDirection(s.readingDirection);
              const seriesStatus = getSeriesStatusBadge(s);
              const openCoverAria = `${t('workspace.library.open.default')}: ${s.title}`;

              return (
                <article
                  key={s.id}
                  aria-label={s.title}
                  data-testid={`portal-series-${s.id}`}
                  data-featured={isFeatured ? 'true' : undefined}
                  data-urgent={hasUrgent ? 'true' : undefined}
                  className='group relative flex min-w-0 flex-col gap-2'
                >
                  <button
                    type='button'
                    onClick={() => onOpenSeries(s.id)}
                    aria-label={openCoverAria}
                    title={openCoverAria}
                    className={`focus-ring relative block aspect-[4/3] w-full cursor-pointer overflow-hidden rounded-xl border bg-head-wash text-left shadow-xs transition-studio group-hover:shadow-md ${
                      hasUrgent
                        ? 'border-rose-400 ring-2 ring-rose-200'
                        : isFeatured
                          ? 'border-orange-400 ring-2 ring-orange-200'
                          : 'border-stone-200/80 group-hover:border-orange-300'
                    }`}
                  >
                    {renderCover(s)}
                    {(s.coverUrl || s.avatarUrl) && (
                      <span className='ws-tile-scrim' aria-hidden='true' />
                    )}

                    <span className='absolute left-2 top-2 flex flex-col items-start gap-1'>
                      <span
                        data-testid={`portal-status-chip-${s.id}`}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold ${seriesStatus.badgeClass}`}
                      >
                        {seriesStatus.icon}
                        <span>{seriesStatus.label}</span>
                      </span>
                    </span>

                    {hasUrgent && (
                      <span className='absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white'>
                        <AlertCircle className='w-3 h-3' aria-hidden='true' />
                        {t('workspace.portal.priority')}
                      </span>
                    )}

                    <span className='absolute bottom-2 left-2 inline-flex items-center gap-1 rounded bg-stone-900/80 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums'>
                      <Layers className='w-3 h-3' aria-hidden='true' />
                      {t('workspace.portal.chapterCount', { count: s.chaptersCount ?? 0 })}
                    </span>
                    {tasks.length > 0 && (
                      <span className='absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-bold text-stone-900 tabular-nums'>
                        <ClipboardList className='w-3 h-3' aria-hidden='true' />
                        {tasks.length}
                      </span>
                    )}
                  </button>

                  <div className='min-w-0 space-y-1.5 px-0.5'>
                    <h3
                      title={s.title}
                      className='line-clamp-2 font-serif text-base font-bold leading-snug text-studio-ink transition-colors group-hover:text-studio-accent-hover'
                    >
                      {s.title}
                    </h3>
                    <p className='truncate text-xs text-stone-500'>
                      {formatGenre(s.genre)} · {readingDir.label}
                    </p>

                    <div className='flex flex-wrap items-center gap-1.5'>
                      {workspaceRole && (
                        <span
                          data-testid={`portal-role-chip-${s.id}`}
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${roleBadgeClass}`}
                        >
                          {t(`workspace.portal.role.${workspaceRole}`, workspaceRole)}
                        </span>
                      )}
                      <span className='inline-flex items-center gap-1 text-xs text-stone-600'>
                        <ClipboardList
                          className='w-3.5 h-3.5 text-accent-dark'
                          aria-hidden='true'
                        />
                        {t('workspace.portal.tasksHeading')}
                        <span
                          data-testid={`portal-task-count-${s.id}`}
                          className='rounded-full bg-kraft px-1.5 font-mono text-xs font-semibold text-kraft-ink'
                        >
                          {tasks.length}
                        </span>
                      </span>
                    </div>

                    {tasks.length > 0 && (
                      <ul className='space-y-1' role='list'>
                        {tasks.slice(0, 2).map((a) => {
                          const status = toStatusKey(a.status);
                          const urgent = isUrgentTask(a);
                          return (
                            <li
                              key={a.id}
                              className='flex items-center justify-between gap-2 text-xs'
                            >
                              <span
                                className={`truncate ${
                                  urgent ? 'font-semibold text-rose-800' : 'text-stone-700'
                                }`}
                                title={a.brief || undefined}
                              >
                                <span className='font-semibold'>{a.scopeLabel || a.stageName}</span>
                                {a.brief ? ` · ${a.brief}` : ''}
                              </span>
                              <span
                                className={`shrink-0 rounded-full border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_PILL[status]}`}
                              >
                                {t(`workspace.portal.status.${status}`)}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {tasks.length > 2 && (
                      <p className='text-xs text-stone-500'>
                        {t('workspace.portal.moreTasks', { count: tasks.length - 2 })}
                      </p>
                    )}

                    <div className='flex flex-wrap items-center justify-between gap-2 pt-1'>
                      {lead?.dueDate ? (
                        <span className='inline-flex items-center gap-1 text-xs font-medium text-amber-800'>
                          <Clock className='w-3.5 h-3.5 text-amber-600' aria-hidden='true' />
                          {t('workspace.portal.dueOn', {
                            date: dateFmt.format(new Date(lead.dueDate)),
                          })}
                        </span>
                      ) : (
                        <span />
                      )}
                      <button
                        type='button'
                        onClick={() => onOpenSeries(s.id)}
                        data-testid={`open-series-btn-${s.id}`}
                        className={`focus-ring inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                          isPrimaryCta
                            ? 'bg-orange-600 hover:bg-orange-700 text-white shadow-xs'
                            : 'bg-white hover:bg-orange-50 text-stone-800 hover:text-orange-800 border border-stone-200 hover:border-orange-300 shadow-2xs'
                        }`}
                      >
                        <span>{t('workspace.portal.openMyWork')}</span>
                        <ArrowRight className='w-3.5 h-3.5' aria-hidden='true' />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
