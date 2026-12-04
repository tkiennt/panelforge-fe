import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Lock,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { PageContainer } from '@/shared/components/PageContainer';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  IconButton,
  PageHeader,
  SearchInput,
  Spinner,
  StatusBadge,
} from '@/shared/ui';
import type { ChapterDto } from '@/services/chapter.service';
import type { SeriesDetailDto } from '@/services/series.service';
import { formatSeriesFormat } from '@/shared/utils/seriesFormat';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  countByFilter,
  getRowDate,
  getRowStatus,
  matchesStatusFilter,
  sortChapters,
  type ScriptRowStatus,
  type ScriptSort,
  type ScriptSortKey,
  type ScriptStatusFilter,
} from './scriptListModel';
import { CreateChapterModal, type CreateChapterHandler } from './CreateChapterModal';

export interface ScriptChapterListProps {
  chapters: ChapterDto[];
  currentChapterId?: string | null;
  seriesDetail?: SeriesDetailDto | null;
  loadingChapters?: boolean;
  onSelectChapter: (chapter: ChapterDto) => void;
  /** Hiện nút "Đọc demo" trên mỗi dòng khi có. */
  onReadChapter?: (chapter: ChapterDto) => void;
  /** Chỉ Producer: bật nút và hộp thoại tạo chương. */
  canCreateChapter?: boolean;
  onCreateChapter?: CreateChapterHandler;
  onShowToast?: (title: string, desc: string) => void;
  /**
   * `editor`: người viết kịch bản (hiện đề cương và mã băm bản khóa).
   * `reference`: vai trò chỉ đọc kịch bản để đối chiếu (Artist, Letterer).
   */
  presentationMode?: 'editor' | 'reference';
  /** Khi false, nút chính luôn là "Xem kịch bản" (vd Editor mở màn duyệt). */
  canEditScript?: boolean;
}

const STATUS_FILTERS: {
  id: ScriptStatusFilter;
  labelKey: string;
  icon?: React.ReactNode;
  idle: string;
  active: string;
}[] = [
  {
    id: 'all',
    labelKey: 'filterAll',
    idle: 'border-studio-line-soft text-studio-ink-muted hover:bg-studio-hover',
    active: 'border-studio-ink bg-studio-ink text-studio-paper-pure',
  },
  {
    id: 'in_progress',
    labelKey: 'filterInProgress',
    icon: <Clock aria-hidden='true' />,
    idle: 'border-amber-200 text-amber-800 hover:bg-amber-50',
    active: 'border-amber-700 bg-amber-700 text-white',
  },
  {
    id: 'frozen',
    labelKey: 'filterFrozen',
    icon: <Lock aria-hidden='true' />,
    idle: 'border-indigo-200 text-indigo-700 hover:bg-indigo-50',
    active: 'border-indigo-700 bg-indigo-700 text-white',
  },
  {
    id: 'approved',
    labelKey: 'filterApproved',
    icon: <CheckCircle2 aria-hidden='true' />,
    idle: 'border-emerald-200 text-emerald-700 hover:bg-emerald-50',
    active: 'border-emerald-700 bg-emerald-700 text-white',
  },
];

const STATUS_LABEL_KEYS: Record<ScriptRowStatus, string> = {
  preProduction: 'statusPreProduction',
  inProgress: 'statusInProgress',
  frozen: 'statusFrozen',
  approved: 'statusApproved',
  published: 'statusPublished',
};

const SORT_KEYS: ScriptSortKey[] = ['number', 'title', 'status', 'date'];

