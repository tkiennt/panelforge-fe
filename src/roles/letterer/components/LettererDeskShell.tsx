import React from 'react';
import { BookOpen, ChevronLeft, ChevronRight, History, MoreHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { Pressable } from '@/shared/ui/Pressable';
import { Skeleton } from '@/shared/ui/Skeleton';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { formatWorkDeadline, workDeadlineBucket } from '@/shared/lib/workDisplay';
import { DeskMenu, DeskMenuItem } from '@/shared/ui/DeskMenu';

export interface LettererDeskPageItem {
  id: string;
  pageNumber: number;
  /** Dòng phụ, vd "3/5 bóng" hoặc "Chờ duyệt bố cục". */
  detail?: string;
  /** Nhãn nổi bật cho trang mình phụ trách. */
  badge?: string;
  status?: { label: string; tone: DashboardTone };
  /** Hình thu nhỏ bố cục trang. */
  thumb?: React.ReactNode;
}

export interface LettererDeskChapterOption {
  id: string;
  chapterNumber: number;
  title?: string | null;
}

export interface LettererDeskShellProps {
  onExit: () => void;
  seriesTitle: string;
  /** Hạn gần nhất của việc chữ trong chương đang mở; quá hạn thì tô rose như bàn vẽ. */
  dueDate?: string | null;
  chapters: LettererDeskChapterOption[];
  chapterId: string | null;
  onSelectChapter: (chapterId: string) => void;
  /** Chế độ "Đặt chữ" / "Dịch · ‹ngôn ngữ›"; ẩn khi chỉ có một chế độ. */
  modes: SegTabItem[];
  mode: string;
  onSelectMode: (mode: string) => void;
  /** Trạng thái ô / nút nộp của trang đang mở (lt-04, lt-05). */
  headerActions?: React.ReactNode;
  onOpenHistory: () => void;
  /** Đường dẫn đọc thử chương; bỏ trống thì không hiện nút. */
  readerUrl?: string;
  /** Mục thêm trong menu "…" trên Lịch sử. */
  menuItems?: React.ReactNode;
  /** Số trang đã xong, hiện cạnh tiêu đề cột trang. */
  donePages?: number;
  /** Dòng tóm tắt trang đang mở, đầu thanh trên trang. */
  canvasTitle?: React.ReactNode;
  pages: LettererDeskPageItem[];
  selectedPageId: string | null;
  onSelectPage: (pageId: string) => void;
  /** Thanh công cụ một hàng, dính đầu cột giữa. */
  toolbar?: React.ReactNode;
  canvas: React.ReactNode;
  /** Bấm vào vùng xám quanh trang (không trúng trang hay bóng): thường để bỏ chọn bóng. */
  onCanvasBackgroundClick?: () => void;
  /** Cột phải: danh sách thoại hoặc thuộc tính bóng (đặt chữ), danh sách ô dịch (dịch). */
  aside?: React.ReactNode;
  isLoading?: boolean;
}

/** Khung bàn chữ dùng chung cho đặt chữ và dịch: thanh trên, cột trang, trang truyện, cột phải. */
export const LettererDeskShell: React.FC<LettererDeskShellProps> = ({
  onExit,
  seriesTitle,
  dueDate = null,
  chapters,
  chapterId,
  onSelectChapter,
  modes,
  mode,
  onSelectMode,
  headerActions,
  onOpenHistory,
  readerUrl,
  menuItems,
  donePages,
  canvasTitle,
  pages,
  selectedPageId,
  onSelectPage,
  toolbar,
  canvas,
  onCanvasBackgroundClick,
  aside,
  isLoading = false,
}) => {
  const { t, lang } = useTranslation();
  const activeChapter = chapters.find((ch) => ch.id === chapterId) ?? null;
  const dueLabel = formatWorkDeadline(dueDate, lang);
  const isOverdue = workDeadlineBucket(dueDate) === 'overdue';
  const selectedIndex = pages.findIndex((p) => p.id === selectedPageId);
  const selected = selectedIndex >= 0 ? pages[selectedIndex] : null;
  const prev = selectedIndex > 0 ? pages[selectedIndex - 1] : null;
  const next = selectedIndex >= 0 ? (pages[selectedIndex + 1] ?? null) : null;

  return (
    <div
      data-testid='letterer-desk'
      className='flex h-full min-h-0 w-full flex-col overflow-hidden bg-studio-zone text-studio-ink'
    >
      <header className='flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-studio-line-soft bg-studio-paper-pure px-3 py-2'>
        {/* Cùng khung với header bàn viết / bàn vẽ: "‹ Ch.N" về Khung chương, rồi bộ chọn chương. */}
        <nav
          aria-label={t('navigation.focus.breadcrumbAria')}
          className='flex min-w-0 items-center gap-2 text-xs text-studio-ink-muted'
        >
          <button
            type='button'
            onClick={onExit}
            data-testid='letterer-desk-exit'
            title={
              activeChapter
                ? t('navigation.focus.backToChapterTooltip', {
                    number: activeChapter.chapterNumber,
                    title: seriesTitle,
                  })
                : t('production.lettererDesk.exit')
            }
            className='focus-ring inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-studio-line-control bg-studio-paper-pure px-3 font-semibold text-studio-ink transition-colors hover:bg-studio-hover'
          >
            {activeChapter
              ? t('navigation.focus.backToChapter', { number: activeChapter.chapterNumber })
              : t('production.lettererDesk.exit')}
          </button>
          <select
            aria-label={t('production.lettererDesk.selectChapter', 'Chọn chương')}
            data-testid='letterer-chapter-select'
            value={chapterId ?? ''}
            onChange={(e) => onSelectChapter(e.target.value)}
            disabled={isLoading || chapters.length === 0}
            className='focus-ring h-8 w-auto max-w-[16rem] cursor-pointer truncate rounded-full border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-medium text-studio-ink transition-colors hover:bg-studio-hover disabled:cursor-not-allowed disabled:opacity-60'
          >
            {chapters.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {formatChapterLabel(ch.chapterNumber, ch.title)}
              </option>
            ))}
          </select>
          {dueLabel && (
            <span
              data-testid='letterer-desk-due'
              data-overdue={isOverdue ? 'true' : undefined}
              className={cn(
                'font-mono whitespace-nowrap',
                isOverdue ? 'font-semibold text-studio-danger' : 'text-studio-ink-muted',
              )}
            >
              {t('production.dueDate', { date: dueLabel })}
            </span>
          )}
        </nav>
        {modes.length > 1 ? (
          <SegTabs
            items={modes}
            value={mode}
            onChange={onSelectMode}
            aria-label={t('production.lettererDesk.modeAria', 'Chế độ bàn chữ')}
          />
        ) : (
          modes.map((item) => (
            <span
              key={item.id}
              className='rounded-full border border-studio-accent-border bg-studio-accent-soft px-3 py-1 text-xs font-semibold text-studio-accent-text'
            >
              {item.label}
            </span>
          ))
        )}
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <LanguageSwitcher className='shrink-0' />
          {readerUrl && (
            <Link
              to={readerUrl}
              data-testid='letterer-desk-read'
              className='focus-ring inline-flex min-h-8 items-center gap-2 rounded-full border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink hover:bg-studio-hover'
            >
              <BookOpen className='h-4 w-4' aria-hidden='true' />
              {t('production.lettererDesk.readChapter')}
            </Link>
          )}
          <DeskMenu
            label={<MoreHorizontal className='h-4 w-4' aria-hidden='true' />}
            ariaLabel={t('production.lettererDesk.moreActions')}
            title={t('production.lettererDesk.moreActions')}
            variant='secondary'
            placement='bottom-end'
            testId='letterer-desk-more'
          >
            {menuItems}
            <DeskMenuItem
              icon={<History className='h-3.5 w-3.5' aria-hidden='true' />}
              onSelect={onOpenHistory}
              disabled={!chapterId}
            >
              {t('production.historyButton', 'Lịch sử')}
            </DeskMenuItem>
          </DeskMenu>
          {headerActions}
        </div>
      </header>

      <div className='grid min-h-0 flex-1 grid-cols-1 overflow-auto min-[761px]:grid-cols-[200px_minmax(0,1fr)] min-[1101px]:grid-cols-[200px_minmax(0,1fr)_360px] min-[1101px]:overflow-hidden'>
        <nav
          aria-label={t('production.lettererDesk.pagesAria', 'Danh sách trang')}
          className='max-h-[40vh] overflow-y-auto border-b border-studio-line-soft bg-studio-paper-pure p-3 min-[761px]:max-h-none min-[761px]:border-b-0 min-[761px]:border-r'
        >
          <div className='flex items-baseline justify-between gap-2 px-1 pb-3 whitespace-nowrap'>
            <h2 className='text-xs font-semibold text-studio-ink'>
              {t('production.lettererDesk.pagesTitle', { count: pages.length })}
            </h2>
            {donePages !== undefined && (
              <span className='font-mono text-xs text-studio-ink-subtle'>
                {t('production.lettererDesk.pagesDone', { done: donePages, total: pages.length })}
              </span>
            )}
          </div>
          {isLoading ? (
            <div className='space-y-1.5'>
              <Skeleton className='h-10 w-full rounded-md' />
              <Skeleton className='h-10 w-full rounded-md' />
              <Skeleton className='h-10 w-full rounded-md' />
            </div>
          ) : (
            <ul className='space-y-2'>
              {pages.map((p) => {
                const isCurrent = p.id === selectedPageId;
                return (
                  <li key={p.id}>
                    <Pressable
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => onSelectPage(p.id)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg border p-2 text-left text-xs transition-colors',
                        isCurrent
                          ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                          : 'border-studio-line-card bg-studio-paper-pure text-studio-ink hover:bg-studio-hover',
                      )}
                    >
                      {p.thumb}
                      <span className='min-w-0 flex-1 space-y-1'>
                        <span className='block font-medium'>
                          {t('production.lettererDesk.pageHeading', { page: p.pageNumber })}
                        </span>
                        {p.status ? (
                          <span
                            className={cn(
                              'inline-block rounded-full border px-2 py-0.5 font-medium',
                              toneTokens[p.status.tone].chip,
                            )}
                          >
                            {p.status.label}
                          </span>
                        ) : (
                          p.badge && (
                            <span className='block font-medium text-studio-accent-text'>
                              {p.badge}
                            </span>
                          )
                        )}
                        {p.detail && (
                          <span className='block text-studio-ink-muted'>{p.detail}</span>
                        )}
                      </span>
                    </Pressable>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>

        <section className='flex min-h-0 min-w-0 flex-col min-[1101px]:overflow-y-auto'>
          <div className='sticky top-0 z-30 flex min-h-12 flex-wrap items-center gap-2 border-b border-studio-line-soft bg-studio-paper-warm px-3 py-1.5'>
            <div className='flex items-center gap-1'>
              <Button
                size='sm'
                variant='ghost'
                className='px-2'
                aria-label={t('production.lettererDesk.prevPage')}
                title={t('production.lettererDesk.prevPage')}
                disabled={!prev}
                onClick={() => prev && onSelectPage(prev.id)}
              >
                <ChevronLeft className='h-4 w-4' aria-hidden='true' />
              </Button>
              <span className='text-xs font-semibold text-studio-ink'>
                {canvasTitle ??
                  (selected &&
                    t('production.lettererDesk.pageHeading', { page: selected.pageNumber }))}
              </span>
              <Button
                size='sm'
                variant='ghost'
                className='px-2'
                aria-label={t('production.lettererDesk.nextPage')}
                title={t('production.lettererDesk.nextPage')}
                disabled={!next}
                onClick={() => next && onSelectPage(next.id)}
              >
                <ChevronRight className='h-4 w-4' aria-hidden='true' />
              </Button>
            </div>
            {toolbar}
          </div>
          <div
            className='flex flex-1 items-start justify-center overflow-auto bg-studio-zone p-4'
            onClick={(e) => {
              if (e.target === e.currentTarget) onCanvasBackgroundClick?.();
            }}
          >
            {isLoading ? <Skeleton className='aspect-[2/3] w-[480px] max-w-full' /> : canvas}
          </div>
        </section>

        {aside && (
          <aside className='min-h-0 border-t border-studio-line-soft bg-studio-paper-pure min-[761px]:col-span-2 min-[1101px]:col-span-1 min-[1101px]:overflow-y-auto min-[1101px]:border-l min-[1101px]:border-t-0'>
            {aside}
          </aside>
        )}
      </div>
    </div>
  );
};
