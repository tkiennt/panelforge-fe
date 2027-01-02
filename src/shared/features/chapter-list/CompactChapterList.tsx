import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  RotateCcw,
  Search,
} from 'lucide-react';
import { Button, Card, DataTable, EmptyState, IconButton, SearchInput, Spinner } from '@/shared/ui';
import type { ChapterDto } from '@/services/chapter.service';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  getRowDate,
  matchesChapterSearch,
  sortChapters,
  type ChapterSort,
  type ChapterSortKey,
} from './chapterListModel';

export type ChapterFilterTone = 'neutral' | 'amber' | 'indigo' | 'emerald';

export interface ChapterListFilter {
  id: string;
  label: string;
  icon?: React.ReactNode;
  tone: ChapterFilterTone;
  match: (chapter: ChapterDto) => boolean;
}

const FILTER_TONES: Record<ChapterFilterTone, { idle: string; active: string }> = {
  neutral: {
    idle: 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
    active: 'border-studio-ink bg-studio-ink text-studio-paper-pure',
  },
  amber: {
    idle: 'border-studio-warning-line text-studio-warning hover:bg-studio-warning-soft',
    active: 'border-transparent bg-studio-warning text-studio-paper-pure',
  },
  indigo: {
    idle: 'border-studio-info/30 text-studio-info hover:bg-studio-info/10',
    active: 'border-studio-info bg-studio-info text-studio-paper-pure',
  },
  emerald: {
    idle: 'border-studio-success/40 text-studio-success hover:bg-studio-mint-soft',
    active: 'border-studio-success bg-studio-success text-studio-paper-pure',
  },
};

export interface CompactChapterListProps {
  chapters: ChapterDto[];
  /** Bộ lọc trạng thái; mục đầu tiên là mặc định ("Tất cả"). */
  filters: ChapterListFilter[];
  statusRank: (chapter: ChapterDto) => number;
  renderStatus: (chapter: ChapterDto) => React.ReactNode;
  renderActions: (chapter: ChapterDto) => React.ReactNode;
  /** Dòng phụ dưới tiêu đề (đề cương, lý do bị khoá, "Việc của tôi"...). */
  renderNote?: (chapter: ChapterDto) => React.ReactNode;
  /** Trả về lý do khi chương chưa mở được; dòng đó không bấm được và hiện lý do khi rê chuột. */
  getBlockReason?: (chapter: ChapterDto) => string | null;
  onOpenChapter: (chapter: ChapterDto) => void;
  currentChapterId?: string | null;
  showVersion?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle: React.ReactNode;
  emptyDescription?: React.ReactNode;
  emptyAction?: React.ReactNode;
  /** Tiền tố data-testid, vd `script` → `script-row-1`. */
  testIdPrefix: string;
}

const SORT_KEYS: ChapterSortKey[] = ['number', 'title', 'status', 'date'];

/**
 * Danh sách chương dạng bảng gọn dùng chung (Kịch bản, chọn chương của Artist / Letterer):
 * tìm kiếm, lọc trạng thái, sắp xếp theo tiêu đề cột; cột phụ ẩn theo chiều rộng khung.
 */
