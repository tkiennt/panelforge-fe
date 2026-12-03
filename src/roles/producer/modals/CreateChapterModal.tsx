import React, { useState, useEffect } from 'react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui/Modal';
import {
  chapterService,
  type ChapterDto,
  type CreateChapterRequest,
} from '@/services/chapter.service';

export interface CreateChapterModalProps {
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  suggestedChapterNumber?: number;
  onCreated: (created: ChapterDto) => void;
  onShowToast?: (title: string, desc: string) => void;
}

export const CreateChapterModal: React.FC<CreateChapterModalProps> = ({
  isOpen,
  onClose,
  seriesId,
  suggestedChapterNumber = 1,
  onCreated,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const [chapterNumber, setChapterNumber] = useState<number>(suggestedChapterNumber);
  const [title, setTitle] = useState('');
  const [targetReleaseDate, setTargetReleaseDate] = useState('');
  const [outline, setOutline] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setChapterNumber(suggestedChapterNumber);
      setTitle('');
      setTargetReleaseDate('');
      setOutline('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen, suggestedChapterNumber]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seriesId || isSubmitting) return;

    if (!chapterNumber || chapterNumber < 1) {
      setError(t('production.createChapterModal.invalidNumber', 'Số chương không hợp lệ.'));
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const payload: CreateChapterRequest = {
        chapterNumber,
        title: title.trim() || undefined,
        targetReleaseDate: targetReleaseDate || undefined,
        outline: outline.trim() || undefined,
      };

      const created = await chapterService.createChapter(seriesId, payload);
      onShowToast?.(
        t('production.createChapterModal.successTitle', 'Đã tạo chương mới'),
        t(
          'production.createChapterModal.successDesc',
          { number: created.chapterNumber },
          'Chương {number} đã sẵn sàng.',
        ),
      );
      onClose();
      onCreated(created);
    } catch (err: any) {
      const msg =
        err?.message || t('production.createChapterModal.failed', 'Không thể tạo chương.');
      setError(msg);
      onShowToast?.(t('production.createChapterModal.failedTitle', 'Lỗi tạo chương'), msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('production.createChapterModal.title', 'Tạo chương mới')}
      closeLabel={t('production.createChapterModal.close', 'Đóng')}
      size='md'
    >
      <form onSubmit={handleSubmit} className='space-y-3 text-xs'>
        {error && (
          <div className='p-2 rounded bg-rose-50 text-rose-700 border border-rose-200 text-xs'>
            {error}
          </div>
        )}

        <div>
          <label className='block font-semibold text-studio-ink-muted dark:text-stone-300 mb-1'>
            {t('production.createChapterModal.chapterNumberLabel', 'Số chương')} *
          </label>
          <input
            type='number'
            min={1}
            value={chapterNumber}
            onChange={(e) => setChapterNumber(parseInt(e.target.value, 10) || 1)}
            required
            className='w-full px-3 py-2 rounded-lg border border-studio-line-soft dark:border-stone-700 dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500'
          />
        </div>

        <div>
          <label className='block font-semibold text-studio-ink-muted dark:text-stone-300 mb-1'>
            {t('production.createChapterModal.chapterTitleLabel', 'Tên chương')}
          </label>
          <input
            type='text'
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t(
              'production.createChapterModal.chapterTitlePlaceholder',
              'Ví dụ: Cuộc gặp gỡ định mệnh',
            )}
            className='w-full px-3 py-2 rounded-lg border border-studio-line-soft dark:border-stone-700 dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500'
          />
        </div>

        <div>
          <label className='block font-semibold text-studio-ink-muted dark:text-stone-300 mb-1'>
            {t('production.createChapterModal.targetReleaseDateLabel', 'Hạn phát hành dự kiến')}
          </label>
          <input
            type='date'
            value={targetReleaseDate}
            onChange={(e) => setTargetReleaseDate(e.target.value)}
            className='w-full px-3 py-2 rounded-lg border border-studio-line-soft dark:border-stone-700 dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500'
          />
        </div>

        <div>
          <label className='block font-semibold text-studio-ink-muted dark:text-stone-300 mb-1'>
            {t('production.createChapterModal.outlineLabel', 'Đề cương tóm tắt')}
          </label>
          <textarea
            rows={3}
            value={outline}
            onChange={(e) => setOutline(e.target.value)}
            placeholder={t(
              'production.createChapterModal.outlinePlaceholder',
              'Tóm tắt ngắn gọn nội dung chương, tuyến sự kiện...',
            )}
            className='w-full px-3 py-2 rounded-lg border border-studio-line-soft dark:border-stone-700 dark:bg-stone-800 text-studio-ink dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-orange-500'
          />
        </div>

        <div className='flex justify-end gap-2 pt-3 border-t border-studio-line-soft dark:border-stone-800'>
          <button
            type='button'
            onClick={onClose}
            disabled={isSubmitting}
            className='px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-800 transition-colors cursor-pointer'
          >
            {t('production.createChapterModal.cancel', 'Hủy')}
          </button>
          <button
            type='submit'
            disabled={isSubmitting}
            className='px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-medium transition-colors cursor-pointer disabled:opacity-50'
          >
            {isSubmitting
              ? t('production.createChapterModal.creating', 'Đang tạo...')
              : t('production.createChapterModal.create', 'Tạo chương')}
          </button>
        </div>
      </form>
    </Modal>
  );
};
