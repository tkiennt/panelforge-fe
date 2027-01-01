import { useState } from 'react';
import { Snowflake } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StoryChapterDto } from '@/services/story.service';
import { ChapterRows } from './ChapterRows';
import type { StoryEdit } from './StoryDialog';
import { Pressable } from '@/shared/ui';

interface Props {
  chapters: StoryChapterDto[];
  writer: boolean;
  canAssign: boolean;
  onEdit: (edit: StoryEdit) => void;
}

const chapterDotStyle: Record<StoryChapterDto['scriptStatus'], string> = {
  Draft: 'bg-studio-line-control',
  InReview: 'bg-studio-amber',
  Frozen: 'bg-studio-mint',
};

/** Chương của một arc, mỗi chương một thẻ nhỏ; bấm thẻ để xem tóm tắt, thời gian và gán arc. */
export function ChapterChips({ chapters, ...actions }: Props) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = chapters.find((chapter) => chapter.id === openId);
  if (!chapters.length)
    return <p className='text-sm text-studio-ink-subtle'>{t('features.story.noChapters')}</p>;
  return (
    <div className='space-y-2'>
      <ul className='flex flex-wrap gap-1.5'>
        {chapters.map((chapter) => {
          const frozen = chapter.scriptStatus === 'Frozen';
          return (
            <li key={chapter.id}>
              <Pressable
                aria-expanded={openId === chapter.id}
                title={chapter.title ?? undefined}
                onClick={() => setOpenId(openId === chapter.id ? null : chapter.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-xs text-studio-ink transition-colors hover:border-studio-line-strong',
                  openId === chapter.id
                    ? 'border-studio-accent bg-studio-zone'
                    : 'border-studio-line bg-studio-canvas',
                )}
              >
                <span
                  className={cn(
                    'h-1.5 w-1.5 shrink-0 rounded-full',
                    chapterDotStyle[chapter.scriptStatus],
                  )}
                  aria-hidden='true'
                />
                {frozen && <Snowflake className='size-3 text-studio-mint' aria-hidden='true' />}
                {t('features.story.chapter', { number: chapter.chapterNumber })}
                {frozen && <span className='sr-only'>{t('common.status.scriptFrozen')}</span>}
              </Pressable>
            </li>
          );
        })}
      </ul>
      {open && (
        <div className='rounded border border-studio-line bg-studio-zone px-3'>
          <ChapterRows chapters={[open]} {...actions} />
        </div>
      )}
    </div>
  );
}
