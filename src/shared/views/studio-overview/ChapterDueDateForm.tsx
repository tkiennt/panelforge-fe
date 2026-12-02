import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { useTranslation } from '@/lib/i18n';

export interface ChapterDueDateFormProps {
  seriesId: string;
  chapter: ChapterDto;
}

/** Đặt TargetReleaseDate cho chương chưa có hạn qua PUT /api/chapters/{id}. */
export const ChapterDueDateForm: React.FC<ChapterDueDateFormProps> = ({ seriesId, chapter }) => {
  const { t } = useTranslation('workspace');
  const queryClient = useQueryClient();
  const [date, setDate] = React.useState('');

  const mutation = useMutation({
    mutationFn: (targetReleaseDate: string) =>
      chapterService.updateChapter(chapter.id, {
        targetReleaseDate,
        expectedChapterVersion: chapter.versionVector,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['series', seriesId, 'chapters'] }),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (date) mutation.mutate(date);
  };

  return (
    <form
      onSubmit={submit}
      className='flex min-w-0 items-center gap-1.5'
      data-testid={`chapter-due-form-${chapter.id}`}
    >
      <input
        type='date'
        value={date}
        onChange={(event) => setDate(event.target.value)}
        aria-label={t('producer.schedule.setDueAria', { number: chapter.chapterNumber })}
        className='focus-ring h-7 rounded-md border border-stone-200/80 bg-white px-1.5 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
      />
      <button
        type='submit'
        disabled={!date || mutation.isPending}
        className='focus-ring inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-stone-200/80 bg-white px-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
      >
        {mutation.isPending && <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />}
        {t('producer.schedule.setDueSave')}
      </button>
      {mutation.isError && (
        <span role='alert' className='truncate text-xs text-rose-700 dark:text-rose-400'>
          {mutation.error.message}
        </span>
      )}
    </form>
  );
};
