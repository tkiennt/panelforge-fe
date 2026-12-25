import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArchiveRestore } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button, EmptyState, Modal } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import { invalidateChapterProduction } from '@/shared/lib/chapterQueryKeys';
import { chapterService, type ChapterDto } from '@/services/chapter.service';

export interface ArchivedChaptersModalProps {
  isOpen: boolean;
  seriesId: string;
  chapters: ChapterDto[];
  onClose: () => void;
}

/** REL-11: chương đã lưu trữ của series và nút khôi phục. */
export const ArchivedChaptersModal: React.FC<ArchivedChaptersModalProps> = ({
  isOpen,
  seriesId,
  chapters,
  onClose,
}) => {
  const { t } = useTranslation('production');
  const toast = useToast();
  const queryClient = useQueryClient();

  const restore = useMutation({
    mutationFn: (chapter: ChapterDto) => chapterService.restoreChapter(chapter.id),
    onSuccess: (_, chapter) =>
      toast.success(t('producerOverview.archive.restoredToast', { number: chapter.chapterNumber })),
    onError: (err: Error) => toast.error(err.message),
    // Lỗi 409 nghĩa là người khác vừa khôi phục: tải lại để danh sách đúng.
    onSettled: (_data, _err, chapter) =>
      Promise.all([
        invalidateChapterProduction(queryClient, chapter.id, seriesId),
        queryClient.invalidateQueries({ queryKey: ['story-outline', seriesId] }),
      ]),
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('producerOverview.archive.listTitle')}
      closeLabel={t('common.actions.close')}
      data-testid='archived-chapters-modal'
    >
      {chapters.length === 0 ? (
        <EmptyState title={t('producerOverview.archive.empty')} />
      ) : (
        <ul className='divide-y divide-studio-line-soft'>
          {chapters.map((chapter) => (
            <li key={chapter.id} className='flex items-center justify-between gap-3 py-2.5'>
              <span className='min-w-0 truncate text-sm text-studio-ink'>
                {t('chapterShort')}
                {chapter.chapterNumber} · {chapter.title || t('producerOverview.chapters.untitled')}
              </span>
              <Button
                size='sm'
                leadingIcon={<ArchiveRestore aria-hidden='true' />}
                aria-label={t('producerOverview.archive.restoreAria', {
                  number: chapter.chapterNumber,
                })}
                loading={restore.isPending && restore.variables?.id === chapter.id}
                disabled={restore.isPending}
                onClick={() => restore.mutate(chapter)}
              >
                {t('producerOverview.archive.restoreBtn')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
};
