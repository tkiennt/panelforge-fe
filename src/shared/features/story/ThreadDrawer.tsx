import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { History, Pencil, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { beatLetter, type BeatKind, type PlotThreadDto } from '@/services/story.service';
import {
  Badge,
  Button,
  Drawer,
  IconButton,
  MilestoneChip,
  MilestoneLegend,
  type SurfaceTone,
} from '@/shared/ui';
import type { ThreadEdit } from './ThreadDialog';
import { sortBeats } from './threadModel';

const statusTone: Record<PlotThreadDto['status'], SurfaceTone> = {
  Open: 'info',
  Resolved: 'success',
  Abandoned: 'neutral',
};
const kinds: BeatKind[] = ['Setup', 'Hint', 'Escalate', 'Payoff', 'RedHerring'];

/** Chi tiết một tuyến truyện: mục Bible liên quan và dãy dấu mốc theo thứ tự đọc. */
export function ThreadDrawer({
  thread,
  writer,
  canEdit,
  busy,
  message,
  chapterUrl,
  onEdit,
  onActivity,
  onUnlink,
  onClose,
}: {
  thread: PlotThreadDto;
  writer: boolean;
  canEdit: boolean;
  busy: boolean;
  message?: ReactNode;
  /** Đường dẫn tới kịch bản của chương; không truyền thì chỉ hiện số chương. */
  chapterUrl?: (chapterId: string) => string;
  onEdit: (edit: ThreadEdit) => void;
  onActivity: () => void;
  onUnlink: (bibleEntryId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const open = thread.status === 'Open';
  const reason = thread.abandonReason ?? thread.reopenReason;
  const heading = (text: string, action?: ReactNode) => (
    <div className='flex min-h-7 items-center justify-between gap-2'>
      <h3 className='text-xs font-semibold uppercase text-studio-ink-muted'>{text}</h3>
      {action}
    </div>
  );
  return (
    <Drawer
      isOpen
      title={thread.title}
      closeLabel={t('common.actions.close')}
      onClose={onClose}
      className='max-w-[480px]'
      footer={
        writer && thread.status !== 'Abandoned' ? (
          <div className='flex flex-wrap items-center justify-between gap-2'>
            {open ? (
              <>
                <Button
                  variant='secondary'
                  className='text-studio-danger'
                  disabled={busy}
                  onClick={() => onEdit({ kind: 'abandon', thread })}
                >
                  {t('features.story.threads.abandon')}
                </Button>
                <Button
                  variant='primary'
                  disabled={busy}
                  onClick={() => onEdit({ kind: 'beat', thread, beatKind: 'Payoff' })}
                >
                  {t('features.story.threads.addPayoff')}
                </Button>
              </>
            ) : (
              <Button disabled={busy} onClick={() => onEdit({ kind: 'threadReopen', thread })}>
                {t('features.story.threads.threadReopen')}
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className='space-y-5 px-6 py-4 text-sm text-studio-ink'>
        {message}
        <div className='space-y-2 border-b border-studio-line pb-4'>
          <div className='flex flex-wrap items-center gap-2'>
            <Badge>{t(`features.story.threadKind.${thread.kind}`)}</Badge>
            <Badge tone={statusTone[thread.status]}>
              {t(`features.story.threadStatus.${thread.status}`)}
            </Badge>
            <div className='ml-auto flex'>
              {canEdit && (
                <IconButton
                  size='sm'
                  variant='ghost'
                  icon={<Pencil aria-hidden='true' />}
                  aria-label={t('features.story.threads.threadEdit')}
                  title={t('features.story.threads.threadEdit')}
                  disabled={busy}
                  onClick={() => onEdit({ kind: 'threadEdit', thread })}
                />
              )}
              <IconButton
                size='sm'
                variant='ghost'
                icon={<History aria-hidden='true' />}
                aria-label={t('features.story.activity.openFor', { title: thread.title })}
                title={t('features.story.activity.title')}
                onClick={onActivity}
              />
            </div>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='font-mono text-xs'>
              {thread.plannedPayoffChapter === null
                ? t('features.story.threads.noPlannedPayoff')
                : t('features.story.threads.plannedPayoffAt', {
                    number: thread.plannedPayoffChapter,
                  })}
            </span>
            {canEdit && open && (
              <Button
                size='sm'
                disabled={busy}
                aria-label={t('features.story.threads.payoff')}
                onClick={() => onEdit({ kind: 'payoff', thread })}
              >
                {t(
                  thread.plannedPayoffChapter === null
                    ? 'features.story.threads.setPayoff'
                    : 'features.story.threads.movePayoff',
                )}
              </Button>
            )}
          </div>
          {reason && <p className='text-studio-ink-muted'>{reason}</p>}
        </div>

        <section className='space-y-2'>
          {heading(
            t('features.story.threads.entries'),
            canEdit && (
              <Button
                size='sm'
                variant='ghost'
                disabled={busy}
                onClick={() => onEdit({ kind: 'entry', thread })}
              >
                {t('features.story.threads.entry')}
              </Button>
            ),
          )}
          {thread.entries.length ? (
            <ul className='flex flex-wrap gap-1.5'>
              {thread.entries.map((entry) => (
                <li
                  key={entry.bibleEntryId}
                  className='inline-flex items-center gap-1 rounded-full border border-studio-line bg-studio-zone px-2.5 py-1 text-xs font-medium'
                >
                  <span>{entry.name}</span>
                  {canEdit && (
                    <button
                      type='button'
                      disabled={busy}
                      aria-label={t('features.story.threads.unlink', { name: entry.name })}
                      onClick={() => onUnlink(entry.bibleEntryId)}
                      className='focus-ring -mr-1 cursor-pointer rounded-full p-0.5 text-studio-ink-muted hover:text-studio-ink'
                    >
                      <X className='size-3.5' aria-hidden='true' />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className='text-studio-ink-muted'>{t('features.story.threads.noEntries')}</p>
          )}
        </section>

        <section className='space-y-3'>
          {heading(
            t('features.story.threads.beats'),
            canEdit && open && (
              <Button
                size='sm'
                variant='ghost'
                disabled={busy}
                onClick={() => onEdit({ kind: 'beat', thread })}
              >
                {t('features.story.threads.beat')}
              </Button>
            ),
          )}
          <MilestoneLegend
            aria-label={t('features.story.threads.legend')}
            items={kinds.map((kind) => ({
              letter: beatLetter[kind],
              label: t(`features.story.beat.${kind}`),
            }))}
          />
          <ol className='ml-2 space-y-4 border-l-2 border-studio-line pl-4'>
            {sortBeats(thread).map((beat) => {
              const label = t(`features.story.beat.${beat.beatKind}`);
              const chapter = t('features.story.chapter', { number: beat.chapterNumber });
              const place = 'font-mono text-xs text-studio-accent-text';
              return (
                <li key={beat.id} className='space-y-1'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <MilestoneChip
                      size='md'
                      retracted={beat.isRetracted}
                      item={{ letter: beatLetter[beat.beatKind], label }}
                    />
                    <span
                      className={
                        beat.isRetracted ? 'text-studio-ink-muted line-through' : 'font-medium'
                      }
                    >
                      {label}
                    </span>
                    {chapterUrl && !beat.isRetracted ? (
                      <Link
                        to={chapterUrl(beat.chapterId)}
                        className={`focus-ring rounded hover:underline ${place}`}
                      >
                        {chapter}
                      </Link>
                    ) : (
                      <span className={beat.isRetracted ? `${place} line-through` : place}>
                        {chapter}
                      </span>
                    )}
                    {beat.narrationMode && beat.narrationMode !== 'Present' && (
                      <Badge size='sm'>
                        {t(`writer.scriptLineItem.narration.${beat.narrationMode}`)}
                      </Badge>
                    )}
                    {canEdit && !beat.isRetracted && (
                      <Button
                        size='sm'
                        variant='ghost'
                        className='ml-auto'
                        disabled={busy}
                        onClick={() => onEdit({ kind: 'retract', thread, beat })}
                      >
                        {t('features.story.threads.retract')}
                      </Button>
                    )}
                  </div>
                  {beat.quotedText && (
                    <blockquote className='border-l-2 border-studio-line-control pl-2 italic text-studio-ink-muted'>
                      “{beat.quotedText}”
                    </blockquote>
                  )}
                  {beat.isLineDeleted && (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('features.story.threads.lineDeleted')}
                    </p>
                  )}
                  {beat.isRetracted && (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('features.story.threads.retracted', {
                        reason: beat.retractedReason ?? '',
                      })}
                    </p>
                  )}
                </li>
              );
            })}
            {open && (
              <li className='flex items-center gap-2 rounded-lg border border-dashed border-studio-line-control bg-studio-paper-warm p-2 text-studio-ink-muted'>
                <MilestoneChip
                  size='md'
                  planned
                  item={{ letter: beatLetter.Payoff, label: t('features.story.beat.Payoff') }}
                />
                <span>
                  {t('features.story.beat.Payoff')} · {t('features.story.threads.notAttached')}
                </span>
              </li>
            )}
          </ol>
        </section>
      </div>
    </Drawer>
  );
}
