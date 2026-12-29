import React from 'react';
import { BookOpen, ChevronLeft, ChevronRight, History, MoreHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { Pressable } from '@/shared/ui/Pressable';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Tabs, type TabItem } from '@/shared/ui/Tabs';
import type { DashboardTone } from '@/shared/ui/dashboard/statusTokens';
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
  modes: TabItem[];
  mode: string;
  onSelectMode: (mode: string) => void;
  /** Trạng thái ô / nút nộp của trang đang mở (lt-04, lt-05). */
  headerActions?: React.ReactNode;
  /** Đã bỏ ở bàn Letterer để tránh 403 provenance; truyền callback nếu cần hiện nút Lịch sử. */
  onOpenHistory?: () => void;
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

  const pageStrip = React.useRef<HTMLUListElement>(null);
  React.useEffect(() => {
    const list = pageStrip.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    const item = current.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    if (item.left < frame.left || item.right > frame.right)
      list.scrollLeft += item.left - frame.left - (frame.width - item.width) / 2;
  }, [selectedPageId, isLoading]);

  return (
    <div
      data-testid='letterer-desk'
      className='flex h-full min-h-0 w-full [&_button]:rounded-none [&_select]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_select]:min-h-10 max-sm:[&_summary]:min-h-10 [&_button>span.absolute]:rounded-none flex-col overflow-hidden bg-studio-hover text-studio-ink'
    >
      <header className='flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-studio-line-soft bg-studio-paper-pure px-3 py-2'>
        <nav
          aria-label={t('navigation.focus.breadcrumbAria')}
          className='flex min-w-0 flex-wrap items-center gap-2 text-xs text-studio-ink-muted'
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
            className='focus-ring inline-flex size-8 shrink-0 cursor-pointer items-center justify-center font-semibold text-studio-ink transition-colors hover:bg-studio-hover'
          >
            <ChevronLeft className='size-4' aria-hidden='true' />
            <span className='sr-only'>{t('production.lettererDesk.exit')}</span>
          </button>
          <select
            aria-label={t('production.lettererDesk.selectChapter', 'Chọn chương')}
            data-testid='letterer-chapter-select'
            value={chapterId ?? ''}
            onChange={(e) => onSelectChapter(e.target.value)}
            disabled={isLoading || chapters.length === 0}
            className='focus-ring h-8 w-auto min-w-0 max-w-[min(16rem,44vw)] cursor-pointer truncate rounded-none border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-medium text-studio-ink transition-colors hover:bg-studio-hover disabled:cursor-not-allowed disabled:opacity-60'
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
        {modes.length > 1 && (
          <Tabs
            className='max-w-full min-w-0 overflow-x-auto max-sm:order-last'
            items={modes}
            value={mode}
            onChange={onSelectMode}
            aria-label={t('production.lettererDesk.modeAria')}
          />
        )}
        <div className='ml-auto flex items-center gap-2'>
          {readerUrl && (
            <Link
              to={readerUrl}
              data-testid='letterer-desk-read'
              className='focus-ring inline-flex min-h-8 max-sm:min-h-10 items-center gap-2 rounded-none border border-studio-line-control bg-studio-paper-pure px-3 text-xs font-semibold text-studio-ink hover:bg-studio-hover'
            >
              <BookOpen className='h-4 w-4' aria-hidden='true' />
              <span className='max-sm:sr-only'>{t('production.lettererDesk.readChapter')}</span>
            </Link>
          )}
          <DeskMenu
            menuClassName='rounded-none border-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10'
            label={<MoreHorizontal className='h-4 w-4' aria-hidden='true' />}
            ariaLabel={t('production.lettererDesk.moreActions')}
            title={t('production.lettererDesk.moreActions')}
            variant='secondary'
            placement='bottom-end'
            testId='letterer-desk-more'
          >
            {menuItems}
            {onOpenHistory && (
              <DeskMenuItem
                icon={<History className='h-3.5 w-3.5' aria-hidden='true' />}
                onSelect={onOpenHistory}
                disabled={!chapterId}
              >
                {t('production.historyButton', 'Lịch sử')}
              </DeskMenuItem>
            )}
            <div className='border-t border-studio-line-soft px-3 pt-2 pb-1'>
              <LanguageSwitcher className='rounded-none!' />
            </div>
          </DeskMenu>
        </div>
        {headerActions}
      </header>

      <div className='flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden'>
        <nav
          aria-label={t('production.lettererDesk.pagesAria', 'Danh sách trang')}
          className='shrink-0 border-b border-studio-line-soft bg-studio-paper-pure lg:w-[190px] lg:overflow-y-auto lg:border-r'
        >
          <div className='hidden lg:flex items-baseline justify-between gap-2 p-3 whitespace-nowrap'>
            <h2 className='text-xs font-semibold text-studio-ink'>
              {pages.length
                ? t('production.lettererDesk.pagesTitle', { count: pages.length })
                : t('production.lettererDesk.pagesAria')}
            </h2>
            {donePages !== undefined && donePages > 0 && (
              <span className='font-mono text-xs text-studio-ink-subtle'>
                {t('production.lettererDesk.pagesDone', { done: donePages, total: pages.length })}
              </span>
            )}
          </div>
          {isLoading ? (
            <div className='flex gap-1.5 p-3 lg:flex-col'>
              <Skeleton className='h-10 w-full rounded-none' />
              <Skeleton className='h-10 w-full rounded-none' />
              <Skeleton className='h-10 w-full rounded-none' />
            </div>
          ) : (
            <ul
              ref={pageStrip}
              className='custom-scrollbar flex overflow-x-auto lg:block lg:divide-y lg:divide-studio-line-soft'
            >
              {pages.map((p) => {
                const isCurrent = p.id === selectedPageId;
                return (
                  <li className='shrink-0 max-lg:min-w-36' key={p.id}>
                    <Pressable
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => onSelectPage(p.id)}
                      className={cn(
                        'focus-ring flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-studio-ink hover:bg-studio-hover',
                        isCurrent && 'ring-2 ring-inset ring-studio-ink',
                      )}
                    >
                      {p.thumb}
                      <span className='min-w-0 flex-1 space-y-1'>
                        <span className='block font-medium'>
                          {t('production.lettererDesk.pageHeading', { page: p.pageNumber })}
                        </span>
                        {p.status ? (
                          <span
                            data-testid={isCurrent ? 'letterer-desk-cell-status' : undefined}
                            className='flex items-center gap-1.5 text-studio-ink-muted'
                          >
                            <span
                              aria-hidden='true'
                              className={cn(
                                'size-2 shrink-0',
                                p.status.tone === 'ok'
                                  ? 'bg-studio-ink'
                                  : p.status.tone === 'bad'
                                    ? 'bg-studio-danger'
                                    : ['doing', 'brand', 'todo'].includes(p.status.tone)
                                      ? 'bg-studio-accent'
                                      : 'bg-studio-ink-subtle',
                              )}
                            />
                            <span>{p.status.label}</span>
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

        <section className='flex min-w-0 flex-col max-lg:h-[68dvh] max-lg:shrink-0 lg:flex-1 lg:overflow-y-auto'>
          {!isLoading && toolbar && (
            <div className='sticky top-0 z-30 flex min-h-12 max-lg:max-h-[32dvh] max-lg:overflow-y-auto flex-wrap items-center gap-2 border-b border-studio-line-soft bg-studio-paper-pure px-3 py-1.5'>
              <div className='flex items-center gap-1 max-w-full'>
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
          )}
          <div
            aria-busy={isLoading}
            className='flex min-h-0 flex-1 items-start justify-center-safe overflow-auto bg-studio-zone p-2 md:p-4 [container-type:inline-size]'
            onClick={(e) => {
              if (e.target === e.currentTarget) onCanvasBackgroundClick?.();
            }}
          >
            {isLoading ? (
              <Skeleton className='aspect-[2/3] w-[480px] max-w-full rounded-none bg-studio-paper-pure' />
            ) : (
              canvas
            )}
          </div>
        </section>

        {aside && (
          <aside className='min-w-0 shrink-0 border-t border-studio-line-soft bg-studio-paper-pure lg:w-[310px] xl:w-[360px] lg:overflow-y-auto lg:border-l lg:border-t-0'>
            {aside}
          </aside>
        )}
      </div>
    </div>
  );
};