export const ScriptChapterList: React.FC<ScriptChapterListProps> = ({
  chapters,
  currentChapterId,
  seriesDetail,
  loadingChapters = false,
  onSelectChapter,
  onReadChapter,
  canCreateChapter = false,
  onCreateChapter,
  onShowToast,
  presentationMode = 'editor',
  canEditScript = true,
}) => {
  const { t: tf, lang } = useTranslation('features');
  const t = (key: string, params?: Record<string, string | number>) =>
    tf(`scriptList.${key}`, params);
  const isReference = presentationMode === 'reference';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ScriptStatusFilter>('all');
  const [sort, setSort] = useState<ScriptSort>({ key: 'number', direction: 'asc' });
  const [createOpen, setCreateOpen] = useState(false);

  const counts = useMemo(() => countByFilter(chapters), [chapters]);

  const rows = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const filtered = chapters.filter((c) => {
      if (!matchesStatusFilter(c, statusFilter)) return false;
      if (!q) return true;
      return (
        String(c.chapterNumber).includes(q) ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.outline || '').toLowerCase().includes(q)
      );
    });
    return sortChapters(filtered, sort, lang);
  }, [chapters, searchQuery, statusFilter, sort, lang]);

  const columnLabel = (key: ScriptSortKey) =>
    t({ number: 'colChapter', title: 'colTitle', status: 'colStatus', date: 'colDate' }[key]);

  const toggleSort = (key: ScriptSortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'date' ? 'desc' : 'asc' },
    );

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
  };

  const openCreate = () => {
    if (!canCreateChapter || !onCreateChapter) {
      onShowToast?.(t('create.noPermissionTitle'), t('create.onlyProducer'));
      return;
    }
    setCreateOpen(true);
  };

  const formatRowDate = (value: string | null, isDeadline: boolean) => {
    if (!value) return '—';
    return isDeadline
      ? formatWorkDeadline(value, lang) || '—'
      : new Intl.DateTimeFormat(lang, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
          new Date(value),
        );
  };

  const renderStatus = (chapter: ChapterDto) => {
    const status = getRowStatus(chapter);
    const label = t(STATUS_LABEL_KEYS[status]);
    if (status === 'frozen') {
      return (
        <StatusBadge
          kind='script'
          status='Frozen'
          label={
            <>
              <span>{label}</span>
              {!isReference && chapter.scriptContentHash && (
                <span
                  className='font-mono'
                  title={`SHA-256: ${chapter.scriptContentHash}`}
                  data-testid={`chapter-hash-${chapter.chapterNumber}`}
                >
                  #{chapter.scriptContentHash.slice(0, 8)}
                </span>
              )}
            </>
          }
        />
      );
    }
    return (
      <StatusBadge kind='chapter' status={String(chapter.status || 'InProduction')} label={label} />
    );
  };

  const primaryLabel = (chapter: ChapterDto) =>
    isReference || !canEditScript || chapter.isScriptFrozen || chapter.scriptStatus === 'InReview'
      ? t('viewScript')
      : t('writeScript');

  const renderSortHeader = (sortKey: ScriptSortKey, className?: string) => {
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
          data-testid={`script-sort-${sortKey}`}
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
            className={cn('size-3.5', active ? 'text-studio-accent-text' : 'text-studio-ink-faint')}
          />
        </button>
      </th>
    );
  };

  const seriesTitle = seriesDetail?.title;
  const seriesFormat = seriesDetail?.format ? formatSeriesFormat(seriesDetail.format) : undefined;

  return (
    <PageContainer
      data-testid='script-chapter-list'
      className='space-y-4 py-6 text-studio-ink font-sans'
    >
      <PageHeader
        icon={<BookOpen className='w-5 h-5' />}
        eyebrow={seriesFormat}
        title={seriesTitle ? t('pageTitle', { title: seriesTitle }) : t('pageTitleBare')}
        description={isReference ? t('referenceSubtitle') : t('editorSubtitle')}
        actions={
          canCreateChapter ? (
            <Button
              variant='primary'
              size='sm'
              data-testid='create-chapter-btn'
              leadingIcon={<Plus />}
              onClick={openCreate}
            >
              {t('create.openBtn')}
            </Button>
          ) : undefined
        }
      />

      <Card className='@container overflow-hidden rounded-2xl'>
        {/* Thanh công cụ: tìm kiếm, lọc trạng thái, sắp xếp (dạng gọn cho màn hẹp) */}
        <div className='flex flex-col gap-2.5 border-b border-studio-line-soft p-3 sm:p-4'>
          <div className='flex flex-wrap items-center gap-2'>
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder={t('searchPlaceholder')}
              clearLabel={t('clearSearch')}
              className='min-w-0 flex-1 basis-56 max-w-md'
            />
            <div className='flex items-center gap-1 @3xl:hidden'>
              <label className='sr-only' htmlFor='script-sort-select'>
                {t('sortLabel')}
              </label>
              <select
                id='script-sort-select'
                value={sort.key}
                onChange={(e) =>
                  setSort((prev) => ({ ...prev, key: e.target.value as ScriptSortKey }))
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
            {STATUS_FILTERS.map((f) => {
              const active = statusFilter === f.id;
              return (
                <button
                  key={f.id}
                  type='button'
                  aria-pressed={active}
                  data-testid={`script-filter-${f.id}`}
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer [&_svg]:size-3.5',
                    active ? f.active : cn('bg-studio-paper-pure', f.idle),
                  )}
                >
                  {f.icon}
                  <span>{t(f.labelKey)}</span>
                  <span className='font-mono tabular-nums opacity-80'>{counts[f.id]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {loadingChapters ? (
          <div className='py-16 text-center text-xs text-studio-ink-subtle'>
            <Spinner size='lg' tone='brand' className='mx-auto mb-3 flex w-fit' />
            <p>{t('loading')}</p>
          </div>
        ) : chapters.length === 0 ? (
          <EmptyState
            className='py-12'
            icon={<BookOpen />}
            title={t('emptyTitle')}
            description={canCreateChapter ? t('emptyProducerHint') : t('emptyMemberHint')}
            actionLabel={canCreateChapter ? t('createChapter1Btn') : undefined}
            actionIcon={<Plus />}
            onAction={openCreate}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            className='py-12'
            icon={<Search />}
            title={t('noMatchTitle')}
            description={t('noMatchDesc', { query: searchQuery })}
            action={
              <Button size='sm' leadingIcon={<RotateCcw />} onClick={resetFilters}>
                {t('resetFiltersBtn')}
              </Button>
            }
          />
        ) : (
          <DataTable density='compact' className='[&_td]:align-middle'>
            <thead>
              <tr>
                {renderSortHeader('number', 'w-px pl-4')}
                {renderSortHeader('title')}
                <th scope='col' className='hidden w-px @3xl:table-cell'>
                  {t('colVersion')}
                </th>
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
                const { value: dateValue, isDeadline } = getRowDate(chapter);
                const dateText = formatRowDate(dateValue, isDeadline);
                const dateTitle = isDeadline ? t('deadlineTitle') : t('updatedTitle');
                const scaleText = t('scale', {
                  scenes: chapter.scenesCount ?? 0,
                  pages: chapter.pagesCount ?? 0,
                });
                const version = t('versionShort', { version: chapter.versionVector || 1 });
                return (
                  <tr
                    key={chapter.id}
                    data-testid={`script-row-${chapter.chapterNumber}`}
                    aria-current={chapter.id === currentChapterId ? 'true' : undefined}
                    onClick={() => onSelectChapter(chapter)}
                    className='group cursor-pointer aria-[current=true]:bg-studio-accent-soft'
                  >
                    <td className='whitespace-nowrap pl-4'>
                      <span className='inline-flex rounded-md border border-studio-accent-border bg-studio-accent-soft px-1.5 py-0.5 font-mono text-xs font-bold text-studio-accent-text'>
                        {t('chapterShort', { number: chapter.chapterNumber })}
                      </span>
                    </td>
                    <td className='w-full min-w-40 max-w-0'>
                      <div
                        className='truncate font-serif text-sm font-semibold text-studio-ink group-hover:text-studio-accent-text'
                        title={chapter.title || undefined}
                      >
                        {chapter.title || t('chapterShort', { number: chapter.chapterNumber })}
                      </div>
                      {!isReference && chapter.outline && (
                        <div
                          className='truncate text-xs italic text-studio-ink-subtle'
                          title={chapter.outline}
                        >
                          {chapter.outline}
                        </div>
                      )}
                      {/* Màn hẹp: gộp các cột bị ẩn vào một dòng phụ */}
                      <div className='truncate text-xs tabular-nums text-studio-ink-subtle @3xl:hidden'>
                        {version} · {scaleText} · {dateText}
                      </div>
                    </td>
                    <td className='hidden whitespace-nowrap font-mono text-xs text-studio-ink-subtle @3xl:table-cell'>
                      {version}
                    </td>
                    <td className='whitespace-nowrap'>{renderStatus(chapter)}</td>
                    <td className='hidden whitespace-nowrap tabular-nums text-studio-ink-muted @4xl:table-cell'>
                      {scaleText}
                    </td>
                    <td
                      className='hidden whitespace-nowrap font-mono tabular-nums text-studio-ink-subtle @3xl:table-cell'
                      title={dateTitle}
                    >
                      {dateText}
                    </td>
                    <td className='whitespace-nowrap pr-4 text-right'>
                      <div className='inline-flex items-center justify-end gap-1.5'>
                        {onReadChapter && (
                          <Button
                            size='sm'
                            variant='ghost'
                            data-testid={`script-read-btn-${chapter.chapterNumber}`}
                            title={t('readDemoTooltip')}
                            aria-label={t('readDemo')}
                            leadingIcon={<BookOpen className='text-studio-accent-text' />}
                            onClick={(e) => {
                              e.stopPropagation();
                              onReadChapter(chapter);
                            }}
                          >
                            <span className='hidden @5xl:inline'>{t('readDemo')}</span>
                          </Button>
                        )}
                        <Button
                          size='sm'
                          variant='secondary'
                          data-testid={`script-open-btn-${chapter.chapterNumber}`}
                          trailingIcon={<ChevronRight />}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectChapter(chapter);
                          }}
                        >
                          {primaryLabel(chapter)}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Card>

      {canCreateChapter && onCreateChapter && (
        <CreateChapterModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          nextChapterNumber={
            chapters.length > 0 ? Math.max(...chapters.map((c) => c.chapterNumber || 0)) + 1 : 1
          }
          onCreateChapter={onCreateChapter}
          onShowToast={onShowToast}
        />
      )}
    </PageContainer>
  );
};
