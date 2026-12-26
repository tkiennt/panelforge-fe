import { useTranslation } from '@/lib/i18n';
import {
  beatLetter,
  type PlotThreadDto,
  type StoryArcDto,
  type StoryChapterDto,
} from '@/services/story.service';
import { MilestoneChip, Pressable } from '@/shared/ui';
import { sortBeats } from './threadModel';

interface Props {
  arc: StoryArcDto;
  chapters: Map<string, StoryChapterDto>;
  threads: PlotThreadDto[];
  onOpen: (thread: PlotThreadDto) => void;
}

/** Tuyến có dấu mốc trong các chương của arc, hoặc dự kiến trả ở một chương của arc. */
export function ArcThreads({ arc, chapters, threads, onOpen }: Props) {
  const { t } = useTranslation();
  const ids = new Set(arc.chapterIds.filter((id) => chapters.has(id)));
  const numbers = new Set([...ids].map((id) => chapters.get(id)!.chapterNumber));
  const rows = threads.flatMap((thread) => {
    const beats = sortBeats(thread).filter((beat) => !beat.isRetracted && ids.has(beat.chapterId));
    const due =
      thread.status === 'Open' &&
      thread.plannedPayoffChapter !== null &&
      numbers.has(thread.plannedPayoffChapter);
    return beats.length || due ? [{ thread, beats, due }] : [];
  });
  if (!rows.length) return null;
  return (
    <div className='space-y-1.5 border-t border-studio-line pt-3'>
      <h5 className='text-xs font-semibold uppercase text-studio-ink-muted'>
        {t('features.story.threads.inArc')}
      </h5>
      <ul className='space-y-1'>
        {rows.map(({ thread, beats, due }) => (
          <li key={thread.id} className='flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'>
            <Pressable
              onClick={() => onOpen(thread)}
              className='focus-ring min-w-0 font-semibold text-studio-ink hover:underline'
            >
              {thread.title}
            </Pressable>
            <span className='flex flex-wrap items-center gap-1'>
              {beats.map((beat) => (
                <MilestoneChip
                  key={beat.id}
                  item={{
                    letter: beatLetter[beat.beatKind],
                    label: `${t(`features.story.beat.${beat.beatKind}`)} · ${t('features.story.threads.beatChapter')} ${beat.chapterNumber}`,
                  }}
                />
              ))}
            </span>
            {due && (
              <span className='text-xs text-studio-ink-muted'>
                {t('features.story.threads.plannedPayoffAt', {
                  number: thread.plannedPayoffChapter,
                })}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
