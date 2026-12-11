import React from 'react';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { LanguageSwitcher, useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { Skeleton } from '@/shared/ui/Skeleton';
import { SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { formatChapterLabel } from '@/shared/features/pipeline-board/productionBoard.utils';
import { formatWorkDeadline, workDeadlineBucket } from '@/shared/lib/workDisplay';

export interface LettererDeskPageItem {
  id: string;
  pageNumber: number;
  /** Dòng phụ, vd "3/5 bóng" hoặc "Chờ duyệt bố cục". */
  detail?: string;
  /** Nhãn nổi bật cho trang mình phụ trách. */
  badge?: string;
  status?: { label: string; tone: DashboardTone };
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
  /** Ẩn nhãn "Trang N" ở thanh trên khi headerActions đã ghi số trang. */
  hidePageHeading?: boolean;
  onOpenHistory: () => void;
  pages: LettererDeskPageItem[];
  selectedPageId: string | null;
  onSelectPage: (pageId: string) => void;
  /** Thanh công cụ một hàng, dính đầu cột giữa. */
  toolbar?: React.ReactNode;
  canvas: React.ReactNode;
  /** Bấm vào vùng xám quanh trang (không trúng trang hay bóng): thường để bỏ chọn bóng. */
  onCanvasBackgroundClick?: () => void;
  /** Cột phải: tab Thoại & SFX / Thuộc tính / Sửa đổi (đặt chữ) hoặc danh sách ô dịch. */
  aside?: React.ReactNode;
  isLoading?: boolean;
}

/** Khung bàn chữ L09/L12 (mock `letterHTML`, `.ws-*`): header, cột trang, canvas, cột phải. */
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
  hidePageHeading = false,
  onOpenHistory,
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
      className='flex h-full min-h-0 w-full flex-col overflow-hidden bg-studio-paper-warm text-studio-ink'
    >
      <header className='flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-studio-line-soft bg-studio-paper-pure px-3 py-2'>
        {/* Cùng khung với header bàn viết / bàn vẽ: "‹ Ch.N" về Khung chương, rồi bộ chọn chương. */}
        <nav
          aria-label={t('navigation.focus.breadcrumbAria')}
          className='flex min-w-0 items-center gap-1 text-xs text-studio-ink-muted'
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
            className='focus-ring cursor-pointer truncate rounded font-semibold text-studio-ink transition-colors hover:text-studio-accent-hover'
          >
            {activeChapter
              ? t('navigation.focus.backToChapter', { number: activeChapter.chapterNumber })
              : t('production.lettererDesk.exit')}
          </button>
          <ChevronRight className='h-3.5 w-3.5 shrink-0 text-studio-ink-faint' aria-hidden='true' />
          <select
            aria-label={t('production.lettererDesk.selectChapter', 'Chọn chương')}
            data-testid='letterer-chapter-select'
            value={chapterId ?? ''}
            onChange={(e) => onSelectChapter(e.target.value)}
            disabled={isLoading || chapters.length === 0}
            className='w-auto max-w-[16rem] cursor-pointer truncate rounded border border-studio-line-soft bg-studio-paper-warm px-2 py-1 text-xs font-medium text-studio-ink transition-colors hover:border-studio-accent-border hover:text-studio-accent-hover focus:outline-none focus:ring-1 focus:ring-studio-accent-hover disabled:cursor-not-allowed disabled:opacity-60'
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
              className={isOverdue ? 'font-semibold text-rose-700' : 'text-studio-ink-muted'}
            >
              {t('production.dueDate', { date: dueLabel })}
            </span>
          )}
        </nav>
        {modes.length > 1 && (
          <SegTabs
            items={modes}
            value={mode}
            onChange={onSelectMode}
            aria-label={t('production.lettererDesk.modeAria', 'Chế độ bàn chữ')}
          />
        )}
        <div className='ml-auto flex flex-wrap items-center gap-2'>
          <LanguageSwitcher className='shrink-0' />
          {selected && !hidePageHeading && (
            <span className='text-xs font-semibold text-studio-ink-muted'>
              {t(
                'production.lettererDesk.pageHeading',
                { page: selected.pageNumber },
                `Trang ${selected.pageNumber}`,
              )}
            </span>
          )}
          {headerActions}
          <Button
            size='sm'
            variant='secondary'
            leadingIcon={<History className='h-4 w-4' aria-hidden='true' />}
            onClick={onOpenHistory}
            disabled={!chapterId}
          >
            {t('production.historyButton', 'Lịch sử')}
          </Button>
        </div>
      </header>

      <div className='grid min-h-0 flex-1 grid-cols-1 overflow-auto min-[761px]:grid-cols-[150px_minmax(0,1fr)] min-[1101px]:grid-cols-[150px_minmax(0,1fr)_380px] min-[1101px]:overflow-hidden'>
        <nav
          aria-label={t('production.lettererDesk.pagesAria', 'Danh sách trang')}
          className='max-h-[40vh] overflow-y-auto border-b border-studio-line-soft/80 bg-studio-paper-pure p-2 min-[761px]:max-h-none min-[761px]:border-b-0 min-[761px]:border-r'
        >
          <p className='px-1.5 pb-1.5 text-xs font-semibold text-studio-ink-subtle'>
            {t(
              'production.lettererDesk.pagesTitle',
              { count: pages.length },
              `Trang · ${pages.length}`,
            )}
          </p>
          {isLoading ? (
            <div className='space-y-1.5'>
              <Skeleton className='h-10 w-full rounded-md' />
              <Skeleton className='h-10 w-full rounded-md' />
              <Skeleton className='h-10 w-full rounded-md' />
            </div>
          ) : (
            <ul className='space-y-1'>
              {pages.map((p) => {
                const isCurrent = p.id === selectedPageId;
                // Cột trang hẹp: chỉ giữ chip cho trạng thái cần người làm chú ý.
                const showStatus = p.status?.tone === 'bad' || p.status?.tone === 'warn';
                return (
                  <li key={p.id}>
                    <button
                      type='button'
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => onSelectPage(p.id)}
                      className={cn(
                        'flex w-full items-center gap-1.5 border-l-2 px-2 py-1.5 text-left text-xs',
                        isCurrent
                          ? 'border-orange-500 bg-orange-50'
                          : 'border-transparent hover:bg-studio-paper-warm',
                      )}
                    >
                      <span className='min-w-0 flex-1 truncate font-semibold text-studio-ink'>
                        {t(
                          'production.lettererDesk.pageHeading',
                          { page: p.pageNumber },
                          `Trang ${p.pageNumber}`,
                        )}
                        {p.detail && (
                          <span className='font-normal text-studio-ink-subtle'>
                            {' · '}
                            {p.detail}
                          </span>
                        )}
                      </span>
                      {!showStatus && p.badge && (
                        <span className='shrink-0 text-xs font-semibold text-orange-700'>
                          {p.badge}
                        </span>
                      )}
                      {showStatus && p.status && (
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-1.5 text-xs',
                            toneTokens[p.status.tone].chip,
                          )}
                        >
                          {p.status.label}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </nav>

        <section className='flex min-h-0 min-w-0 flex-col min-[1101px]:overflow-y-auto'>
          {toolbar && (
            <div className='sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-studio-line-soft/80 bg-studio-paper-pure/95 px-3 py-1.5'>
              {toolbar}
            </div>
          )}
          <div
            className='flex flex-1 items-start justify-center overflow-auto bg-studio-track/70 p-4'
            onClick={(e) => {
              if (e.target === e.currentTarget) onCanvasBackgroundClick?.();
            }}
          >
            {isLoading ? <Skeleton className='aspect-[2/3] w-[480px] max-w-full' /> : canvas}
          </div>
          <footer className='flex shrink-0 items-center justify-center gap-3 border-t border-studio-line-soft/80 bg-studio-paper-pure px-3 py-1.5'>
            <Button
              size='sm'
              variant='ghost'
              leadingIcon={<ChevronLeft className='h-4 w-4' aria-hidden='true' />}
              disabled={!prev}
              onClick={() => prev && onSelectPage(prev.id)}
            >
              {t('production.lettererDesk.prevPage', 'Trang trước')}
            </Button>
            <span className='text-xs font-semibold text-studio-ink-muted'>
              {selected ? `${selectedIndex + 1}/${pages.length}` : `0/${pages.length}`}
            </span>
            <Button
              size='sm'
              variant='ghost'
              trailingIcon={<ChevronRight className='h-4 w-4' aria-hidden='true' />}
              disabled={!next}
              onClick={() => next && onSelectPage(next.id)}
            >
              {t('production.lettererDesk.nextPage', 'Trang sau')}
            </Button>
          </footer>
        </section>

        {aside && (
          <aside className='min-h-0 border-t border-studio-line-soft/80 bg-studio-paper-pure min-[761px]:col-span-2 min-[1101px]:col-span-1 min-[1101px]:overflow-y-auto min-[1101px]:border-l min-[1101px]:border-t-0'>
            {aside}
          </aside>
        )}
      </div>
    </div>
  );
};
