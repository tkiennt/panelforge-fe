import { formatWorkDeadline } from '@/shared/lib/workDisplay';
// src/roles/writer/components/script/chapter-selection/ChapterSelectionView.tsx
import React, { useState, useMemo } from 'react';
import { PageContainer } from '@/shared/components/PageContainer';
import {
  BookOpen,
  Plus,
  Lock,
  Calendar,
  Clock,
  CheckCircle2,
  X,
  Layers,
  ChevronRight,
  Search,
  LayoutGrid,
  List,
  ArrowUpDown,
  Film,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { ChapterDto, CreateChapterRequest } from '@/services/chapter.service';
import { SeriesDetailDto } from '@/services/series.service';
import { formatChapterOption } from '@/roles/writer/utils/chapterFormat';
import { Button, Card, CardBody, Modal, PageHeader, StatusBadge } from '@/shared/ui';
import { formatSeriesFormat } from '@/shared/utils/seriesFormat';
import { useTranslation } from '@/lib/i18n';

interface ChapterSelectionViewProps {
  chapters: ChapterDto[];
  currentChapterId?: string | null;
  seriesDetail?: SeriesDetailDto | null;
  canCreateChapter?: boolean;
  loadingChapters?: boolean;
  onSelectChapter: (chapter: ChapterDto) => void;
  onCreateChapter?: (data: CreateChapterRequest) => Promise<void>;
  onShowToast?: (title: string, desc: string) => void;
  presentationMode?: 'editor' | 'reference';
  onReadChapter?: (chapter: ChapterDto) => void;
}

type StatusFilterType = 'all' | 'in_progress' | 'frozen' | 'approved';
type SortByType = 'chapter_asc' | 'chapter_desc' | 'newest' | 'oldest';
type ViewModeType = 'grid' | 'table';

export const ChapterSelectionView: React.FC<ChapterSelectionViewProps> = ({
  chapters,
  currentChapterId,
  seriesDetail,
  canCreateChapter = false,
  loadingChapters = false,
  onSelectChapter,
  onCreateChapter,
  onShowToast,
  presentationMode = 'editor',
  onReadChapter,
}) => {
  const { t, lang } = useTranslation('writer');
  const isReferenceMode = presentationMode === 'reference';
  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [chapterNumber, setChapterNumber] = useState<number>(() => {
    if (!chapters || chapters.length === 0) return 1;
    const maxNum = Math.max(...chapters.map((c) => c.chapterNumber || 0));
    return maxNum + 1;
  });
  const [title, setTitle] = useState('');
  const [outline, setOutline] = useState('');
  const [targetReleaseDate, setTargetReleaseDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Search, Filter, Sort, View Mode State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilterType>('all');
  const [sortBy, setSortBy] = useState<SortByType>('chapter_asc');
  const [viewMode, setViewMode] = useState<ViewModeType>('grid');

  // Stats calculation
  const stats = useMemo(() => {
    const total = chapters.length;
    const frozen = chapters.filter((c) => !!c.isScriptFrozen).length;
    const approved = chapters.filter(
      (c) => c.status === 'ChapterApproved' || c.status === 'HandedOffAndPublished',
    ).length;
    const inProgress = chapters.filter(
      (c) =>
        !c.isScriptFrozen &&
        c.scriptStatus !== 'InReview' &&
        c.scriptStatus !== 'Frozen' &&
        c.status !== 'ChapterApproved' &&
        c.status !== 'HandedOffAndPublished',
    ).length;
    return { total, frozen, approved, inProgress };
  }, [chapters]);

  // Filter & Sort
  const filteredChapters = useMemo(() => {
    let list = [...chapters];

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((chap) => {
        const matchNum =
          String(chap.chapterNumber).includes(q) ||
          t('chapterFormat.number', { number: chap.chapterNumber }).toLowerCase().includes(q);
        const matchTitle = (chap.title || '').toLowerCase().includes(q);
        const matchOutline = (chap.outline || '').toLowerCase().includes(q);
        return matchNum || matchTitle || matchOutline;
      });
    }

    // Status filter
    if (statusFilter === 'in_progress') {
      list = list.filter(
        (c) =>
          !c.isScriptFrozen &&
          c.scriptStatus !== 'InReview' &&
          c.scriptStatus !== 'Frozen' &&
          c.status !== 'ChapterApproved' &&
          c.status !== 'HandedOffAndPublished',
      );
    } else if (statusFilter === 'frozen') {
      list = list.filter((c) => !!c.isScriptFrozen);
    } else if (statusFilter === 'approved') {
      list = list.filter(
        (c) => c.status === 'ChapterApproved' || c.status === 'HandedOffAndPublished',
      );
    }

    // Sort
    list.sort((a, b) => {
      if (sortBy === 'chapter_asc') {
        return (a.chapterNumber || 0) - (b.chapterNumber || 0);
      }
      if (sortBy === 'chapter_desc') {
        return (b.chapterNumber || 0) - (a.chapterNumber || 0);
      }
      if (sortBy === 'newest') {
        const dateA = new Date(a.updatedAt || a.createdAt || 0).getTime();
        const dateB = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return dateB - dateA;
      }
      if (sortBy === 'oldest') {
        const dateA = new Date(a.createdAt || 0).getTime();
        const dateB = new Date(b.createdAt || 0).getTime();
        return dateA - dateB;
      }
      return 0;
    });

    return list;
  }, [chapters, searchQuery, statusFilter, sortBy, t]);

  const handleOpenCreateModal = () => {
    if (!canCreateChapter) {
      onShowToast?.(
        t('chapterSelectionView.noPermissionTitle'),
        t('chapterSelectionView.onlyProducerCanCreate'),
      );
      return;
    }
    const nextNum =
      chapters && chapters.length > 0
        ? Math.max(...chapters.map((c) => c.chapterNumber || 0)) + 1
        : 1;
    setChapterNumber(nextNum);
    setTitle('');
    setOutline('');
    setTargetReleaseDate('');
    setModalOpen(true);
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreateChapter || !onCreateChapter) {
      onShowToast?.(
        t('chapterSelectionView.noPermissionTitle'),
        t('chapterSelectionView.onlyProducerCanCreate'),
      );
      return;
    }
    if (chapterNumber < 1) {
      onShowToast?.(
        t('chapterSelectionView.inputErrorTitle'),
        t('chapterSelectionView.chapterNumberMinError'),
      );
      return;
    }

    setSubmitting(true);
    try {
      await onCreateChapter({
        chapterNumber,
        title: title.trim() || null,
        outline: outline.trim() || null,
        targetReleaseDate: targetReleaseDate || null,
      });
      setModalOpen(false);
      onShowToast?.(
        t('chapterSelectionView.createSuccessTitle'),
        t('chapterSelectionView.createSuccessDesc', { number: chapterNumber }),
      );
    } catch (err: any) {
      onShowToast?.(
        t('chapterSelectionView.createErrorTitle'),
        err.message || t('chapterSelectionView.createErrorFallback'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (chapter: ChapterDto) => {
    if (chapter.isScriptFrozen) {
      return (
        <StatusBadge
          kind='script'
          status='Frozen'
          label={
            <>
              <span>{t('chapterSelectionView.statusFrozen')}</span>
              {!isReferenceMode && chapter.scriptContentHash && (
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
    const status = String(chapter.status);
    const label =
      status === 'ChapterApproved'
        ? t('chapterSelectionView.statusApproved')
        : status === 'HandedOffAndPublished'
          ? t('chapterSelectionView.statusPublished')
          : status === 'PreProduction'
            ? t('chapterSelectionView.statusPreProduction')
            : t('chapterSelectionView.statusInProgress');
    return <StatusBadge kind='chapter' status={status || 'InProduction'} label={label} />;
  };

  const seriesTitle = seriesDetail?.title || '—';

  return (
    <PageContainer
      data-testid='chapter-selection-view'
      className='space-y-6 py-6 text-studio-ink font-sans'
    >
      {/* 1. TOP-BAR: TIÊU ĐỀ & THỐNG KÊ NHANH */}
      <PageHeader
        icon={<BookOpen className='w-5 h-5' />}
        title={
          isReferenceMode
            ? t('chapterSelectionView.referencePageTitle', { title: seriesTitle })
            : t('chapterSelectionView.pageTitle', { title: seriesTitle })
        }
        description={
          isReferenceMode ? (
            t('chapterSelectionView.referenceSubtitle')
          ) : (
            <span>
              <strong className='text-studio-ink font-semibold'>
                {t('chapterSelectionView.subtitleLead')}
              </strong>{' '}
              {t('chapterSelectionView.subtitleBody')}
            </span>
          )
        }
        actions={
          isReferenceMode ? undefined : (
            <div className='flex items-center gap-3 flex-wrap shrink-0'>
              {/* Tổng số chương */}
              <div className='flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-studio-paper-pure border border-studio-line-soft shadow-2xs'>
                <div className='w-8 h-8 rounded-lg bg-accent-soft text-accent-dark flex items-center justify-center'>
                  <BookOpen className='w-4 h-4' />
                </div>
                <div>
                  <div className='text-xs font-semibold uppercase text-studio-ink-subtle tracking-wide'>
                    {t('chapterSelectionView.statTotal')}
                  </div>
                  <div className='text-sm font-bold font-mono text-studio-ink'>{stats.total}</div>
                </div>
              </div>

              {/* Đang viết / In Production */}
              <div className='flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200/80 shadow-2xs'>
                <div className='w-8 h-8 rounded-lg bg-amber-100/80 flex items-center justify-center text-amber-800'>
                  <Clock className='w-4 h-4' />
                </div>
                <div>
                  <div className='text-xs font-semibold uppercase text-amber-800 tracking-wide'>
                    {t('chapterSelectionView.statInProgress')}
                  </div>
                  <div className='text-sm font-bold font-mono text-amber-900'>
                    {stats.inProgress}
                  </div>
                </div>
              </div>

              {/* Đã khóa / Frozen */}
              <div className='flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-indigo-50/70 border border-indigo-200/80 shadow-2xs'>
                <div className='w-8 h-8 rounded-lg bg-indigo-100/80 flex items-center justify-center text-indigo-800'>
                  <Lock className='w-4 h-4' />
                </div>
                <div>
                  <div className='text-xs font-semibold uppercase text-indigo-800 tracking-wide'>
                    {t('chapterSelectionView.statFrozen')}
                  </div>
                  <div className='text-sm font-bold font-mono text-indigo-900'>{stats.frozen}</div>
                </div>
              </div>

              {/* Đã duyệt */}
              <div className='flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200/80 shadow-2xs'>
                <div className='w-8 h-8 rounded-lg bg-emerald-100/80 flex items-center justify-center text-emerald-800'>
                  <CheckCircle2 className='w-4 h-4' />
                </div>
                <div>
                  <div className='text-xs font-semibold uppercase text-emerald-800 tracking-wide'>
                    {t('chapterSelectionView.statApproved')}
                  </div>
                  <div className='text-sm font-bold font-mono text-emerald-900'>
                    {stats.approved}
                  </div>
                </div>
              </div>
            </div>
          )
        }
      />

      {/* 2. THANH CÔNG CỤ: TÌM KIẾM, BỘ LỌC, SẮP XẾP, CHẾ ĐỘ XEM & TẠO CHƯƠNG */}
      <div className='bg-studio-paper-pure border border-studio-line-soft/80 rounded-2xl p-4 shadow-xs space-y-3'>
        <div className='flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3'>
          {/* Trái: Ô tìm kiếm nhanh */}
          <div className='relative flex-1 min-w-[240px] max-w-lg'>
            <Search className='w-4 h-4 text-studio-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none' />
            <input
              type='text'
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('chapterSelectionView.searchPlaceholder')}
              className='w-full pl-9 pr-8 py-2 text-xs bg-studio-paper-pure border border-head-line rounded-xl outline-none focus:border-studio-accent-dark focus:ring-1 focus:ring-[#C2410C] transition-all placeholder:text-studio-ink-faint'
            />
            {searchQuery && (
              <button
                type='button'
                onClick={() => setSearchQuery('')}
                className='absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-studio-ink-subtle hover:text-studio-ink rounded-md transition-colors'
              >
                <X className='w-3.5 h-3.5' />
              </button>
            )}
          </div>

          {/* Phải: Sắp xếp, View toggle & Nút Tạo chương */}
          <div className='flex items-center gap-2.5 flex-wrap justify-between lg:justify-end'>
            {/* Bộ chọn sắp xếp */}
            <div className='flex items-center gap-1.5 bg-studio-paper-pure border border-head-line rounded-xl px-2.5 py-1.5 shadow-2xs'>
              <ArrowUpDown className='w-3.5 h-3.5 text-studio-ink-subtle' />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortByType)}
                className='bg-transparent text-xs text-studio-ink font-medium outline-none cursor-pointer pr-1'
              >
                <option value='chapter_asc'>{t('chapterSelectionView.sortAsc')}</option>
                <option value='chapter_desc'>{t('chapterSelectionView.sortDesc')}</option>
                <option value='newest'>{t('chapterSelectionView.sortNewest')}</option>
                <option value='oldest'>{t('chapterSelectionView.sortOldest')}</option>
              </select>
            </div>

            {/* Chuyển đổi Grid / Table View */}
            <div className='flex items-center bg-studio-paper border border-head-line rounded-xl p-1 shadow-2xs'>
              <button
                type='button'
                onClick={() => setViewMode('grid')}
                title={t('chapterSelectionView.gridViewTitle')}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs font-semibold'
                    : 'text-studio-ink-subtle hover:text-studio-ink'
                }`}
              >
                <LayoutGrid className='w-4 h-4' />
              </button>
              <button
                type='button'
                onClick={() => setViewMode('table')}
                title={t('chapterSelectionView.tableViewTitle')}
                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-studio-paper-pure text-studio-accent-text shadow-2xs font-semibold'
                    : 'text-studio-ink-subtle hover:text-studio-ink'
                }`}
              >
                <List className='w-4 h-4' />
              </button>
            </div>

            {/* Nút "+ Tạo chương mới" */}
            {canCreateChapter && (
              <button
                type='button'
                data-testid='create-chapter-btn'
                onClick={handleOpenCreateModal}
                className='inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-studio-accent-ink bg-studio-accent-dark hover:bg-[#9A3412] dark:hover:bg-studio-accent-hover active:scale-95 rounded-xl shadow-xs transition-all duration-200 cursor-pointer shrink-0'
              >
                <Plus className='w-4 h-4' />
                <span>{t('chapterSelectionView.createChapterBtn')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Dòng bộ lọc trạng thái (Status Filter Pills/Tabs) */}
        <div className='flex items-center gap-1.5 overflow-x-auto custom-scrollbar pt-1 border-t border-head-line'>
          <span className='text-xs font-semibold text-studio-ink-subtle uppercase tracking-wider mr-1.5 shrink-0 flex items-center gap-1'>
            <SlidersHorizontal className='w-3 h-3 text-[#A8A29E]' />
            {t('chapterSelectionView.filterLabel')}
          </span>

          {/* Tất cả */}
          <button
            type='button'
            onClick={() => setStatusFilter('all')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer shrink-0 ${
              statusFilter === 'all'
                ? 'bg-stone-900 text-white shadow-2xs font-bold'
                : 'bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-paper-warm border border-head-line'
            }`}
          >
            <span>{t('chapterSelectionView.filterAll')}</span>
            <span
              className={`text-xs px-1.5 py-0.2 rounded-full font-mono ${
                statusFilter === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-studio-paper text-studio-ink-subtle'
              }`}
            >
              {stats.total}
            </span>
          </button>

          {/* Đang sản xuất */}
          <button
            type='button'
            onClick={() => setStatusFilter('in_progress')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer shrink-0 ${
              statusFilter === 'in_progress'
                ? 'bg-amber-800 text-white shadow-2xs font-bold'
                : 'bg-studio-paper-pure text-amber-800 hover:bg-amber-50/50 border border-amber-200'
            }`}
          >
            <Clock className='w-3 h-3' />
            <span>{t('chapterSelectionView.filterInProgress')}</span>
            <span
              className={`text-xs px-1.5 py-0.2 rounded-full font-mono ${
                statusFilter === 'in_progress'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {stats.inProgress}
            </span>
          </button>

          {/* Đã khóa (Frozen) */}
          <button
            type='button'
            onClick={() => setStatusFilter('frozen')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer shrink-0 ${
              statusFilter === 'frozen'
                ? 'bg-indigo-700 text-white shadow-2xs font-bold'
                : 'bg-studio-paper-pure text-indigo-700 hover:bg-indigo-50/50 border border-indigo-200'
            }`}
          >
            <Lock className='w-3 h-3' />
            <span>{t('chapterSelectionView.filterFrozen')}</span>
            <span
              className={`text-xs px-1.5 py-0.2 rounded-full font-mono ${
                statusFilter === 'frozen'
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-100 text-indigo-800'
              }`}
            >
              {stats.frozen}
            </span>
          </button>

          {/* Chờ duyệt / Đã duyệt */}
          <button
            type='button'
            onClick={() => setStatusFilter('approved')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer shrink-0 ${
              statusFilter === 'approved'
                ? 'bg-emerald-700 text-white shadow-2xs font-bold'
                : 'bg-studio-paper-pure text-emerald-700 hover:bg-emerald-50/50 border border-emerald-200'
            }`}
          >
            <CheckCircle2 className='w-3 h-3' />
            <span>{t('chapterSelectionView.filterApproved')}</span>
            <span
              className={`text-xs px-1.5 py-0.2 rounded-full font-mono ${
                statusFilter === 'approved'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {stats.approved}
            </span>
          </button>
        </div>
      </div>

      {/* 3. NỘI DUNG HIỂN THỊ DANH SÁCH CHƯƠNG */}
      {loadingChapters ? (
        <div className='text-center py-24 text-xs text-studio-ink-subtle bg-studio-paper-pure border border-head-line rounded-2xl'>
          <div className='inline-block animate-spin rounded-full h-7 w-7 border-2 border-studio-accent-dark border-t-transparent mb-3' />
          <p>{t('chapterSelectionView.loadingChapters')}</p>
        </div>
      ) : chapters.length === 0 ? (
        /* Empty State hoàn toàn chưa có chương nào */
        <div className='bg-head-wash border border-dashed border-head-line rounded-2xl p-12 text-center space-y-3'>
          <div className='w-12 h-12 rounded-2xl bg-studio-accent-soft border border-studio-accent/30 flex items-center justify-center text-studio-accent-text mx-auto'>
            <BookOpen className='w-6 h-6' />
          </div>
          <h3 className='text-base font-bold font-serif text-studio-ink'>
            {t('chapterSelectionView.emptyTitle')}
          </h3>
          <p className='text-xs text-studio-ink-muted max-w-md mx-auto'>
            {canCreateChapter
              ? t('chapterSelectionView.emptyProducerHint')
              : t('chapterSelectionView.emptyWriterHint')}
          </p>
          {canCreateChapter && (
            <button
              type='button'
              onClick={handleOpenCreateModal}
              className='inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-studio-accent-ink bg-studio-accent-dark hover:bg-[#9A3412] dark:hover:bg-studio-accent-hover rounded-xl shadow-xs transition-all cursor-pointer mt-2'
            >
              <Plus className='w-3.5 h-3.5' />
              <span>{t('chapterSelectionView.createChapter1Btn')}</span>
            </button>
          )}
        </div>
      ) : filteredChapters.length === 0 ? (
        /* Empty State khi bộ lọc hoặc tìm kiếm không khớp kết quả */
        <div className='bg-head-wash border border-dashed border-head-line rounded-2xl p-12 text-center space-y-3'>
          <div className='w-12 h-12 rounded-2xl bg-studio-paper border border-head-line flex items-center justify-center text-studio-ink-subtle mx-auto'>
            <Search className='w-6 h-6' />
          </div>
          <h3 className='text-base font-bold font-serif text-studio-ink'>
            {t('chapterSelectionView.noMatchTitle')}
          </h3>
          <p className='text-xs text-studio-ink-muted max-w-md mx-auto'>
            {t('chapterSelectionView.noMatchDesc', { query: searchQuery })}
          </p>
          <button
            type='button'
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
            }}
            className='inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-studio-ink bg-studio-paper-pure hover:bg-studio-paper-warm border border-head-line rounded-xl shadow-2xs transition-all cursor-pointer mt-2'
          >
            <RotateCcw className='w-3.5 h-3.5 text-studio-ink-subtle' />
            <span>{t('chapterSelectionView.resetFiltersBtn')}</span>
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* CHẾ ĐỘ XEM GRID (CSS Grid co giãn thích ứng full-width) */
        <div className='grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-5'>
          {filteredChapters.map((chapter) => {
            const formattedDate = chapter.targetReleaseDate
              ? formatWorkDeadline(chapter.targetReleaseDate, lang)
              : chapter.updatedAt
                ? new Intl.DateTimeFormat(lang, {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                  }).format(new Date(chapter.updatedAt))
                : '—';

            return (
              <Card
                key={chapter.id}
                data-testid={`chapter-card-${chapter.chapterNumber}`}
                onClick={() => onSelectChapter(chapter)}
                aria-current={chapter.id === currentChapterId ? 'true' : undefined}
                className='aria-[current=true]:ring-2 aria-[current=true]:ring-orange-500 group flex h-full cursor-pointer flex-col rounded-2xl shadow-xs transition-all duration-200 hover:border-studio-accent-hover/50 hover:shadow-md'
              >
                <CardBody className='flex flex-1 flex-col gap-4 p-5'>
                  {/* Header card: Số thứ tự chương, định dạng & phiên bản */}
                  <div className='flex items-center justify-between gap-2'>
                    <div className='flex min-w-0 items-center gap-1.5'>
                      <span className='shrink-0 rounded-lg border border-orange-200/60 bg-studio-accent-soft px-2 py-0.5 font-mono text-xs font-bold text-studio-accent-hover'>
                        CH.{chapter.chapterNumber}
                      </span>
                      {seriesDetail?.format && (
                        <span className='truncate rounded bg-studio-hover px-2 py-0.5 font-label-sm text-xs font-semibold text-studio-ink-muted'>
                          {formatSeriesFormat(seriesDetail.format)}
                        </span>
                      )}
                    </div>
                    <span className='shrink-0 rounded-md border border-studio-line-soft/80 bg-studio-paper-warm px-2 py-0.5 font-mono text-xs text-studio-ink-subtle'>
                      v{chapter.versionVector || 1}
                    </span>
                  </div>

                  {/* Tiêu đề (tối đa 2 dòng) & trạng thái */}
                  <div className='space-y-2'>
                    <h3
                      title={formatChapterOption(chapter.chapterNumber, chapter.title)}
                      className='line-clamp-2 min-h-[2.75rem] font-serif text-base font-bold leading-snug text-studio-ink transition-colors group-hover:text-studio-accent-hover'
                    >
                      {formatChapterOption(chapter.chapterNumber, chapter.title)}
                    </h3>
                    <div className='min-w-0 [&>span]:max-w-full [&>span]:whitespace-normal [&>span]:text-left'>
                      {getStatusBadge(chapter)}
                    </div>
                  </div>

                  {/* Đoạn tóm tắt/ghi chú (cố định 3 dòng, không cắt nửa chữ) */}
                  {!isReferenceMode && (
                    <div className='rounded-xl border border-studio-line-soft/80 bg-studio-paper-warm px-3 py-2.5'>
                      <p className='line-clamp-3 min-h-15 text-xs italic leading-5 text-studio-ink-muted'>
                        {chapter.outline
                          ? `“${chapter.outline}”`
                          : t('chapterSelectionView.noOutline')}
                      </p>
                    </div>
                  )}

                  {/* Tiến độ trang */}
                  {!isReferenceMode && (
                    <div className='space-y-1.5'>
                      <div className='flex justify-between text-xs font-medium'>
                        <span className='text-studio-ink-subtle'>
                          {t('chapterSelectionView.scriptProgress')}
                        </span>
                        <span className='font-mono font-bold text-studio-ink'>
                          {t('chapterSelectionView.pagesCount', { count: chapter.pagesCount ?? 0 })}
                        </span>
                      </div>
                      <div className='w-full h-1.5 rounded-full bg-studio-hover overflow-hidden'>
                        <div
                          className='h-full bg-studio-accent-hover rounded-full transition-all duration-500'
                          style={{
                            width: chapter.isScriptFrozen
                              ? '100%'
                              : (chapter.pagesCount ?? 0) > 0
                                ? '60%'
                                : '10%',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Thống kê quy mô phân cảnh & trang */}
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-studio-ink-subtle'>
                    <span className='inline-flex items-center gap-1'>
                      <Film className='size-3.5 text-studio-ink-faint' />
                      <span>
                        {t('chapterSelectionView.scenesCount', { count: chapter.scenesCount ?? 0 })}
                      </span>
                    </span>
                    <span aria-hidden='true'>•</span>
                    <span className='inline-flex items-center gap-1'>
                      <Layers className='size-3.5 text-studio-ink-faint' />
                      <span>{chapter.pagesCount ?? 0} trang</span>
                    </span>
                  </div>
                </CardBody>

                {/* Card Footer: Ngày cập nhật, nút phụ "Đọc demo" và nút chính "Mở kịch bản" */}
                <div className='flex flex-col gap-2.5 border-t border-studio-line-soft/80 bg-studio-paper-warm/60 px-5 py-3.5'>
                  <div className='flex items-center gap-2'>
                    {formattedDate !== '—' && (
                      <div className='flex min-w-0 items-center gap-1.5 font-mono text-xs text-studio-ink-subtle'>
                        <Calendar className='size-3.5 shrink-0 text-studio-ink-faint' />
                        <span className='truncate'>{formattedDate}</span>
                      </div>
                    )}
                    {onReadChapter && (
                      <Button
                        size='sm'
                        variant='secondary'
                        data-testid={`writer-read-chapter-btn-${chapter.chapterNumber}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onReadChapter(chapter);
                        }}
                        title={t(
                          'chapterSelectionView.readChapterTooltip',
                          'Đọc thử trang tranh cả chương',
                        )}
                        leadingIcon={<BookOpen className='text-orange-600' />}
                        className='ml-auto shrink-0 whitespace-nowrap'
                      >
                        {t('chapterSelectionView.readChapterBtn', 'Đọc demo')}
                      </Button>
                    )}
                  </div>

                  <Button
                    variant={
                      chapter.isScriptFrozen ||
                      chapter.scriptStatus === 'InReview' ||
                      isReferenceMode
                        ? 'secondary'
                        : 'primary'
                    }
                    size='md'
                    className='w-full'
                    trailingIcon={<ChevronRight />}
                  >
                    {isReferenceMode
                      ? t('chapterSelectionView.openReference')
                      : chapter.isScriptFrozen || chapter.scriptStatus === 'InReview'
                        ? t('chapterSelectionView.viewScript')
                        : t('collaboration.writerStudio.openScriptChapter', {
                            chapter: chapter.chapterNumber,
                          })}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* CHẾ ĐỘ XEM BẢNG (Table/List View để duyệt nhanh nhiều chương) */
        <div className='bg-studio-paper-pure border border-head-line rounded-2xl shadow-xs overflow-hidden'>
          <div className='overflow-x-auto'>
            <table className='w-full text-left border-collapse text-xs'>
              <thead className='bg-head-wash text-kraft-ink text-xs font-semibold uppercase tracking-wide border-b border-head-line whitespace-nowrap'>
                <tr>
                  <th className='py-3 px-3 pl-4'>{t('chapterSelectionView.colChapter')}</th>
                  <th className='py-3 px-3'>{t('chapterSelectionView.colTitle')}</th>
                  <th className='py-3 px-3 w-full'>{t('chapterSelectionView.colOutline')}</th>
                  <th className='py-3 px-3'>{t('chapterSelectionView.colStatus')}</th>
                  <th className='py-3 px-3'>{t('chapterSelectionView.colScale')}</th>
                  <th className='py-3 px-3'>{t('chapterSelectionView.colDeadline')}</th>
                  <th className='py-3 px-3 pr-4 text-right'>
                    {t('chapterSelectionView.colAction')}
                  </th>
                </tr>
              </thead>
              <tbody className='divide-y divide-[#EBE7DF]'>
                {filteredChapters.map((chapter) => (
                  <tr
                    key={chapter.id}
                    aria-current={chapter.id === currentChapterId ? 'true' : undefined}
                    data-testid={`chapter-card-${chapter.chapterNumber}`}
                    onClick={() => onSelectChapter(chapter)}
                    className='hover:bg-[#FFF8F2] aria-[current=true]:bg-studio-accent-soft transition-colors cursor-pointer group'
                  >
                    <td className='py-3.5 px-3 pl-4 whitespace-nowrap'>
                      <span className='inline-flex font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-studio-accent-soft border border-orange-200 text-studio-accent-text'>
                        {t('chapterSelectionView.chapterBadge', {
                          number: chapter.chapterNumber,
                        })}
                      </span>
                      <span
                        title={t('chapterSelectionView.colVersion')}
                        className='block mt-1 font-mono text-xs text-studio-ink-subtle'
                      >
                        v{chapter.versionVector || 1}
                      </span>
                    </td>
                    <td className='py-3.5 px-3 min-w-[180px] max-w-[260px]'>
                      <span
                        title={formatChapterOption(chapter.chapterNumber, chapter.title)}
                        className='line-clamp-2 font-semibold font-serif text-sm text-studio-ink group-hover:text-studio-accent-text'
                      >
                        {formatChapterOption(chapter.chapterNumber, chapter.title)}
                      </span>
                    </td>
                    <td
                      title={chapter.outline || undefined}
                      className='py-3.5 px-3 max-w-0 truncate italic text-studio-ink-muted'
                    >
                      {chapter.outline ? `“${chapter.outline}”` : '—'}
                    </td>
                    <td className='py-3.5 px-3 whitespace-nowrap'>{getStatusBadge(chapter)}</td>
                    <td className='py-3.5 px-3 whitespace-nowrap text-studio-ink-muted tabular-nums'>
                      {t('chapterSelectionView.scaleFormat', {
                        scenes: chapter.scenesCount ?? 0,
                        pages: chapter.pagesCount ?? 0,
                      })}
                    </td>
                    <td className='py-3.5 px-3 whitespace-nowrap text-studio-ink-subtle tabular-nums'>
                      {formatWorkDeadline(chapter.targetReleaseDate, lang) || '—'}
                    </td>
                    <td className='py-3.5 px-3 pr-4 text-right whitespace-nowrap'>
                      <div className='inline-flex items-center justify-end gap-2'>
                        {onReadChapter && (
                          <button
                            type='button'
                            data-testid={`writer-read-chapter-row-btn-${chapter.chapterNumber}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onReadChapter(chapter);
                            }}
                            title={t(
                              'chapterSelectionView.readChapterTooltip',
                              'Đọc thử trang tranh cả chương',
                            )}
                            className='inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm hover:border-studio-accent-border text-studio-ink-muted text-xs font-semibold transition-colors cursor-pointer shadow-2xs'
                          >
                            <BookOpen className='w-3.5 h-3.5 text-orange-600' />
                            <span>{t('chapterSelectionView.readChapterBtn', 'Đọc demo')}</span>
                          </button>
                        )}

                        <button
                          type='button'
                          className='inline-flex items-center gap-1 text-xs font-bold text-studio-accent-text group-hover:translate-x-1 transition-transform'
                        >
                          <span>
                            {isReferenceMode
                              ? t('chapterSelectionView.openReference')
                              : chapter.isScriptFrozen
                                ? t('chapterSelectionView.viewScript')
                                : t('chapterSelectionView.writeScript')}
                          </span>
                          <ChevronRight className='w-4 h-4' />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. MODAL KHỞI TẠO CHƯƠNG MỚI (Chỉ Producer) */}
      {canCreateChapter && (
        <Modal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          size='md'
          closeLabel={t('chapterSelectionView.close')}
          title={t('chapterSelectionView.createModalTitle')}
        >
          <form onSubmit={handleSubmitCreate} className='space-y-4'>
            <div>
              <label className='block text-xs font-bold text-studio-ink mb-1'>
                {t('chapterSelectionView.chapterNumberLabel')}{' '}
                <span className='text-rose-500'>*</span>
              </label>
              <input
                type='number'
                min={1}
                required
                value={chapterNumber}
                onChange={(e) => setChapterNumber(parseInt(e.target.value, 10) || 1)}
                className='w-full px-3 py-2 text-xs bg-studio-paper-pure border border-head-line rounded-xl outline-none focus:border-studio-accent-dark font-mono'
              />
            </div>

            <div>
              <label className='block text-xs font-bold text-studio-ink mb-1'>
                {t('chapterSelectionView.chapterTitleLabel')}
              </label>
              <input
                type='text'
                placeholder={t('chapterSelectionView.chapterTitlePlaceholder')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className='w-full px-3 py-2 text-xs bg-studio-paper-pure border border-head-line rounded-xl outline-none focus:border-studio-accent-dark'
              />
            </div>

            <div>
              <label className='block text-xs font-bold text-studio-ink mb-1'>
                {t('chapterSelectionView.chapterOutlineLabel')}
              </label>
              <textarea
                rows={3}
                placeholder={t('chapterSelectionView.chapterOutlinePlaceholder')}
                value={outline}
                onChange={(e) => setOutline(e.target.value)}
                className='w-full px-3 py-2 text-xs bg-studio-paper-pure border border-head-line rounded-xl outline-none focus:border-studio-accent-dark resize-none'
              />
            </div>

            <div>
              <label className='block text-xs font-bold text-studio-ink mb-1'>
                {t('chapterSelectionView.targetDateLabel')}
              </label>
              <input
                type='date'
                value={targetReleaseDate}
                onChange={(e) => setTargetReleaseDate(e.target.value)}
                className='w-full px-3 py-2 text-xs bg-studio-paper-pure border border-head-line rounded-xl outline-none focus:border-studio-accent-dark font-mono'
              />
            </div>

            <div className='pt-3 border-t border-[#EBE7DF] flex items-center justify-end gap-2'>
              <button
                type='button'
                onClick={() => setModalOpen(false)}
                className='px-4 py-2 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink hover:bg-studio-hover rounded-xl transition-colors cursor-pointer'
              >
                {t('chapterSelectionView.cancel')}
              </button>
              <button
                type='submit'
                disabled={submitting}
                className='px-4 py-2 text-xs font-bold text-studio-accent-ink bg-studio-accent-dark hover:bg-[#9A3412] dark:hover:bg-studio-accent-hover rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50'
              >
                {submitting
                  ? t('chapterSelectionView.creating')
                  : t('chapterSelectionView.createSubmitBtn')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </PageContainer>
  );
};
