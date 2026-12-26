import React from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChapterDto } from '@/services/chapter.service';
import { getStatusTone } from '@/shared/lib/statusTone';
import { Select, Pressable } from '@/shared/ui';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';

export type ReaderPageLayout = 'scroll' | 'double';

export interface ReaderTopBarProps {
  chapters: ChapterDto[];
  chapterId: string | null;
  onSelectChapter: (chapter: ChapterDto) => void;
  tocOpen: boolean;
  onToggleToc: () => void;
  /** `null` khi chưa có lưới việc nên chưa đếm được. */
  approvedPages: { done: number; total: number } | null;
  layout: ReaderPageLayout;
  onLayoutChange: (layout: ReaderPageLayout) => void;
  actions?: React.ReactNode;
}

/** Thanh trên của màn đọc thử (mock 25): chọn chương, số trang đã duyệt, kiểu đọc. */
export const ReaderTopBar: React.FC<ReaderTopBarProps> = ({
  chapters,
  chapterId,
  onSelectChapter,
  tocOpen,
  onToggleToc,
  approvedPages,
  layout,
  onLayoutChange,
  actions,
}) => {
  const { t } = useTranslation('review');
  const { t: tCommon } = useTranslation('common');
  const TocIcon = tocOpen ? PanelLeftClose : PanelLeftOpen;

  return (
    <div
      data-testid='series-reader-top-bar'
      className='flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-2.5 sm:px-8'
    >
      <Pressable
        type='button'
        onClick={onToggleToc}
        aria-expanded={tocOpen}
        aria-label={tocOpen ? t('seriesReader.toc.collapse') : t('seriesReader.toc.expand')}
        title={tocOpen ? t('seriesReader.toc.collapse') : t('seriesReader.toc.expand')}
        className='focus-ring inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center border border-studio-ink text-studio-ink hover:bg-studio-hover'
      >
        <TocIcon className='h-4 w-4' aria-hidden='true' />
      </Pressable>
      {chapters.length > 0 && (
        <>
          <Select
            aria-label={t('seriesReader.toolbar.selectChapter')}
            data-testid='series-reader-chapter-select'
            className='h-10 w-auto max-w-[24rem] rounded-none font-medium'
            value={chapterId ?? ''}
            onChange={(e) => {
              const next = chapters.find((c) => c.id === e.target.value);
              if (next) onSelectChapter(next);
            }}
          >
            {chapters.map((chap) => (
              <option key={chap.id} value={chap.id}>
                {t('seriesReader.toolbar.chapterOption', {
                  number: chap.chapterNumber,
                  title: chap.title || t('seriesReader.untitledChapter'),
                  status: tCommon(
                    getStatusTone('chapter', chap.status || 'PreProduction').labelKey,
                  ),
                })}
              </option>
            ))}
          </Select>
          {approvedPages && (
            <span
              data-testid='series-reader-approved-pages'
              className='text-xs tabular-nums text-studio-ink-muted'
            >
              {t('seriesReader.toolbar.approvedPages', approvedPages)}
            </span>
          )}
          <div className='ml-auto flex flex-wrap items-center gap-3'>
            <SegTabs
              aria-label={t('seriesReader.toolbar.layoutLabel')}
              value={layout}
              className='rounded-none border border-studio-ink bg-studio-paper-pure p-0 [&>button]:min-h-9 [&>button]:rounded-none [&>button[aria-selected=true]]:bg-studio-ink [&>button[aria-selected=true]]:text-studio-paper-pure [&>button[aria-selected=true]]:ring-0'
              onChange={(id) => onLayoutChange(id as ReaderPageLayout)}
              items={[
                { id: 'scroll', label: t('seriesReader.toolbar.layoutScroll') },
                { id: 'double', label: t('seriesReader.toolbar.layoutDouble') },
              ]}
            />
            {actions}
          </div>
        </>
      )}
    </div>
  );
};
