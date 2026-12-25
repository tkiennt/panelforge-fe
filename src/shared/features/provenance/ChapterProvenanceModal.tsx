import React, { useId, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Button, Modal, Tabs } from '@/shared/ui';
import { ChapterProvenanceContent } from './ChapterProvenanceContent';
import { provenanceTabsFor, type ProvenanceTab } from './provenanceRules';

interface ChapterProvenanceModalProps {
  seriesId: string;
  chapterId: string;
  /** Không có (vd mở từ màn task) thì tiêu đề chỉ ghi "Chương hiện tại". */
  chapterNumber?: number;
  chapterTitle?: string | null;
  /** Vai trò của người xem trong Workspace: quyết định có hiện tab Provenance Report (Producer/Editor). */
  viewerRole?: string | null;
  onClose: () => void;
}

/** CF4: hộp thoại lịch sử và nguồn gốc của một chương. Writer xem cùng nội dung trong ngăn Lịch sử phiên bản. */
export const ChapterProvenanceModal: React.FC<ChapterProvenanceModalProps> = ({
  seriesId,
  chapterId,
  chapterNumber,
  chapterTitle,
  viewerRole,
  onClose,
}) => {
  const { t } = useTranslation('features');
  const idPrefix = useId();
  const [tab, setTab] = useState<ProvenanceTab>('snapshots');

  return (
    <Modal
      isOpen
      onClose={onClose}
      closeLabel={t('provenance.closeLabel')}
      size='xl'
      className='max-w-[min(1200px,calc(100vw-32px))] [&>div]:flex [&>div]:flex-col [&>div]:overflow-hidden [&>div]:p-0'
      title={t('provenance.modalTitle')}
      description={
        chapterNumber === undefined
          ? t('provenance.currentChapter')
          : t('provenance.chapterHeader', {
              number: chapterNumber,
              title: chapterTitle || t('provenance.untitledChapter'),
            })
      }
      footer={<Button onClick={onClose}>{t('provenance.closeLabel')}</Button>}
    >
      <Tabs
        idPrefix={idPrefix}
        aria-label={t('provenance.modalTitle')}
        className='shrink-0 px-6'
        items={provenanceTabsFor(viewerRole).map((id) => ({
          id,
          label: t(`provenance.tabs.${id}`),
        }))}
        value={tab}
        onChange={(id) => setTab(id as ProvenanceTab)}
      />
      <div
        role='tabpanel'
        id={`${idPrefix}-panel-${tab}`}
        aria-labelledby={`${idPrefix}-tab-${tab}`}
        className='custom-scrollbar min-h-0 flex-1 overflow-y-auto p-6'
      >
        <ChapterProvenanceContent
          key={chapterId}
          seriesId={seriesId}
          chapterId={chapterId}
          viewerRole={viewerRole}
          tab={tab}
        />
      </div>
    </Modal>
  );
};
