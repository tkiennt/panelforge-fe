import React, { useId, useState } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { Button } from '@/shared/ui/Button';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import type { ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { useTabListKeyboard } from '@/shared/ui/useTabListKeyboard';
import { Pressable } from '@/shared/ui/Pressable';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';

export interface ChapterFrameHistoryProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Cột chương bên trái (ChapterRail của Producer/Editor), co giãn khi mở/đóng. */
export interface ChapterFrameRail {
  id: string;
  open: boolean;
  content: React.ReactNode;
}

export interface ChapterFrameProps {
  seriesId: string;
  chapter: Pick<
    ChapterDto,
    'id' | 'chapterNumber' | 'title' | 'status' | 'pagesCount' | 'targetReleaseDate'
  >;
  /** Thanh chọn chương (ChapterCardList, ChapterRail…) đặt trên khung. */
  selector?: React.ReactNode;
  /** Đặt danh sách chương thành cột bên trái thay vì phía trên (CTR-11). */
  rail?: ChapterFrameRail;
  /** Giai đoạn đã tính sẵn của màn (vd Producer); bỏ trống thì suy từ `chapter.status`. */
  phase?: ProductionPhaseKey;
  tabs: SegTabItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  /** `header` (mặc định): tab nằm cạnh nút Lịch sử. `below`: hàng riêng, cho vai có nhiều tab. */
  tabsPlacement?: 'header' | 'below';
  /** Làm nổi bật chương hiện tại khi khung là nội dung chính của trang; `head` là đầu trang gọn của Producer. */
  appearance?: 'default' | 'chapter' | 'head';
  /** Nội dung đầu khung bên trái tiêu đề (vd nút ẩn/hiện danh sách chương của Producer). */
  headerLeading?: React.ReactNode;
  /** Thay dòng "N trang · Hạn …" mặc định. */
  meta?: React.ReactNode;
  /** Nút thêm cạnh nút Lịch sử. */
  actions?: React.ReactNode;
  /** Đặt giữa đầu khung và nội dung tab, thường là `ChapterStageStepper`. */
  stepper?: React.ReactNode;
  /**
   * Thay drawer Lịch sử mặc định (`ChapterHistoryDrawer` dùng chung), vd bản có Provenance của
   * Producer. `false` bỏ nút và drawer.
   */
  renderHistory?: ((props: ChapterFrameHistoryProps) => React.ReactNode) | false;
  /** Điều khiển drawer Lịch sử từ ngoài (vd mở theo trang). Bỏ trống thì khung tự giữ trạng thái. */
  historyOpen?: boolean;
  onHistoryOpenChange?: (open: boolean) => void;
  className?: string;
  'data-testid'?: string;
  /** Nội dung tab đang chọn. */
  children: React.ReactNode;
}

/**
 * CTR-05/CTR-11 (plan 17 §3.5, K3): vỏ khung chương dùng chung cho mọi vai.
 * Gồm thanh chọn chương, đầu chương (tên, pha, số trang, hạn, Lịch sử), tab, stepper và drawer
 * Lịch sử. Nội dung từng tab vẫn do màn của vai quyết định.
 */
export const ChapterFrame: React.FC<ChapterFrameProps> = ({
  seriesId,
  chapter,
  selector,
  rail,
  phase,
  tabs,
  activeTab,
  onTabChange,
  tabsPlacement = 'header',
  appearance = 'default',
  headerLeading,
  meta,
  actions,
  stepper,
  renderHistory,
  historyOpen: historyOpenProp,
  onHistoryOpenChange,
  className,
  'data-testid': testId = 'chapter-frame',
  children,
}) => {
  const { t, lang } = useTranslation();
  const tabsId = useId();
  const isChapterPage = appearance === 'chapter';
  const isHead = appearance === 'head';
  const { setButtonRef: setHeadTabRef, handleKeyDown: handleHeadTabKeyDown } = useTabListKeyboard(
    tabs,
    onTabChange,
  );
  const Heading = isChapterPage ? 'h1' : 'h2';
  const [historyOpenState, setHistoryOpenState] = useState(false);
  const historyOpen = historyOpenProp ?? historyOpenState;
  const setHistoryOpen = (open: boolean) => {
    if (historyOpenProp === undefined) setHistoryOpenState(open);
    onHistoryOpenChange?.(open);
  };
  const closeHistory = () => setHistoryOpen(false);
  const defaultTitle = t('production.chapterCards.defaultChapterTitle', {
    number: chapter.chapterNumber,
  });

  const segTabs = (
    <SegTabs
      sliding={!isChapterPage}
      appearance={isChapterPage ? 'underline' : 'pill'}
      idPrefix={tabsId}
      className={tabsPlacement === 'below' ? 'flex-wrap overflow-x-visible' : undefined}
      items={tabs}
      value={activeTab}
      onChange={onTabChange}
      aria-label={t('production.segTabsAria')}
    />
  );

  const showPageCount = !isChapterPage || Boolean(chapter.pagesCount);
  const defaultMeta = (
    <>
      {showPageCount && t('production.totalPages', { count: chapter.pagesCount ?? 0 })}
      {chapter.targetReleaseDate && (
        <>
          {showPageCount && ' · '}
          {t('production.dueDate', { date: formatWorkDeadline(chapter.targetReleaseDate, lang) })}
        </>
      )}
    </>
  );

  const frame = (
    <section
      className={cn('border-t border-studio-line pt-4 min-w-0 space-y-4', className)}
      data-testid={testId}
    >
      <div
        className={cn('space-y-3', !isChapterPage && 'border-b border-studio-line-soft/80 pb-3')}
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
            {headerLeading}
            <Heading
              className={cn(
                'min-w-0 break-words font-bold text-studio-ink',
                isChapterPage ? 'basis-full text-lg' : 'text-base',
              )}
              data-testid='chapter-frame-title'
            >
              {defaultTitle}
              {chapter.title && chapter.title.trim() !== defaultTitle && <> · {chapter.title}</>}
            </Heading>
            {phase ? <PhasePill phase={phase} /> : <PhasePill chapterStatus={chapter.status} />}
            {(meta != null || showPageCount || chapter.targetReleaseDate) && (
              <span className='text-xs text-studio-ink-subtle'>{meta ?? defaultMeta}</span>
            )}
          </div>
          <div className='flex flex-wrap items-center gap-3'>
            {actions}
            {renderHistory !== false && (
              <Button
                variant='secondary'
                size='sm'
                onClick={() => setHistoryOpen(true)}
                data-testid='chapter-frame-history'
              >
                {t('production.historyButton')}
              </Button>
            )}
            {tabsPlacement === 'header' && segTabs}
          </div>
        </div>
        {tabsPlacement === 'below' && (
          <div className={isChapterPage ? undefined : 'border-b border-studio-line-soft pb-3'}>
            {segTabs}
          </div>
        )}
        {stepper}
      </div>
      <SegTabPanel
        value={activeTab}
        order={tabs.map((tab) => tab.id)}
        role='tabpanel'
        id={`${tabsId}-panel-${activeTab}`}
        aria-labelledby={`${tabsId}-segtab-${activeTab}`}
        tabIndex={0}
        className='space-y-3 pt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
      >
        {children}
      </SegTabPanel>
    </section>
  );

  const historyDrawer =
    renderHistory === false ? null : renderHistory ? (
      renderHistory({ isOpen: historyOpen, onClose: closeHistory })
    ) : (
      <ChapterHistoryDrawer
        isOpen={historyOpen}
        onClose={closeHistory}
        seriesId={seriesId}
        chapterId={chapter.id}
        chapterNumber={chapter.chapterNumber}
        chapterTitle={chapter.title}
      />
    );

  if (isHead) {
    return (
      <>
        <section className={cn('min-w-0 space-y-4', className)} data-testid={testId}>
          <div className='space-y-3.5'>
            <div className='flex min-w-0 flex-wrap items-center gap-2 xl:flex-nowrap'>
              <div className='flex min-w-0 max-xl:flex-1'>{selector}</div>
              {meta != null && (
                <span
                  data-testid='chapter-head-meta'
                  className='ml-2 hidden shrink-0 text-control text-studio-ink-muted md:inline'
                >
                  {meta}
                </span>
              )}
              {stepper && (
                <div className='order-last w-full min-w-0 xl:order-none xl:ml-auto xl:w-auto xl:shrink-0'>
                  {stepper}
                </div>
              )}
              {actions && (
                <div
                  className={cn('ml-auto flex shrink-0 items-center gap-2', stepper && 'xl:ml-0')}
                >
                  {actions}
                </div>
              )}
            </div>
            <div
              role='tablist'
              aria-label={t('production.segTabsAria')}
              className='grid grid-cols-3 border border-studio-ink bg-studio-paper-pure md:flex md:flex-wrap md:gap-x-6 md:gap-y-0 md:border-0 md:border-b md:border-studio-line md:bg-transparent'
            >
              {tabs.map((tab, index) => {
                const selected = tab.id === activeTab;
                return (
                  <Pressable
                    key={tab.id}
                    ref={setHeadTabRef(index)}
                    role='tab'
                    id={`${tabsId}-segtab-${tab.id}`}
                    data-testid={tab.testId}
                    aria-selected={selected}
                    aria-controls={`${tabsId}-panel-${tab.id}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onTabChange(tab.id)}
                    onKeyDown={handleHeadTabKeyDown(index)}
                    className={cn(
                      'min-w-0 cursor-pointer px-1 py-2 text-center text-control leading-tight transition-colors motion-reduce:transition-none [overflow-wrap:anywhere] max-[360px]:text-xs focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--studio-focus-ring)] md:mb-[-1px] md:border-b-2 md:bg-transparent md:px-0.5 md:py-2.5 md:text-left md:text-sm md:whitespace-nowrap md:hover:bg-transparent',
                      selected
                        ? 'bg-studio-ink font-bold text-studio-paper-pure md:border-studio-ink md:bg-transparent md:text-studio-ink'
                        : 'bg-studio-paper-pure font-medium text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink md:border-transparent md:bg-transparent',
                    )}
                  >
                    {tab.label}
                  </Pressable>
                );
              })}
            </div>
          </div>
          <SegTabPanel
            value={activeTab}
            order={tabs.map((tab) => tab.id)}
            role='tabpanel'
            id={`${tabsId}-panel-${activeTab}`}
            aria-labelledby={`${tabsId}-segtab-${activeTab}`}
            tabIndex={0}
            className='space-y-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--studio-focus-ring)]'
          >
            {children}
          </SegTabPanel>
        </section>
        {historyDrawer}
      </>
    );
  }

  return (
    <>
      {selector}
      {rail ? (
        // Cột chương co giãn (không bật tắt) để màn làm việc trượt theo; dưới lg thì ẩn hẳn khi đóng.
        <div
          data-open={rail.open}
          className={cn(
            'grid gap-4 lg:items-start lg:transition-[grid-template-columns,column-gap] lg:duration-300 lg:ease-studio motion-reduce:transition-none',
            rail.open
              ? 'lg:grid-cols-[15rem_minmax(0,1fr)]'
              : 'lg:grid-cols-[0rem_minmax(0,1fr)] lg:gap-x-0',
          )}
        >
          <aside
            id={rail.id}
            inert={!rail.open}
            aria-hidden={!rail.open || undefined}
            className={cn(
              // Cột giữ nguyên bề rộng 15rem và bị cột lưới cắt khi thu, không dàn lại chữ.
              'min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:overflow-x-hidden lg:*:w-60',
              'lg:transition-opacity lg:duration-200 motion-reduce:transition-none',
              !rail.open && 'max-lg:hidden lg:opacity-0',
            )}
          >
            {rail.content}
          </aside>
          {frame}
        </div>
      ) : (
        frame
      )}
      {historyDrawer}
    </>
  );
};
