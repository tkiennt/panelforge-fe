import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui';
import { beatLetter, storyService, type BeatKind, type PlotThreadDto } from '@/services/story.service';

type Group = 'opened' | 'progress' | 'payoff' | 'due' | 'carried';
const GROUPS: Group[] = ['opened', 'progress', 'payoff', 'due', 'carried'];

interface Props {
  workspaceId?: string;
  seriesId: string;
  chapterId: string;
  chapterNumber: number;
}

/** Arc và tuyến truyện của chương đang viết (V3 §7.5): nhóm theo việc tuyến làm ở chương này. */
export function ScriptStoryStrip({ workspaceId, seriesId, chapterId, chapterNumber }: Props) {
  const { t } = useTranslation();
  const outline = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    retry: false,
  });
  const threads = useQuery({
    queryKey: ['story-threads', seriesId],
    queryFn: () => storyService.threads(seriesId),
    retry: false,
  });

  const chapterNumbers = new Map(outline.data?.chapters.map((c) => [c.id, c.chapterNumber]));
  const arcIds = outline.data?.chapters.find((c) => c.id === chapterId)?.arcIds ?? [];
  const arcs = (outline.data?.arcs ?? []).filter((a) => arcIds.includes(a.id));

  const grouped = new Map<Group, { thread: PlotThreadDto; kind?: BeatKind }[]>();
  for (const thread of threads.data ?? []) {
    const here = thread.beats.filter((b) => b.chapterId === chapterId && !b.isRetracted);
    const kind = here.find((b) => b.beatKind === 'Payoff')?.beatKind ?? here[0]?.beatKind;
    let group: Group | null = null;
    if (kind === 'Payoff') group = 'payoff';
    else if (here.some((b) => b.beatKind === 'Setup')) group = 'opened';
    else if (kind) group = 'progress';
    else if (thread.status === 'Open' && thread.plannedPayoffChapter === chapterNumber) group = 'due';
    else if (
      thread.status === 'Open' &&
      (chapterNumbers.get(thread.openedInChapterId) ?? Infinity) < chapterNumber
    )
      group = 'carried';
    if (group) grouped.set(group, [...(grouped.get(group) ?? []), { thread, kind }]);
  }

  if (arcs.length === 0 && grouped.size === 0) return null;
  const storyHref = workspaceId ? `/workspaces/${workspaceId}/series/${seriesId}/story` : undefined;

  return (
    <section
      aria-label={t('writer.scriptEditor.story.label')}
      data-testid='script-story-strip'
      className='flex shrink-0 items-center gap-x-4 gap-y-1 overflow-x-auto whitespace-nowrap border-b border-studio-line-soft bg-studio-paper px-4 py-1.5 text-xs [&>*]:shrink-0'
    >
      {arcs.length > 0 && (
        <span className='flex items-center gap-1.5'>
          <span className='text-studio-ink-subtle'>{t('writer.scriptEditor.story.arc')}</span>
          {storyHref ? (
            <Link
              to={storyHref}
              className='font-semibold text-studio-ink underline-offset-2 hover:underline'
            >
              {arcs.map((a) => a.title).join(', ')}
            </Link>
          ) : (
            <span className='font-semibold text-studio-ink'>{arcs.map((a) => a.title).join(', ')}</span>
          )}
        </span>
      )}
      {GROUPS.filter((g) => grouped.has(g)).map((g) => (
        <span key={g} className='flex items-center gap-1.5' data-testid={`story-strip-${g}`}>
          <span className='text-studio-ink-subtle'>{t(`writer.scriptEditor.story.${g}`)}</span>
          {grouped.get(g)!.map(({ thread, kind }) => (
            <Badge
              key={thread.id}
              tone={g === 'carried' ? 'neutral' : 'ai'}
              size='sm'
              radius='md'
              title={kind ? t(`features.story.beat.${kind}`) : undefined}
            >
              {kind && <span className='font-mono font-semibold'>{beatLetter[kind]}</span>}
              {thread.title}
            </Badge>
          ))}
        </span>
      ))}
    </section>
  );
}
