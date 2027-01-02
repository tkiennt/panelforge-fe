import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Pencil } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StoryArcDto, StoryChapterDto } from '@/services/story.service';
import { IconButton, ChoiceInput, DataTable } from '@/shared/ui';

const scriptStatusStyle: Record<
  StoryChapterDto['scriptStatus'],
  { key: string; text: string; dot: string }
> = {
  Draft: {
    key: 'common.status.draft',
    text: 'text-studio-ink-subtle',
    dot: 'bg-studio-line-control',
  },
  InReview: {
    key: 'common.status.underReview',
    text: 'text-studio-amber',
    dot: 'bg-studio-amber',
  },
  Frozen: {
    key: 'common.status.scriptFrozen',
    text: 'text-studio-mint',
    dot: 'bg-studio-mint',
  },
};

export function StoryTimeline({
  arcs,
  chapters,
  canEdit = false,
  onEditTime,
  scriptUrl,
}: {
  arcs: StoryArcDto[];
  chapters: StoryChapterDto[];
  canEdit?: boolean;
  onEditTime?: (chapter: StoryChapterDto) => void;
  scriptUrl?: (chapterId: string) => string;
}) {
  const { t } = useTranslation();
  const [onlyDiff, setOnlyDiff] = useState(false);
  const arcById = new Map(arcs.map((arc) => [arc.id, arc]));
  const releaseChapters = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const placedCount = releaseChapters.filter((c) => c.inStoryOrder != null).length;

  const rows = releaseChapters.map((chapter, idx) => {
    const releaseOrder = idx + 1;
    const diff =
      chapter.inStoryOrder != null ? chapter.inStoryOrder - releaseOrder : null;
    const isDiff = diff !== null && diff !== 0;
    return { chapter, releaseOrder, diff, isDiff };
  });
  const shownRows = onlyDiff ? rows.filter((row) => row.isDiff) : rows;
  const hasActions = Boolean((canEdit && onEditTime) || scriptUrl);

  return (
    <div className='space-y-3'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='space-y-0.5'>
          <p className='text-xs text-studio-ink-muted'>{t('features.story.timeline.subtitle')}</p>
          {chapters.length > 0 && (
            <p className='text-xs text-studio-ink-subtle'>
              {t('features.story.timeline.summary', {
                placed: placedCount,
                total: chapters.length,
              })}
            </p>
          )}
        </div>
        {chapters.length > 0 && (
          <label className='inline-flex cursor-pointer items-center gap-2 text-xs text-studio-ink'>
            <ChoiceInput
              type='checkbox'
              checked={onlyDiff}
              onChange={(e) => setOnlyDiff(e.target.checked)}
            />
            <span>{t('features.story.timeline.onlyDiff')}</span>
          </label>
        )}
      </div>

      <div className='overflow-x-auto rounded border border-studio-line bg-studio-canvas'>
        {!shownRows.length ? (
          <p className='p-6 text-center text-sm text-studio-ink-subtle'>{t('features.story.noChapters')}</p>
        ) : (
          <DataTable>
            <thead>
              <tr className='border-b border-studio-line bg-studio-zone text-xs font-medium text-studio-ink-subtle'>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colRelease')}</th>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colChapter')}</th>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colArc')}</th>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colTime')}</th>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colInStory')}</th>
                <th className='px-4 py-2.5'>{t('features.story.timeline.colDiff')}</th>
                {hasActions && (
                  <th className='px-4 py-2.5 text-right'>{t('features.story.timeline.colActions')}</th>
                )}
              </tr>
            </thead>
            <tbody className='divide-y divide-studio-line-soft text-sm'>
              {shownRows.map(({ chapter, releaseOrder, diff, isDiff }) => {
                const status = scriptStatusStyle[chapter.scriptStatus];
                const arcNames = chapter.arcIds
                  .map((arcId) => arcById.get(arcId)?.title)
                  .filter(Boolean);
                return (
                  <tr
                    key={chapter.id}
                    className={isDiff ? 'bg-studio-zone' : 'hover:bg-studio-hover/60'}
                  >
                    <td className='px-4 py-3 text-xs tabular-nums text-studio-ink-muted'>
                      #{releaseOrder}
                    </td>
                    <td className='px-4 py-3'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <span className='text-xs text-studio-ink-subtle'>
                          {t('features.story.chapter', { number: chapter.chapterNumber })}
                        </span>
                        <span
                          className={cn(
                            'font-medium',
                            chapter.title ? 'text-studio-ink' : 'italic text-studio-ink-subtle',
                          )}
                        >
                          {chapter.title ?? t('features.story.timeline.noTitle')}
                        </span>
                        {status && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-xs font-medium',
                              status.text,
                            )}
                          >
                            <span
                              className={cn('h-1.5 w-1.5 rounded-full', status.dot)}
                              aria-hidden='true'
                            />
                            {t(status.key)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className='px-4 py-3 text-xs text-studio-ink-muted'>
                      {arcNames.length ? arcNames.join(', ') : '—'}
                    </td>
                    <td className='px-4 py-3 text-xs text-studio-ink-muted'>
                      {chapter.storyTimeLabel || '—'}
                    </td>
                    <td className='px-4 py-3 text-xs tabular-nums text-studio-ink'>
                      {chapter.inStoryOrder != null ? (
                        `#${chapter.inStoryOrder}`
                      ) : (
                        <span className='text-studio-ink-faint'>
                          {t('features.story.timeline.unordered')}
                        </span>
                      )}
                    </td>
                    <td className='px-4 py-3 text-xs'>
                      {diff !== null && diff !== 0 ? (
                        <span className='font-medium text-studio-amber'>
                          {t(
                            diff < 0
                              ? 'features.story.timeline.flashback'
                              : 'features.story.timeline.ahead',
                            { count: Math.abs(diff) },
                          )}
                        </span>
                      ) : chapter.inStoryOrder != null ? (
                        <span className='text-studio-ink-subtle'>{t('features.story.timeline.linear')}</span>
                      ) : (
                        <span className='text-studio-ink-faint'>—</span>
                      )}
                    </td>
                    {hasActions && (
                      <td className='px-4 py-3 text-right'>
                        <div className='inline-flex items-center justify-end gap-1'>
                          {canEdit && onEditTime && (
                            <IconButton
                              size='sm'
                              variant='ghost'
                              icon={<Pencil aria-hidden='true' />}
                              aria-label={`${t('features.story.timeline.editTime')} — ${t('features.story.chapter', { number: chapter.chapterNumber })}`}
                              title={t('features.story.timeline.editTime')}
                              onClick={() => onEditTime(chapter)}
                            />
                          )}
                          {scriptUrl && (
                            <Link
                              to={scriptUrl(chapter.id)}
                              title={t('features.story.timeline.openScript')}
                              aria-label={`${t('features.story.timeline.openScript')} — ${t('features.story.chapter', { number: chapter.chapterNumber })}`}
                              className='inline-flex h-8 w-8 items-center justify-center rounded-lg text-studio-ink-subtle transition-colors hover:bg-studio-hover hover:text-studio-ink'
                            >
                              <FileText className='h-4 w-4' aria-hidden='true' />
                            </Link>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </div>
    </div>
  );
}
