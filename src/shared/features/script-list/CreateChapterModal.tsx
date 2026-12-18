import React, { useEffect, useState } from 'react';
import { Button, Field, Input, Modal } from '@/shared/ui';
import type { CreateChapterRequest } from '@/services/chapter.service';
import {
  DEFAULT_TARGET_PAGE_COUNT,
  MAX_CHAPTER_PAGES,
  parseChapterNumber,
} from './scriptListModel';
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

  const [chapterNumber, setChapterNumber] = useState(String(Math.floor(nextChapterNumber)));
  const [numberError, setNumberError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [outline, setOutline] = useState('');
  const [targetReleaseDate, setTargetReleaseDate] = useState('');
  const [targetPageCount, setTargetPageCount] = useState(String(DEFAULT_TARGET_PAGE_COUNT));
  const [targetPageError, setTargetPageError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setChapterNumber(String(Math.floor(nextChapterNumber)));
    setNumberError(null);
    setTitle('');
    setOutline('');
    setTargetReleaseDate('');
    setTargetPageCount(String(DEFAULT_TARGET_PAGE_COUNT));
    setTargetPageError(null);
  }, [isOpen, nextChapterNumber]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const number = parseChapterNumber(chapterNumber);
    if (number === null) {
      setNumberError(t('numberMinError'));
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
        chapterNumber: number,
        title: title.trim() || null,
        outline: outline.trim() || null,
        targetReleaseDate: targetReleaseDate || null,
        targetPageCount: target,
      });
      onClose();
      onShowToast?.(t('successTitle'), t('successDesc', { number }));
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
        <Field label={t('numberLabel')} required error={numberError ?? undefined}>
          <Input
            type='text'
            inputMode='decimal'
            required
            data-testid='create-chapter-number'
            value={chapterNumber}
            onChange={(e) => {
              setChapterNumber(e.target.value);
              setNumberError(null);
            }}
            className='font-mono'
          />
        </Field>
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
        <Field
          label={t('targetPagesLabel')}
          required
          hint={targetPageError ? undefined : t('targetPagesHint')}
          error={targetPageError ?? undefined}
        >
          <Input
            type='number'
            min={1}
            max={MAX_CHAPTER_PAGES}
            step={1}
            required
            data-testid='create-chapter-target-pages'
            value={targetPageCount}
            onChange={(e) => {
              setTargetPageCount(e.target.value);
              setTargetPageError(null);
            }}
            className='font-mono'
          />
        </Field>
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