export const CompactChapterList: React.FC<CompactChapterListProps> = ({
  chapters,
  filters,
  statusRank,
  renderStatus,
  renderActions,
  renderNote,
  getBlockReason,
  onOpenChapter,
  currentChapterId,
  showVersion = true,
  loading = false,
  error,
  onRetry,
  emptyTitle,
  emptyDescription,
  emptyAction,
  testIdPrefix,
}) => {
  const { t: tf, lang } = useTranslation('features');
  const t = (key: string, params?: Record<string, string | number>) =>
    tf(`chapterList.${key}`, params);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterId, setFilterId] = useState(filters[0]?.id);
  const [sort, setSort] = useState<ChapterSort>({ key: 'number', direction: 'asc' });

  const activeFilter = filters.find((f) => f.id === filterId) ?? filters[0];
  const counts = useMemo(
    () => Object.fromEntries(filters.map((f) => [f.id, chapters.filter(f.match).length])),
    [chapters, filters],
  );
  const rows = useMemo(() => {
    const filtered = chapters.filter(
      (c) => (!activeFilter || activeFilter.match(c)) && matchesChapterSearch(c, searchQuery),
    );
    return sortChapters(filtered, sort, lang, statusRank);
  }, [chapters, activeFilter, searchQuery, sort, lang, statusRank]);

  const columnLabel = (key: ChapterSortKey) =>
    t({ number: 'colChapter', title: 'colTitle', status: 'colStatus', date: 'colDate' }[key]);

  const toggleSort = (key: ChapterSortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'date' ? 'desc' : 'asc' },
    );

  const formatRowDate = (value: string | null, isDeadline: boolean) => {
    if (!value) return '—';
    return isDeadline
      ? formatWorkDeadline(value, lang) || '—'
      : new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
          new Date(value),
        );
  };

  const renderSortHeader = (sortKey: ChapterSortKey, className?: string) => {
    const active = sort.key === sortKey;
    const Icon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th
        key={sortKey}
        scope='col'
        className={className}
        aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
      >
        <button
          type='button'
          data-testid={`${testIdPrefix}-sort-${sortKey}`}
          onClick={() => toggleSort(sortKey)}
          title={t('sortByColumn', { column: columnLabel(sortKey) })}
          className={cn(
            'inline-flex items-center gap-1 rounded-md -mx-1 px-1 py-0.5 cursor-pointer hover:text-studio-ink focus-visible:outline-2 focus-visible:outline-studio-accent-hover',
            active && 'text-studio-ink',
          )}
        >
          <span>{columnLabel(sortKey)}</span>
          <Icon
            aria-hidden='true'
            className={cn(
              'size-3.5',
              active ? 'text-studio-accent-text' : 'text-studio-ink-subtle',
            )}
          />
        </button>
      </th>
    );
  };

  const renderBody = () => {
    if (loading) {
      return (
        <div className='py-16 text-center text-xs text-studio-ink-subtle'>
          <Spinner size='lg' tone='brand' className='mx-auto mb-3 flex w-fit' />
          <p>{t('loading')}</p>
        </div>
      );
    }
    if (error) {
      return (
        <EmptyState
          className='py-12'
          icon={<AlertCircle className='text-studio-danger' />}
          title={t('errorTitle')}
          description={error}
          action={
            onRetry ? (
              <Button size='sm' leadingIcon={<RotateCcw />} onClick={onRetry}>
                {t('retry')}
              </Button>
            ) : undefined
          }
        />
      );
    }
    if (chapters.length === 0) {
      return (
        <EmptyState
          className='py-12'
          icon={<BookOpen />}
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      );
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          className='py-12'
          icon={<Search />}
          title={t('noMatchTitle')}
          description={t('noMatchDesc', { query: searchQuery })}
          action={
            <Button
              size='sm'
              leadingIcon={<RotateCcw />}
              onClick={() => {
                setSearchQuery('');
                setFilterId(filters[0]?.id);
              }}
            >
              {t('resetFiltersBtn')}
            </Button>
          }
        />
      );
    }
    return (
      <DataTable density='compact' className='[&_td]:align-middle'>
        <thead>
          <tr>
            {renderSortHeader('number', 'w-px pl-4')}
            {renderSortHeader('title')}
            {showVersion && (
              <th scope='col' className='hidden w-px @3xl:table-cell'>
                {t('colVersion')}
              </th>
            )}
            {renderSortHeader('status', 'w-px')}
            <th scope='col' className='hidden w-px @4xl:table-cell'>
              {t('colScale')}
            </th>
            {renderSortHeader('date', 'hidden w-px @3xl:table-cell')}
            <th scope='col' className='w-px pr-4 text-right'>
              <span className='sr-only'>{t('colActions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((chapter) => {
            const blockReason = getBlockReason?.(chapter) ?? null;
            const { value: dateValue, isDeadline } = getRowDate(chapter);
            const dateText = formatRowDate(dateValue, isDeadline);
            const scaleText = t('scale', { pages: chapter.pagesCount ?? 0 });
            const version = t('versionShort', { version: chapter.versionVector || 1 });
            const note = renderNote?.(chapter);
            return (
              <tr
                key={chapter.id}
                data-testid={`${testIdPrefix}-row-${chapter.chapterNumber}`}
                aria-current={chapter.id === currentChapterId ? 'true' : undefined}
                aria-disabled={blockReason ? 'true' : undefined}
                title={blockReason || undefined}
                onClick={() => !blockReason && onOpenChapter(chapter)}
                className={cn(
                  'group aria-[current=true]:bg-studio-accent-soft',
                  blockReason ? 'cursor-not-allowed' : 'cursor-pointer',
                )}
              >
                <td className='whitespace-nowrap pl-4'>
                  <span className='font-mono text-xs font-semibold tabular-nums text-studio-ink-muted'>
                    {t('chapterShort', { number: chapter.chapterNumber })}
                  </span>
                </td>
                <td className='w-full min-w-40 max-w-0'>
                  <div
                    className={cn(
                      'truncate font-serif text-sm font-semibold text-studio-ink',
                      !blockReason && 'group-hover:text-studio-accent-text',
                    )}
                    title={chapter.title || undefined}
                  >
                    {chapter.title || t('chapterShort', { number: chapter.chapterNumber })}
                  </div>
                  {note}
                  {/* Khung hẹp: gộp các cột bị ẩn vào một dòng phụ */}
                  <div className='truncate text-xs tabular-nums text-studio-ink-subtle @3xl:hidden'>
                    {showVersion ? `${version} · ` : ''}
                    {scaleText} · {dateText}
                  </div>
                </td>
                {showVersion && (
                  <td className='hidden whitespace-nowrap font-mono text-xs text-studio-ink-subtle @3xl:table-cell'>
                    {version}
                  </td>
                )}
                <td className='whitespace-nowrap'>{renderStatus(chapter)}</td>
                <td className='hidden whitespace-nowrap tabular-nums text-studio-ink-muted @4xl:table-cell'>
                  {scaleText}
                </td>
                <td
                  className='hidden whitespace-nowrap font-mono tabular-nums text-studio-ink-subtle @3xl:table-cell'
                  title={isDeadline ? t('deadlineTitle') : t('updatedTitle')}
                >
                  {dateText}
                </td>
                <td className='whitespace-nowrap pr-4 text-right'>
                  <div
                    className='inline-flex items-center justify-end gap-1.5'
                    onClick={(e) => e.stopPropagation()}
                  >
                    {renderActions(chapter)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>
    );
  };

  return (
    <Card className='@container overflow-hidden rounded-2xl'>
      <div className='flex flex-col gap-2.5 border-b border-studio-line-soft p-3 sm:p-4'>
        <div className='flex flex-wrap items-center gap-2'>
          <SearchInput
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
            placeholder={t('searchPlaceholder')}
            clearLabel={t('clearSearch')}
            data-testid={`${testIdPrefix}-search-input`}
            className='min-w-0 flex-1 basis-56 max-w-md'
          />
          <div className='flex items-center gap-1 @3xl:hidden'>
            <label className='sr-only' htmlFor={`${testIdPrefix}-sort-select`}>
              {t('sortLabel')}
            </label>
            <select
              id={`${testIdPrefix}-sort-select`}
              value={sort.key}
              onChange={(e) =>
                setSort((prev) => ({ ...prev, key: e.target.value as ChapterSortKey }))
              }
              className='min-h-9 rounded-full border border-studio-line-soft bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink'
            >
              {SORT_KEYS.map((key) => (
                <option key={key} value={key}>
                  {columnLabel(key)}
                </option>
              ))}
            </select>
            <IconButton
              variant='secondary'
              size='md'
              aria-label={sort.direction === 'asc' ? t('sortAsc') : t('sortDesc')}
              title={sort.direction === 'asc' ? t('sortAsc') : t('sortDesc')}
              onClick={() =>
                setSort((prev) => ({
                  ...prev,
                  direction: prev.direction === 'asc' ? 'desc' : 'asc',
                }))
              }
              icon={sort.direction === 'asc' ? <ArrowUp /> : <ArrowDown />}
            />
          </div>
        </div>

        <div
          role='group'
          aria-label={t('filterLabel')}
          className='flex items-center gap-1.5 overflow-x-auto custom-scrollbar'
        >
          {filters.map((f) => {
            const active = activeFilter?.id === f.id;
            const tone = FILTER_TONES[f.tone];
            return (
              <button
                key={f.id}
                type='button'
                aria-pressed={active}
                data-testid={`${testIdPrefix}-filter-${f.id}`}
                onClick={() => setFilterId(f.id)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer [&_svg]:size-3.5',
                  active ? tone.active : cn('bg-studio-paper-pure', tone.idle),
                )}
              >
                {f.icon}
                <span>{f.label}</span>
                <span className='font-mono tabular-nums opacity-80'>{counts[f.id]}</span>
              </button>
            );
          })}
        </div>
      </div>
      {renderBody()}
    </Card>
  );
};
