import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, Field, Input, Modal, Textarea } from '@/shared/ui';
import type { StoryArcDto } from '@/services/story.service';
import type { CreateChapterRequest } from '@/services/chapter.service';
import {
  DEFAULT_TARGET_PAGE_COUNT,
  MAX_CHAPTER_PAGES,
  parseChapterNumber,
} from './scriptListModel';
import { useTranslation } from '@/lib/i18n';

export type CreateChapterHandler = (data: CreateChapterRequest, arcIds?: string[]) => Promise<void>;

interface CreateChapterModalProps {
  isOpen: boolean;
  onClose: () => void;
  nextChapterNumber: number;
  onCreateChapter: CreateChapterHandler;
  /** Có thì hiện chọn Arc; arc đã đóng bị ẩn. Bỏ trống là chương ngoài arc. */
  arcs?: Pick<StoryArcDto, 'id' | 'title' | 'status'>[];
  /** Arc chọn sẵn khi mở từ một arc. */
  initialArcId?: string;
  onShowToast?: (title: string, desc: string) => void;
}

export const CreateChapterModal: React.FC<CreateChapterModalProps> = ({
  isOpen,
  onClose,
  nextChapterNumber,
  onCreateChapter,
  arcs: allArcs = [],
  initialArcId,
  onShowToast,
}) => {
  const arcs = allArcs.filter((arc) => arc.status !== 'Closed');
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
  const [arcIds, setArcIds] = useState<string[]>(initialArcId ? [initialArcId] : []);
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
    setArcIds(initialArcId ? [initialArcId] : []);
  }, [isOpen, nextChapterNumber, initialArcId]);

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
      await onCreateChapter(
        {
          chapterNumber: number,
          title: title.trim() || null,
          outline: outline.trim() || null,
          targetReleaseDate: targetReleaseDate || null,
          targetPageCount: target,
        },
        arcIds,
      );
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
          <Button type='button' size='sm' variant='secondary' onClick={onClose}>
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
        <Field
          label={t('numberLabel')}
          required
          hint={numberError ? undefined : t('numberHint')}
          error={numberError ?? undefined}
        >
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
        <Field label={t('titleLabel')}>
          <Input
            type='text'
            placeholder={t('titlePlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        {arcs.length > 0 && (
          <fieldset>
            <legend className='mb-1.5 text-xs font-semibold text-studio-ink'>
              {t('arcLabel')}
            </legend>
            <div className='flex flex-wrap gap-2'>
              {arcs.map((arc) => {
                const selected = arcIds.includes(arc.id);
                return (
                  <button
                    key={arc.id}
                    type='button'
                    aria-pressed={selected}
                    onClick={() =>
                      setArcIds((prev) =>
                        selected ? prev.filter((id) => id !== arc.id) : [...prev, arc.id],
                      )
                    }
                    className={cn(
                      'focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold',
                      selected
                        ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                        : 'border-studio-line bg-studio-raised text-studio-ink-muted hover:bg-studio-hover',
                    )}
                  >
                    {selected && <Check className='size-3.5' aria-hidden='true' />}
                    {arc.title}
                  </button>
                );
              })}
            </div>
            <p className='mt-1.5 text-xs text-studio-ink-subtle'>{t('arcHint')}</p>
          </fieldset>
        )}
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
        <Field label={t('outlineLabel')}>
          <Textarea
            rows={3}
            placeholder={t('outlinePlaceholder')}
            value={outline}
            onChange={(e) => setOutline(e.target.value)}
          />
        </Field>
        <Field label={t('targetDateLabel')}>
          <Input
            type='date'
            value={targetReleaseDate}
            onChange={(e) => setTargetReleaseDate(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
};
