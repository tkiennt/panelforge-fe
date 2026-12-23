import { History, Plus, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { beatLetter, type PlotThreadDto } from '@/services/story.service';
import { Badge, Button, Card, SectionHeader, type SurfaceTone } from '@/shared/ui';
import type { ThreadEdit } from './ThreadDialog';

const statusTone: Record<PlotThreadDto['status'], SurfaceTone> = {
  Open: 'info',
  Resolved: 'success',
  Abandoned: 'neutral',
};

export function ThreadList({
  threads,
  writer,
  canEdit,
  onEdit,
  onActivity,
  onUnlink,
}: {
  threads: PlotThreadDto[];
  writer: boolean;
  canEdit?: boolean;
  onEdit: (edit: ThreadEdit) => void;
  onActivity?: (thread: PlotThreadDto) => void;
  onUnlink: (thread: PlotThreadDto, bibleEntryId: string) => void;
}) {
  const { t } = useTranslation();
  const editAllowed = canEdit ?? writer;
  const action = (label: string, edit: ThreadEdit) => (
    <Button size='sm' onClick={() => onEdit(edit)}>
      {t(`features.story.threads.${label}`)}
    </Button>
  );
  return (
    <Card padding='md' className='min-w-0 space-y-3'>
      <SectionHeader
        level='h3'
        title={t('features.story.links.threads')}
        count={threads.length}
        actions={
          writer && (
            <Button
              size='sm'
              leadingIcon={<Plus />}
              onClick={() => onEdit({ kind: 'threadCreate' })}
            >
              {t('features.story.threads.threadCreate')}
            </Button>
          )
        }
      />
      {!threads.length && (
        <p className='text-sm text-studio-ink-subtle'>{t('features.story.threads.empty')}</p>
      )}
      <ul className='divide-y divide-studio-line'>
        {threads.map((thread) => {
          const beats = [...thread.beats].sort(
            (a, b) =>
              a.chapterNumber - b.chapterNumber ||
              (a.lineOrder ?? Infinity) - (b.lineOrder ?? Infinity) ||
              a.createdAt.localeCompare(b.createdAt),
          );
          return (
            <li key={thread.id} className='space-y-2 py-3'>
              <div className='flex flex-wrap items-center gap-2'>
                <strong>{thread.title}</strong>
                <Badge>{t(`features.story.threadKind.${thread.kind}`)}</Badge>
                <Badge tone={statusTone[thread.status]}>
                  {t(`features.story.threadStatus.${thread.status}`)}
                </Badge>
                {onActivity && (
                  <Button
                    size='icon'
                    variant='ghost'
                    aria-label={t('features.story.activity.openFor', { title: thread.title })}
                    onClick={() => onActivity(thread)}
                  >
                    <History size={16} />
                  </Button>
                )}
              </div>
              {thread.plannedPayoffChapter !== null && (
                <p className='text-sm text-studio-ink-muted'>
                  {t('features.story.threads.plannedPayoffAt', {
                    number: thread.plannedPayoffChapter,
                  })}
                </p>
              )}
              {(thread.abandonReason || thread.reopenReason) && (
                <p className='text-sm text-studio-ink-muted'>
                  {thread.abandonReason ?? thread.reopenReason}
                </p>
              )}
              <ol className='space-y-1 text-sm'>
                {beats.map((beat) => (
                  <li key={beat.id} className='flex flex-wrap items-baseline gap-x-2 gap-y-1'>
                    <span className={beat.isRetracted ? 'line-through text-studio-ink-subtle' : ''}>
                      <Badge size='sm'>{beatLetter[beat.beatKind]}</Badge>{' '}
                      {t(`features.story.beat.${beat.beatKind}`)} ·{' '}
                      {t('features.story.chapter', { number: beat.chapterNumber })}
                      {beat.quotedText && <q className='ml-2 italic'>{beat.quotedText}</q>}
                    </span>
                    {beat.narrationMode && beat.narrationMode !== 'Present' && (
                      <Badge size='sm'>
                        {t(`writer.scriptLineItem.narration.${beat.narrationMode}`)}
                      </Badge>
                    )}
                    {beat.isLineDeleted && (
                      <span className='text-xs text-studio-ink-muted'>
                        {t('features.story.threads.lineDeleted')}
                      </span>
                    )}
                    {beat.isRetracted ? (
                      <span className='text-xs text-studio-ink-muted'>
                        {t('features.story.threads.retracted', {
                          reason: beat.retractedReason ?? '',
                        })}
                      </span>
                    ) : (
                      editAllowed && (
                        <Button
                          size='sm'
                          variant='ghost'
                          onClick={() => onEdit({ kind: 'retract', thread, beat })}
                        >
                          {t('features.story.threads.retract')}
                        </Button>
                      )
                    )}
                  </li>
                ))}
              </ol>
              {(thread.entries.length > 0 || editAllowed) && (
                <div className='flex flex-wrap items-center gap-2'>
                  <span className='text-xs text-studio-ink-muted'>
                    {t('features.story.links.entries')}:
                  </span>
                  {thread.entries.map((entry) => (
                    <Badge key={entry.bibleEntryId} tone='ai'>
                      {entry.name}
                      {editAllowed && (
                        <Button
                          size='icon'
                          variant='ghost'
                          className='size-6'
                          aria-label={t('features.story.threads.unlink', { name: entry.name })}
                          onClick={() => onUnlink(thread, entry.bibleEntryId)}
                        >
                          <X />
                        </Button>
                      )}
                    </Badge>
                  ))}
                </div>
              )}
              {editAllowed && (
                <div className='flex flex-wrap gap-2'>
                  {action('threadEdit', { kind: 'threadEdit', thread })}
                  {thread.status === 'Open' && action('beat', { kind: 'beat', thread })}
                  {thread.status === 'Open' && action('payoff', { kind: 'payoff', thread })}
                  {action('entry', { kind: 'entry', thread })}
                  {writer &&
                    thread.status === 'Open' &&
                    action('abandon', { kind: 'abandon', thread })}
                  {writer &&
                    thread.status === 'Resolved' &&
                    action('threadReopen', { kind: 'threadReopen', thread })}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
