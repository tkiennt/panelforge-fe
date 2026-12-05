import React, { useState } from 'react';
import type { ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { Button } from '@/shared/ui/Button';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import type { ProductionPhaseKey } from '@/shared/ui/dashboard/statusTokens';
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { ChapterHistoryDrawer } from './ChapterHistoryDrawer';
import '@/styles/modules/lucian/lucian-040-chapter-rail.css';

export interface ChapterFrameHistoryProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Cột chương bên trái (ChapterRail của Producer/Editor), trượt mở/đóng theo Lucian #040. */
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

  const frame = (
    <section
      className={cn(
        'min-w-0 space-y-4 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs sm:p-5',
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
          {phase ? <PhasePill phase={phase} /> : <PhasePill chapterStatus={chapter.status} />}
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
  );

  return (
    <>
      {selector}
      {rail ? (
        // Lucian #040: cột chương co giãn (lucian-040-chapter-rail.css) thay vì bật tắt.
        <div className='u040c-layout grid gap-4 lg:items-start' data-open={rail.open}>
          <aside
            id={rail.id}
            inert={!rail.open}
            aria-hidden={!rail.open || undefined}
            className='u040c-aside min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto'
          >
            {rail.content}
          </aside>
          {frame}
        </div>
      ) : (
        frame
      )}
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
