import { useState } from 'react';
import { Snowflake } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StoryChapterDto } from '@/services/story.service';
import { ChapterRows } from './ChapterRows';
import type { StoryEdit } from './StoryDialog';

interface Props {
  chapters: StoryChapterDto[];
  writer: boolean;
  canAssign: boolean;
  onEdit: (edit: StoryEdit) => void;
}

/** Chương của một arc, mỗi chương một thẻ nhỏ; bấm thẻ để xem tóm tắt, thời gian và gán arc. */
export function ChapterChips({ chapters, ...actions }: Props) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = chapters.find((chapter) => chapter.id === openId);
  if (!chapters.length)
    return <p className='text-sm text-studio-ink-muted'>{t('features.story.noChapters')}</p>;
  return (
    <div className='space-y-2'>
      <ul className='flex flex-wrap gap-1.5'>
        {chapters.map((chapter) => {
          const frozen = chapter.scriptStatus === 'Frozen';
          return (
            <li key={chapter.id}>
              <button
                type='button'
                aria-expanded={openId === chapter.id}
                title={chapter.title ?? undefined}
                onClick={() => setOpenId(openId === chapter.id ? null : chapter.id)}
                className={cn(
                  'focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs text-studio-ink hover:border-studio-line-control',
                  openId === chapter.id
                    ? 'border-studio-accent bg-studio-accent-soft'
                    : 'border-studio-line bg-studio-zone',
                )}
              >
                {frozen && <Snowflake className='size-3' aria-hidden='true' />}
                {t('features.story.chapter', { number: chapter.chapterNumber })}
                {frozen && <span className='sr-only'>{t('common.status.scriptFrozen')}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <div className='rounded-lg border border-studio-line bg-studio-paper-warm px-3'>
          <ChapterRows chapters={[open]} {...actions} />
        </div>
      )}
    </div>
  );
}
