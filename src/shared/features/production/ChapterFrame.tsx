import React, { useState } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { Button } from '@/shared/ui/Button';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';

export interface ChapterFrameHistoryProps {
  isOpen: boolean;
  onClose: () => void;
}

export interface ChapterFrameProps {
  seriesId: string;
  chapter: Pick<
    ChapterDto,
    'id' | 'chapterNumber' | 'title' | 'status' | 'pagesCount' | 'targetReleaseDate'
  >;
  /** Thanh chọn chương (ChapterCardList, ChapterRail…) đặt trên khung. */
  selector?: React.ReactNode;
  tabs: SegTabItem[];
  activeTab: string;
  onTabChange: (id: string) => void;
  /** `header` (mặc định): tab nằm cạnh nút Lịch sử. `below`: hàng riêng, cho vai có nhiều tab. */
  tabsPlacement?: 'header' | 'below';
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
  tabs,
  activeTab,
  onTabChange,
  tabsPlacement = 'header',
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
      sliding
      className={tabsPlacement === 'below' ? 'flex-wrap overflow-x-visible' : undefined}
      items={tabs}
      value={activeTab}
      onChange={onTabChange}
      aria-label={t('production.segTabsAria')}
    />
  );

  const defaultMeta = (
    <>
      {t('production.totalPages', { count: chapter.pagesCount ?? 0 })}
      {chapter.targetReleaseDate &&
        ` · ${t('production.dueDate', { date: formatWorkDeadline(chapter.targetReleaseDate, lang) })}`}
    </>
  );

  return (
    <>
      {selector}
      <section
        className={cn(
          'space-y-4 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs sm:p-5',
          className,
        )}
        data-testid={testId}
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
            {headerLeading}
            <h2 className='text-base font-bold text-studio-ink' data-testid='chapter-frame-title'>
              {defaultTitle}
              {chapter.title && chapter.title.trim() !== defaultTitle && <> · {chapter.title}</>}
            </h2>
            <PhasePill chapterStatus={chapter.status} />
            <span className='text-xs text-studio-ink-subtle'>{meta ?? defaultMeta}</span>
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
          <div className='border-b border-studio-line-soft pb-3'>{segTabs}</div>
        )}
        {stepper}
        <SegTabPanel value={activeTab} order={tabs.map((tab) => tab.id)} className='space-y-3 pt-1'>
          {children}
        </SegTabPanel>
      </section>
      {renderHistory === false ? null : renderHistory ? (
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
      )}
    </>
  );
};
