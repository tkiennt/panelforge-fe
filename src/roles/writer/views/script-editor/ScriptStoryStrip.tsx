import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Lock, Pencil } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Badge, Button, Field, Modal, Textarea } from '@/shared/ui';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  beatLetter,
  storyService,
  type BeatKind,
  type PlotThreadDto,
} from '@/services/story.service';

type Group = 'opened' | 'progress' | 'payoff' | 'due' | 'carried';
const GROUPS: Group[] = ['opened', 'progress', 'payoff', 'due', 'carried'];
type EditTarget = 'premise' | 'outline' | null;

interface Props {
  workspaceId?: string;
  seriesId: string;
  chapterId: string;
  chapterNumber: number;
  seriesStoryArc?: string | null;
  /** PUT chương ghi đè cả tên và ngày phát hành, nên lưu dàn ý phải gửi kèm. */
  chapterTitle: string | null;
  chapterReleaseDate: string | null;
  chapterOutline?: string | null;
  chapterVersion?: number;
  canEditStoryMeta?: boolean;
  isChapterLocked?: boolean;
  onSeriesStoryArcUpdated?: (storyArc: string | null) => void;
  onChapterUpdated?: (chapter: ChapterDto) => void;
  onReloadChapter?: () => Promise<void> | void;
}

/** Arc, tuyến truyện, tiền đề Series và dàn ý chương đang viết (V3 §7.5). */
export function ScriptStoryStrip({
  workspaceId,
  seriesId,
  chapterId,
  chapterNumber,
  seriesStoryArc,
  chapterTitle,
  chapterReleaseDate,
  chapterOutline,
  chapterVersion,
  canEditStoryMeta = false,
  isChapterLocked = false,
  onSeriesStoryArcUpdated,
  onChapterUpdated,
  onReloadChapter,
}: Props) {
  const { t } = useTranslation();
  const [editingTarget, setEditingTarget] = useState<EditTarget>(null);
  const [draftText, setDraftText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const syncOutlineAfterReloadRef = useRef(false);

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

  useEffect(() => {
    if (syncOutlineAfterReloadRef.current && editingTarget === 'outline') {
      setDraftText(chapterOutline ?? '');
      setConflictError(false);
      syncOutlineAfterReloadRef.current = false;
    }
  }, [chapterOutline, editingTarget]);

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
    else if (thread.status === 'Open' && thread.plannedPayoffChapter === chapterNumber)
      group = 'due';
    else if (
      thread.status === 'Open' &&
      (chapterNumbers.get(thread.openedInChapterId) ?? Infinity) < chapterNumber
    )
      group = 'carried';
    if (group) grouped.set(group, [...(grouped.get(group) ?? []), { thread, kind }]);
  }

  const showStoryStrip = arcs.length > 0 || grouped.size > 0;
  const showStoryMeta =
    seriesStoryArc !== undefined || chapterOutline !== undefined || canEditStoryMeta;

  if (!showStoryStrip && !showStoryMeta) return null;
  const storyHref = workspaceId ? `/workspaces/${workspaceId}/series/${seriesId}/story` : undefined;

  const canEditPremise = canEditStoryMeta;
  const canEditOutline = canEditStoryMeta && !isChapterLocked;

  const openEditor = (target: Exclude<EditTarget, null>) => {
    setSaveError(null);
    setConflictError(false);
    setDraftText(target === 'premise' ? (seriesStoryArc ?? '') : (chapterOutline ?? ''));
    setEditingTarget(target);
  };

  const closeEditor = () => {
    if (isSaving || isReloading) return;
    setEditingTarget(null);
    setSaveError(null);
    setConflictError(false);
    syncOutlineAfterReloadRef.current = false;
  };

  const handleSave = async () => {
    if (!editingTarget) return;
    setIsSaving(true);
    setSaveError(null);
    const trimmed = draftText.trim();
    try {
      if (editingTarget === 'premise') {
        const res = await seriesService.updateStoryArc(seriesId, trimmed || null);
        onSeriesStoryArcUpdated?.(res.value);
        setEditingTarget(null);
      } else {
        const updated = await chapterService.updateChapter(chapterId, {
          title: chapterTitle,
          targetReleaseDate: chapterReleaseDate,
          // BE hiểu null là giữ nguyên, chuỗi rỗng mới là xoá dàn ý.
          outline: trimmed,
          expectedChapterVersion: chapterVersion,
        });
        onChapterUpdated?.(updated);
        setEditingTarget(null);
      }
    } catch (err: any) {
      if (editingTarget === 'outline' && (err?.status === 409 || err?.code === 'CONFLICT')) {
        setConflictError(true);
      } else {
        setSaveError(err?.message || t('writer.scriptEditor.story.saveFailed'));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReloadOutline = async () => {
    setIsReloading(true);
    setSaveError(null);
    try {
      if (onReloadChapter) {
        syncOutlineAfterReloadRef.current = true;
        await onReloadChapter();
        setConflictError(false);
      } else {
        const fresh = await chapterService.getChapterById(chapterId);
        onChapterUpdated?.(fresh);
        setDraftText(fresh.outline ?? '');
        setConflictError(false);
      }
    } catch (err: any) {
      syncOutlineAfterReloadRef.current = false;
      setSaveError(err?.message || t('writer.scriptEditor.story.saveFailed'));
    } finally {
      setIsReloading(false);
    }
  };

  return (
    <>
      {showStoryStrip && (
        <section
          aria-label={t('writer.scriptEditor.story.label')}
          data-testid='script-story-strip'
          className='flex shrink-0 items-center gap-x-4 gap-y-1 overflow-x-auto whitespace-nowrap border-b border-studio-line-soft bg-studio-paper-pure px-4 py-1.5 text-xs [&>*]:shrink-0'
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
                <span className='font-semibold text-studio-ink'>
                  {arcs.map((a) => a.title).join(', ')}
                </span>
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
      )}

      {showStoryMeta && (
        <section
          aria-label={t('writer.scriptEditor.story.metaLabel')}
          data-testid='script-story-meta'
          className='flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-1.5 text-xs'
        >
          <span className='flex min-w-0 items-center gap-1.5' data-testid='story-meta-premise'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('writer.scriptEditor.story.seriesPremise')}:
            </span>
            <span
              className={
                seriesStoryArc?.trim()
                  ? 'max-w-[32rem] truncate font-medium text-studio-ink'
                  : 'italic text-studio-ink-subtle'
              }
              title={seriesStoryArc?.trim() || undefined}
            >
              {seriesStoryArc?.trim() || t('writer.scriptEditor.story.emptyPremise')}
            </span>
            {canEditPremise && (
              <Button
                size='sm'
                variant='ghost'
                data-testid='edit-series-premise-btn'
                aria-label={t('writer.scriptEditor.story.editPremise')}
                onClick={() => openEditor('premise')}
              >
                <Pencil className='size-3.5' aria-hidden='true' />
              </Button>
            )}
          </span>

          <span className='flex min-w-0 items-center gap-1.5' data-testid='story-meta-outline'>
            <span className='shrink-0 text-studio-ink-subtle'>
              {t('writer.scriptEditor.story.chapterOutline')}:
            </span>
            <span
              className={
                chapterOutline?.trim()
                  ? 'max-w-[32rem] truncate font-medium text-studio-ink'
                  : 'italic text-studio-ink-subtle'
              }
              title={chapterOutline?.trim() || undefined}
            >
              {chapterOutline?.trim() || t('writer.scriptEditor.story.emptyOutline')}
            </span>
            {canEditOutline && (
              <Button
                size='sm'
                variant='ghost'
                data-testid='edit-chapter-outline-btn'
                aria-label={t('writer.scriptEditor.story.editOutline')}
                onClick={() => openEditor('outline')}
              >
                <Pencil className='size-3.5' aria-hidden='true' />
              </Button>
            )}
            {canEditStoryMeta && isChapterLocked && (
              <Badge tone='neutral' size='sm' data-testid='chapter-outline-locked-badge'>
                <Lock className='size-3' aria-hidden='true' />
                {t('writer.scriptEditor.story.lockedReadOnly')}
              </Badge>
            )}
          </span>
        </section>
      )}

      <Modal
        isOpen={editingTarget !== null}
        title={
          editingTarget === 'premise'
            ? t('writer.scriptEditor.story.editPremise')
            : t('writer.scriptEditor.story.editOutline')
        }
        onClose={closeEditor}
        size='md'
        footer={
          <>
            <Button variant='ghost' onClick={closeEditor} disabled={isSaving || isReloading}>
              {t('writer.scriptEditor.story.cancelBtn')}
            </Button>
            <Button
              variant='primary'
              data-testid='save-story-meta-btn'
              onClick={handleSave}
              loading={isSaving}
              disabled={conflictError || isReloading}
            >
              {t('writer.scriptEditor.story.saveBtn')}
            </Button>
          </>
        }
      >
        <div className='space-y-3'>
          {conflictError && (
            <Alert
              tone='warning'
              data-testid='outline-conflict-alert'
              title={t('writer.scriptEditor.story.outlineConflictTitle')}
              action={
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='reload-outline-btn'
                  onClick={handleReloadOutline}
                  loading={isReloading}
                >
                  {t('writer.scriptEditor.story.reloadBtn')}
                </Button>
              }
            >
              {t('writer.scriptEditor.story.outlineConflictDesc')}
            </Alert>
          )}
          <Field
            label={
              editingTarget === 'premise'
                ? t('writer.scriptEditor.story.seriesPremise')
                : t('writer.scriptEditor.story.chapterOutline')
            }
            error={saveError}
          >
            <Textarea
              rows={5}
              data-testid='story-meta-textarea'
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder={
                editingTarget === 'premise'
                  ? t('writer.scriptEditor.story.premisePlaceholder')
                  : t('writer.scriptEditor.story.outlinePlaceholder')
              }
            />
          </Field>
        </div>
      </Modal>
    </>
  );
}
