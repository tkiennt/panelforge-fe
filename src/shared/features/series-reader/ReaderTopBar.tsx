import React from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ChapterDto } from '@/services/chapter.service';
import { getStatusTone } from '@/shared/lib/statusTone';
import { Badge, Select, Pressable } from '@/shared/ui';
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
  const isAllApproved =
    approvedPages != null && approvedPages.total > 0 && approvedPages.done === approvedPages.total;

  return (
    <div
      data-testid='series-reader-top-bar'
      className='flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-studio-line bg-studio-paper-pure px-8 py-3'
    >
      <Pressable
        type='button'
        onClick={onToggleToc}
        aria-expanded={tocOpen}
        aria-label={tocOpen ? t('seriesReader.toc.collapse') : t('seriesReader.toc.expand')}
        title={tocOpen ? t('seriesReader.toc.collapse') : t('seriesReader.toc.expand')}
        className='focus-ring inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-studio-line text-studio-ink-muted hover:bg-studio-hover hover:text-studio-ink'
      >
        <TocIcon className='h-4 w-4' aria-hidden='true' />
      </Pressable>
      <Select
        aria-label={t('seriesReader.toolbar.selectChapter')}
        data-testid='series-reader-chapter-select'
        className='w-auto max-w-[24rem] font-medium'
        value={chapterId ?? ''}
        disabled={chapters.length === 0}
        onChange={(e) => {
          const next = chapters.find((c) => c.id === e.target.value);
          if (next) onSelectChapter(next);
        }}
      >
        {chapters.length === 0 && <option value=''>{t('seriesReader.emptyChaptersTitle')}</option>}
        {chapters.map((chap) => (
          <option key={chap.id} value={chap.id}>
            {t('seriesReader.toolbar.chapterOption', {
              number: chap.chapterNumber,
              title: chap.title || t('seriesReader.untitledChapter'),
              status: tCommon(getStatusTone('chapter', chap.status || 'PreProduction').labelKey),
            })}
          </option>
        ))}
      </Select>
      {approvedPages && (
        <Badge
          tone={isAllApproved ? 'success' : 'neutral'}
          data-testid='series-reader-approved-pages'
        >
          {t('seriesReader.toolbar.approvedPages', approvedPages)}
        </Badge>
      )}
      <div className='ml-auto flex flex-wrap items-center gap-3'>
        <SegTabs
          aria-label={t('seriesReader.toolbar.layoutLabel')}
          value={layout}
          onChange={(id) => onLayoutChange(id as ReaderPageLayout)}
          items={[
            { id: 'scroll', label: t('seriesReader.toolbar.layoutScroll') },
            { id: 'double', label: t('seriesReader.toolbar.layoutDouble') },
          ]}
        />
        {actions}
      </div>
    </div>
  );
};
