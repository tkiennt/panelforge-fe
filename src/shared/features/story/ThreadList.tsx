import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  beatLetter,
  type PlotThreadDto,
  type StoryArcDto,
  type StoryChapterDto,
  type ThreadKind,
  type ThreadStatus,
} from '@/services/story.service';
import { Button, MilestoneChip, Pressable, SectionHeader, SegTabs, Input, Select } from '@/shared/ui';
import type { ThreadEdit } from './ThreadDialog';
import { isOverdue, sortBeats } from './threadModel';

const statuses: ThreadStatus[] = ['Open', 'Resolved', 'Abandoned'];
const threadKinds: ThreadKind[] = [
  'Foreshadowing',
  'Mystery',
  'Promise',
  'Subplot',
  'Relationship',
];

const threadStatusStyle: Record<ThreadStatus, { text: string; dot: string }> = {
  Open: { text: 'text-studio-accent-text', dot: 'bg-studio-accent' },
  Resolved: { text: 'text-studio-mint', dot: 'bg-studio-mint' },
  Abandoned: { text: 'text-studio-ink-subtle', dot: 'bg-studio-line-control' },
};

/** Cột tuyến truyện: lọc theo tình trạng, tìm kiếm, quá hạn; bấm một tuyến để mở chi tiết. */
export function ThreadList({
  threads,
  chapters,
  selectedArc,
  writer,
  onCreate,
  onOpen,
}: {
  threads: PlotThreadDto[];
  chapters: StoryChapterDto[];
  selectedArc?: StoryArcDto;
  writer: boolean;
  onCreate: (edit: ThreadEdit) => void;
  onOpen: (thread: PlotThreadDto) => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<ThreadStatus>('Open');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<ThreadKind | 'all'>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);

  const arcChapterIds = selectedArc ? new Set(selectedArc.chapterIds) : null;
  const arcChapterNumbers = selectedArc
    ? new Set(
        chapters
          .filter((c) => arcChapterIds?.has(c.id))
          .map((c) => c.chapterNumber),
      )
    : null;
  const matchesSelectedArc = (thread: PlotThreadDto) => {
    if (!selectedArc || !arcChapterIds || !arcChapterNumbers) return true;
    return (
      thread.beats.some((b) => !b.isRetracted && arcChapterIds.has(b.chapterId)) ||
      (thread.plannedPayoffChapter !== null && arcChapterNumbers.has(thread.plannedPayoffChapter))
    );
  };

  const arcScopedThreads = threads.filter(matchesSelectedArc);
  const overdueCount = arcScopedThreads.filter(
    (thread) => thread.status === 'Open' && isOverdue(thread, chapters),
  ).length;
  const query = search.trim().toLowerCase();
  const shown = arcScopedThreads.filter((thread) => {
    if (thread.status !== status) return false;
    if (kindFilter !== 'all' && thread.kind !== kindFilter) return false;
    if (overdueOnly && !isOverdue(thread, chapters)) return false;
    if (query && !thread.title.toLowerCase().includes(query)) return false;
    return true;
  });
  const hasFilters = Boolean(query || kindFilter !== 'all' || overdueOnly);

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
        onChange={(id) => {
          setStatus(id as ThreadStatus);
          if (id !== 'Open') setOverdueOnly(false);
        }}
        items={statuses.map((id) => ({
          id,
          label: `${t(`features.story.threadStatus.${id}`)} (${arcScopedThreads.filter((x) => x.status === id).length})`,
        }))}
      />
      {threads.length > 0 && (
        <div className='space-y-2'>
          <div className='relative'>
            <Search
              className='pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-studio-ink-faint'
              aria-hidden='true'
            />
            <Input
              type='search'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('features.story.threads.searchPlaceholder')}
              aria-label={t('features.story.threads.searchPlaceholder')}
              className='min-h-8 py-1.5 pr-3 pl-8 text-xs'
            />
          </div>
          <div className='flex flex-wrap items-center gap-1.5'>
            <Select
              aria-label={t('features.story.threads.kind')}
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as ThreadKind | 'all')}
              className='min-h-8 w-auto px-2.5 py-1 text-xs'
            >
              <option value='all'>{t('features.story.threads.allKinds')}</option>
              {threadKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`features.story.threadKind.${kind}`)}
                </option>
              ))}
            </Select>
            {status === 'Open' && (
              <Pressable
                type='button'
                aria-pressed={overdueOnly}
                onClick={() => setOverdueOnly((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors',
                  overdueOnly
                    ? 'border-studio-danger bg-studio-danger-soft text-studio-danger'
                    : 'border-studio-line bg-studio-canvas text-studio-ink-muted hover:border-studio-line-control',
                )}
              >
                <span className='h-1.5 w-1.5 rounded-full bg-studio-danger' aria-hidden='true' />
                {t('features.story.threads.overdueOnly')}
                {overdueCount > 0 && <span className='font-mono'>({overdueCount})</span>}
              </Pressable>
            )}
            {hasFilters && (
              <Pressable
                type='button'
                onClick={() => {
                  setSearch('');
                  setKindFilter('all');
                  setOverdueOnly(false);
                }}
                className='text-xs font-medium text-studio-ink-subtle underline-offset-2 hover:text-studio-ink hover:underline'
              >
                {t('features.story.threads.clearFilters')}
              </Pressable>
            )}
          </div>
        </div>
      )}
      {!shown.length && (
        <p className='text-xs text-studio-ink-subtle'>
          {t(
            threads.length ? 'features.story.threads.emptyStatus' : 'features.story.threads.empty',
          )}
        </p>
      )}
      {shown.length > 0 && (
        <ul className='divide-y divide-studio-line-soft rounded border border-studio-line bg-studio-canvas'>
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
                <Pressable
                  aria-haspopup='dialog'
                  onClick={() => onOpen(thread)}
                  className='w-full space-y-1.5 p-3.5 text-left transition-colors hover:bg-studio-hover'
                >
                  <span className='flex min-h-5 items-center justify-between gap-2'>
                    <span className='flex items-center gap-2 text-xs'>
                      <span className='font-medium uppercase tracking-wider text-studio-ink-subtle'>
                        {t(`features.story.threadKind.${thread.kind}`)}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 font-medium',
                          threadStatusStyle[thread.status].text,
                        )}
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            threadStatusStyle[thread.status].dot,
                          )}
                          aria-hidden='true'
                        />
                        {t(`features.story.threadStatus.${thread.status}`)}
                      </span>
                    </span>
                    <span className='flex flex-wrap items-center justify-end gap-1'>
                      {overdue && (
                        <span className='inline-flex items-center gap-1.5 text-xs font-medium text-studio-danger'>
                          <span className='h-1.5 w-1.5 rounded-full bg-studio-danger' aria-hidden='true' />
                          {t('features.story.threads.overdue')}
                        </span>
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
                      className={cn(
                        'block font-mono text-xs',
                        overdue ? 'font-medium text-studio-danger' : 'text-studio-ink-subtle',
                      )}
                    >
                      {t('features.story.threads.plannedPayoffAt', {
                        number: thread.plannedPayoffChapter,
                      })}
                    </span>
                  )}
                </Pressable>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
