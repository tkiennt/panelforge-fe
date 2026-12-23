import { Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { StoryChapterDto } from '@/services/story.service';
import { Badge, Button } from '@/shared/ui';
import type { StoryEdit } from './StoryDialog';

const scriptLabels = {
  Draft: 'common.status.draft',
  InReview: 'common.status.underReview',
  Frozen: 'common.status.scriptFrozen',
};

export function ChapterRows({
  chapters,
  writer,
  canAssign,
  onEdit,
}: {
  chapters: StoryChapterDto[];
  writer: boolean;
  canAssign: boolean;
  onEdit: (edit: StoryEdit) => void;
}) {
  const { t } = useTranslation();
  if (!chapters.length)
    return <p className='text-sm text-studio-ink-subtle'>{t('features.story.noChapters')}</p>;
  return (
    <ul className='divide-y divide-studio-line'>
      {chapters.map((chapter) => (
        <li key={chapter.id} className='space-y-2 py-3'>
          <div className='flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm'>
            <strong>{t('features.story.chapter', { number: chapter.chapterNumber })}</strong>
            {chapter.title && <span className='font-medium'>{chapter.title}</span>}
            {chapter.scriptStatus === 'Frozen' && (
              <span className='self-center' title={t(scriptLabels.Frozen)}>
                <Lock className='size-3.5 text-studio-ink-subtle' aria-hidden='true' />
                <span className='sr-only'>{t(scriptLabels.Frozen)}</span>
              </span>
            )}
          </div>
          {(chapter.scriptStatus !== 'Frozen' ||
            chapter.inStoryOrder != null ||
            chapter.storyTimeLabel) && (
            <div className='flex flex-wrap items-center gap-2 text-sm text-studio-ink-muted'>
              {chapter.scriptStatus !== 'Frozen' && (
                <Badge>{t(scriptLabels[chapter.scriptStatus])}</Badge>
              )}
              {chapter.inStoryOrder != null && (
                <span>
                  {t('features.story.order')} · {chapter.inStoryOrder}
                </span>
              )}
              {chapter.storyTimeLabel && <span>{chapter.storyTimeLabel}</span>}
            </div>
          )}
          {chapter.summary && (
            <div className='space-y-1'>
              <p className='whitespace-pre-wrap text-sm'>{chapter.summary.text}</p>
              {chapter.summary.isStale && (
                <Badge tone='warning'>{t('features.story.summary.stale')}</Badge>
              )}
              {chapter.summary.source === 'AiAccepted' && (
                <Badge tone='ai'>{t('features.story.summary.ai')}</Badge>
              )}
            </div>
          )}
          {(canAssign || writer) && (
            <div className='flex flex-wrap gap-2'>
              {writer && chapter.scriptStatus === 'Frozen' && (
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => onEdit({ kind: 'summary', chapter })}
                >
                  {t(
                    chapter.summary
                      ? 'features.story.summary.edit'
                      : 'features.story.summary.create',
                  )}
                </Button>
              )}
              {canAssign && (
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => onEdit({ kind: 'assign', chapter })}
                >
                  {t('features.story.assign')}
                </Button>
              )}
              {writer && (
                <Button
                  variant='secondary'
                  size='sm'
                  onClick={() => onEdit({ kind: 'time', chapter })}
                >
                  {t('features.story.time')}
                </Button>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
