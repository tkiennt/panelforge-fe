import { useTranslation } from '@/lib/i18n';
import type { StoryArcDto, StoryChapterDto } from '@/services/story.service';
import { Badge, Card, SectionHeader } from '@/shared/ui';

export function StoryTimeline({
  arcs,
  chapters,
}: {
  arcs: StoryArcDto[];
  chapters: StoryChapterDto[];
}) {
  const { t } = useTranslation();
  const arcById = new Map(arcs.map((arc) => [arc.id, arc]));
  const releaseChapters = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const placedChapters = chapters
    .filter((chapter) => chapter.inStoryOrder != null)
    .sort((a, b) => a.inStoryOrder! - b.inStoryOrder! || a.chapterNumber - b.chapterNumber);
  const unplacedChapters = chapters
    .filter((chapter) => chapter.inStoryOrder == null)
    .sort((a, b) => a.chapterNumber - b.chapterNumber);

  const renderChapterRow = (chapter: StoryChapterDto, showOrder: boolean) => (
    <li key={chapter.id} className='space-y-1.5 py-2.5'>
      <div className='flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm'>
        {showOrder && chapter.inStoryOrder != null && (
          <span className='font-mono text-xs text-studio-ink-muted'>#{chapter.inStoryOrder}</span>
        )}
        <strong>{t('features.story.chapter', { number: chapter.chapterNumber })}</strong>
        {chapter.title && <span className='font-medium'>{chapter.title}</span>}
      </div>
      {(chapter.storyTimeLabel || chapter.arcIds.length > 0) && (
        <div className='flex flex-wrap items-center gap-1.5'>
          {chapter.storyTimeLabel && (
            <span className='text-xs text-studio-ink-muted'>{chapter.storyTimeLabel}</span>
          )}
          {chapter.arcIds.flatMap((arcId) => {
            const arc = arcById.get(arcId);
            return arc ? [<Badge key={arc.id}>{arc.title}</Badge>] : [];
          })}
        </div>
      )}
    </li>
  );

  return (
    <div className='grid gap-4 md:grid-cols-2'>
      <section aria-label={t('features.story.timeline.release')}>
        <Card padding='md' className='min-w-0 space-y-3'>
          <SectionHeader level='h3' title={t('features.story.timeline.release')} />
          {!releaseChapters.length ? (
            <p className='text-sm text-studio-ink-subtle'>{t('features.story.noChapters')}</p>
          ) : (
            <ul className='divide-y divide-studio-line'>
              {releaseChapters.map((chapter) => renderChapterRow(chapter, false))}
            </ul>
          )}
        </Card>
      </section>

      <section aria-label={t('features.story.timeline.inStory')}>
        <Card padding='md' className='min-w-0 space-y-3'>
          <SectionHeader level='h3' title={t('features.story.timeline.inStory')} />
          {!chapters.length ? (
            <p className='text-sm text-studio-ink-subtle'>{t('features.story.noChapters')}</p>
          ) : (
            <div className='space-y-3'>
              {placedChapters.length > 0 && (
                <ul className='divide-y divide-studio-line'>
                  {placedChapters.map((chapter) => renderChapterRow(chapter, true))}
                </ul>
              )}
              {unplacedChapters.length > 0 && (
                <div className='space-y-1'>
                  <p className='text-xs font-medium text-studio-ink-muted'>
                    {t('features.story.timeline.unordered')}
                  </p>
                  <ul className='divide-y divide-studio-line'>
                    {unplacedChapters.map((chapter) => renderChapterRow(chapter, false))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Card>
      </section>
    </div>
  );
}
