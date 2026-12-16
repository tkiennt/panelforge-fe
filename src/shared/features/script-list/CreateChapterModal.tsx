import React, { useEffect, useState } from 'react';
import { Button, Modal } from '@/shared/ui';
import type { CreateChapterRequest } from '@/services/chapter.service';
import { DEFAULT_TARGET_PAGE_COUNT, MAX_CHAPTER_PAGES } from './scriptListModel';
import { useTranslation } from '@/lib/i18n';

export type CreateChapterHandler = (data: CreateChapterRequest) => Promise<void>;

interface CreateChapterModalProps {
  isOpen: boolean;
  onClose: () => void;
  nextChapterNumber: number;
  onCreateChapter: CreateChapterHandler;
  onShowToast?: (title: string, desc: string) => void;
}

const inputClass =
  'w-full rounded-xl border border-studio-line-soft bg-studio-paper-pure px-3 py-2 text-xs text-studio-ink outline-none focus:border-studio-accent-dark';

export const CreateChapterModal: React.FC<CreateChapterModalProps> = ({
  isOpen,
  onClose,
  nextChapterNumber,
  onCreateChapter,
  onShowToast,
}) => {
  const { t: tf } = useTranslation('features');
  const t = (key: string, params?: Record<string, string | number>) =>
    tf(`scriptList.create.${key}`, params);

  const [chapterNumber, setChapterNumber] = useState(nextChapterNumber);
  const [title, setTitle] = useState('');
  const [outline, setOutline] = useState('');
  const [targetReleaseDate, setTargetReleaseDate] = useState('');
  const [targetPageCount, setTargetPageCount] = useState(String(DEFAULT_TARGET_PAGE_COUNT));
  const [targetPageError, setTargetPageError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setChapterNumber(nextChapterNumber);
    setTitle('');
    setOutline('');
    setTargetReleaseDate('');
    setTargetPageCount(String(DEFAULT_TARGET_PAGE_COUNT));
    setTargetPageError(null);
  }, [isOpen, nextChapterNumber]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (chapterNumber < 1) {
      onShowToast?.(t('inputErrorTitle'), t('numberMinError'));
      return;
    }
    const target = Number(targetPageCount);
    if (!Number.isInteger(target) || target < 1 || target > MAX_CHAPTER_PAGES) {
      setTargetPageError(t('targetPagesError'));
      return;
    }
    setTargetPageError(null);
    setSubmitting(true);
    try {
      await onCreateChapter({
        chapterNumber,
        title: title.trim() || null,
        outline: outline.trim() || null,
        targetReleaseDate: targetReleaseDate || null,
        targetPageCount: target,
      });
      onClose();
      onShowToast?.(t('successTitle'), t('successDesc', { number: chapterNumber }));
    } catch (err: any) {
      onShowToast?.(t('errorTitle'), err?.message || t('errorFallback'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='md'
      closeLabel={t('close')}
      title={t('modalTitle')}
      footer={
        <>
          <Button type='button' size='sm' variant='ghost' onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            type='submit'
            form='script-list-create-chapter-form'
            size='sm'
            variant='primary'
            disabled={submitting}
          >
            {submitting ? t('submitting') : t('submit')}
          </Button>
        </>
      }
    >
      <form id='script-list-create-chapter-form' onSubmit={handleSubmit} className='space-y-4'>
        <label className='block text-xs font-bold text-studio-ink'>
          <span className='mb-1 block'>
            {t('numberLabel')} <span className='text-rose-500'>*</span>
          </span>
          <input
            type='number'
            min={1}
            required
            value={chapterNumber}
            onChange={(e) => setChapterNumber(parseInt(e.target.value, 10) || 1)}
            className={`${inputClass} font-mono`}
          />
        </label>
        <label className='block text-xs font-bold text-studio-ink'>
          <span className='mb-1 block'>{t('titleLabel')}</span>
          <input
            type='text'
            placeholder={t('titlePlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className='block text-xs font-bold text-studio-ink'>
          <span className='mb-1 block'>
            {t('targetPagesLabel')} <span className='text-rose-500'>*</span>
          </span>
          <input
            type='number'
            min={1}
            max={MAX_CHAPTER_PAGES}
            step={1}
            required
            data-testid='create-chapter-target-pages'
            value={targetPageCount}
            aria-invalid={targetPageError ? true : undefined}
            aria-describedby='create-chapter-target-pages-help'
            onChange={(e) => {
              setTargetPageCount(e.target.value);
              setTargetPageError(null);
            }}
            className={`${inputClass} font-mono`}
          />
          <span
            id='create-chapter-target-pages-help'
            className={`mt-1 block font-normal ${targetPageError ? 'text-rose-600' : 'text-studio-ink-muted'}`}
          >
            {targetPageError ?? t('targetPagesHint')}
          </span>
        </label>
        <label className='block text-xs font-bold text-studio-ink'>
          <span className='mb-1 block'>{t('outlineLabel')}</span>
          <textarea
            rows={3}
            placeholder={t('outlinePlaceholder')}
            value={outline}
            onChange={(e) => setOutline(e.target.value)}
            className={`${inputClass} resize-none`}
          />
        </label>
        <label className='block text-xs font-bold text-studio-ink'>
          <span className='mb-1 block'>{t('targetDateLabel')}</span>
          <input
            type='date'
            value={targetReleaseDate}
            onChange={(e) => setTargetReleaseDate(e.target.value)}
            className={`${inputClass} font-mono`}
          />
        </label>
      </form>
    </Modal>
  );
};
