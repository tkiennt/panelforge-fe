import { useEffect, useRef, useState } from 'react';
import { isStaleDataError } from '@/lib/api-error';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Lock, Pencil } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, Field, Modal, Textarea } from '@/shared/ui';
import { WriterStatusText } from '../../components/WriterStatusText';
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
      if (editingTarget === 'outline' && isStaleDataError(err)) {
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
          className='space-y-2 border-b border-studio-line-soft px-4 py-3 text-xs'
        >
          {arcs.length > 0 && (
            <span className='flex flex-wrap items-center gap-1.5'>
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
            <span
              key={g}
              className='flex flex-wrap items-center gap-1.5'
              data-testid={`story-strip-${g}`}
            >
              <span className='text-studio-ink-subtle'>{t(`writer.scriptEditor.story.${g}`)}</span>
              {grouped.get(g)!.map(({ thread, kind }) => (
                <WriterStatusText
                  key={thread.id}
                  tone={g === 'carried' ? 'neutral' : 'coProduced'}
                  showDot={g !== 'carried'}
                  title={kind ? t(`features.story.beat.${kind}`) : undefined}
                  label={
                    <span className='inline-flex items-center gap-1'>
                      {kind && (
                        <span className='font-mono font-semibold'>{beatLetter[kind]}</span>
                      )}
                      <span>{thread.title}</span>
                    </span>
                  }
                />
              ))}
            </span>
          ))}
        </section>
      )}

      {showStoryMeta && (
        <section
          aria-label={t('writer.scriptEditor.story.metaLabel')}
          data-testid='script-story-meta'
          className='divide-y divide-studio-line-soft border-b border-studio-line-soft text-sm'
        >
          <div className='space-y-1 px-4 py-3' data-testid='story-meta-premise'>
            <div className='flex items-center justify-between gap-2'>
              <h3 className='text-xs font-semibold text-studio-ink-muted'>
                {t('writer.scriptEditor.story.seriesPremise')}
              </h3>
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
            </div>
            <p
              className={
                seriesStoryArc?.trim()
                  ? 'whitespace-pre-line text-studio-ink'
                  : 'italic text-studio-ink-subtle'
              }
            >
              {seriesStoryArc?.trim() || t('writer.scriptEditor.story.emptyPremise')}
            </p>
          </div>
          <div className='space-y-1 px-4 py-3' data-testid='story-meta-outline'>
            <div className='flex items-center justify-between gap-2'>
              <h3 className='text-xs font-semibold text-studio-ink-muted'>
                {t('writer.scriptEditor.story.chapterOutline')}
              </h3>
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
                <WriterStatusText
                  tone='neutral'
                  showDot={false}
                  data-testid='chapter-outline-locked-badge'
                  label={
                    <span className='inline-flex items-center gap-1'>
                      <Lock className='size-3' aria-hidden='true' />
                      {t('writer.scriptEditor.story.lockedReadOnly')}
                    </span>
                  }
                />
              )}
            </div>
            <p
              className={
                chapterOutline?.trim()
                  ? 'whitespace-pre-line text-studio-ink'
                  : 'italic text-studio-ink-subtle'
              }
            >
              {chapterOutline?.trim() || t('writer.scriptEditor.story.emptyOutline')}
            </p>
          </div>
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
