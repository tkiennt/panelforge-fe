import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  beatLetter,
  type PlotThreadDto,
  type StoryChapterDto,
  type ThreadStatus,
} from '@/services/story.service';
import { Badge, Button, MilestoneChip, SectionHeader, SegTabs } from '@/shared/ui';
import type { ThreadEdit } from './ThreadDialog';
import { isOverdue, sortBeats } from './threadModel';

const statuses: ThreadStatus[] = ['Open', 'Resolved', 'Abandoned'];

/** Cột tuyến truyện: lọc theo tình trạng, bấm một tuyến để mở chi tiết. */
export function ThreadList({
  threads,
  chapters,
  writer,
  onCreate,
  onOpen,
}: {
  threads: PlotThreadDto[];
  chapters: StoryChapterDto[];
  writer: boolean;
  onCreate: (edit: ThreadEdit) => void;
  onOpen: (thread: PlotThreadDto) => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ThreadStatus>('Open');
  const shown = threads.filter((thread) => thread.status === status);
  return (
    <section aria-label={t('features.story.links.threads')} className='min-w-0 space-y-3'>
      <SectionHeader
        level='h3'
        title={t('features.story.links.threads')}
        actions={
          writer && (
            <Button
              size='sm'
              leadingIcon={<Plus />}
              onClick={() => onCreate({ kind: 'threadCreate' })}
            >
              {t('features.story.threads.threadCreate')}
            </Button>
          )
        }
      />
      <SegTabs
        aria-label={t('features.story.threads.filter')}
        value={status}
        onChange={(id) => setStatus(id as ThreadStatus)}
        items={statuses.map((id) => ({
          id,
          label: `${t(`features.story.threadStatus.${id}`)} (${threads.filter((x) => x.status === id).length})`,
        }))}
      />
      {!shown.length && (
        <p className='text-sm text-studio-ink-muted'>
          {t(
            threads.length ? 'features.story.threads.emptyStatus' : 'features.story.threads.empty',
          )}
        </p>
      )}
      <ul className='space-y-2'>
        {shown.map((thread) => {
          const overdue = isOverdue(thread, chapters);
          const kinds = [
            ...new Set(
              sortBeats(thread)
                .filter((beat) => !beat.isRetracted)
                .map((beat) => beat.beatKind),
            ),
          ];
          return (
            <li key={thread.id}>
              <button
                type='button'
                aria-haspopup='dialog'
                onClick={() => onOpen(thread)}
                className='focus-ring w-full cursor-pointer space-y-1.5 rounded-xl border border-studio-line bg-studio-raised p-3 text-left transition-colors hover:border-studio-line-control'
              >
                <span className='flex min-h-5 items-center justify-between gap-2'>
                  <span className='text-xs text-studio-ink-muted'>
                    {t(`features.story.threadKind.${thread.kind}`)}
                  </span>
                  <span className='flex flex-wrap items-center justify-end gap-1'>
                    {overdue && (
                      <Badge tone='warning' size='sm'>
                        {t('features.story.threads.overdue')}
                      </Badge>
                    )}
                    {kinds.map((kind) => (
                      <MilestoneChip
                        key={kind}
                        item={{ letter: beatLetter[kind], label: t(`features.story.beat.${kind}`) }}
                      />
                    ))}
                  </span>
                </span>
                <span className='block text-sm font-semibold text-studio-ink'>{thread.title}</span>
                {thread.plannedPayoffChapter !== null && (
                  <span
                    className={`block font-mono text-xs ${overdue ? 'text-studio-warning' : 'text-studio-ink-muted'}`}
                  >
                    {t('features.story.threads.plannedPayoffAt', {
                      number: thread.plannedPayoffChapter,
                    })}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
