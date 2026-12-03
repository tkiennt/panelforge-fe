import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';
import { Alert } from '@/shared/ui';

export interface ChapterDueDateFormProps {
  seriesId: string;
  chapter: ChapterDto;
}

const isConflict = (error: Error) =>
  (error as Error & { status?: number }).status === 409 ||
  (error as Error & { code?: string }).code === 'CONFLICT';

/**
 * Đặt TargetReleaseDate qua PUT /api/chapters/{id}. BE ghi đè Title bằng giá trị gửi lên
 * (Chapter.UpdateDetails), nên phải gửi lại tên hiện tại để không xoá tên chương.
 */
export const ChapterDueDateForm: React.FC<ChapterDueDateFormProps> = ({ seriesId, chapter }) => {
  const { t } = useTranslation('workspace');
  const queryClient = useQueryClient();
  const [date, setDate] = React.useState('');

  const mutation = useMutation({
    mutationFn: (targetReleaseDate: string) =>
      chapterService.updateChapter(chapter.id, {
        title: chapter.title ?? null,
        targetReleaseDate,
        expectedChapterVersion: chapter.versionVector,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'chapters'] }),
    onError: (error) => {
      if (isConflict(error))
        void queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'chapters'] });
    },
  });

  const errorText = mutation.error
    ? isConflict(mutation.error)
      ? t('producer.schedule.setDueConflict')
      : mutation.error.message || t('producer.schedule.setDueFailed')
    : null;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (date) mutation.mutate(date);
  };

  return (
    <form
      onSubmit={submit}
      className='flex min-w-0 flex-wrap items-center gap-1.5'
      data-testid={`chapter-due-form-${chapter.id}`}
    >
      <input
        type='date'
        value={date}
        onChange={(event) => setDate(event.target.value)}
        aria-label={t('producer.schedule.setDueAria', { number: chapter.chapterNumber })}
        className='focus-ring h-7 rounded-md border border-studio-line-soft/80 bg-studio-paper-pure px-1.5 text-xs text-studio-ink-muted dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
      />
      <button
        type='submit'
        disabled={!date || mutation.isPending}
        className='focus-ring inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-studio-line-soft/80 bg-studio-paper-pure px-2 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper-warm disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
      >
        {mutation.isPending && <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />}
        {t('producer.schedule.setDueSave')}
      </button>
      {errorText && (
        <Alert tone='danger' className='text-xs'>
          {errorText}
        </Alert>
      )}
    </form>
  );
};
