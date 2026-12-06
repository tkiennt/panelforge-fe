import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImageIcon, Lock, Sparkles, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Field,
  Select,
  Skeleton,
  Textarea,
} from '@/shared/ui';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';
import {
  aiImageDraftsService,
  isActiveDraftStatus,
  type AiImageDraftDto,
} from '@/services/aiImageDrafts.service';
import { sortDraftsNewestFirst } from './aiStudioModel';

const POLL_MS = 3000;
const VISUAL_CATEGORIES = ['Character', 'Location', 'Prop'] as const;
type VisualCategory = (typeof VISUAL_CATEGORIES)[number];

const isVisual = (e: BibleEntryDto): e is BibleEntryDto & { category: VisualCategory } =>
  (VISUAL_CATEGORIES as readonly unknown[]).includes(e.category) && !e.isStub && !e.isCrowd;

const bibleDraftsKey = (seriesId: string, entryId: string) =>
  ['ai-studio', 'bible-drafts', seriesId, entryId] as const;

interface BibleModelSheetStudioProps {
  seriesId: string;
  entryId: string | null;
  onSelectEntry: (entryId: string) => void;
}

/**
 * Plan 19 AIIMG-02 – tab Model Sheet Bible trong AI Studio của Editor: chọn mục có thiết kế hình, AI vẽ bảng thiết kế từ mô tả
 * của Writer (cộng yêu cầu thêm), Editor nộp một ảnh làm Concept cho bản Bible hiện hành. Một Editor khác khoá Canon (BR-06).
 */
export const BibleModelSheetStudio: React.FC<BibleModelSheetStudioProps> = ({
  seriesId,
  entryId,
  onSelectEntry,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [instruction, setInstruction] = useState('');
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [busy, setBusy] = useState<'generate' | 'use' | 'discard' | 'lock' | null>(null);

  const bibleQuery = useQuery({
    queryKey: ['series-bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: !!seriesId,
  });
  const entries = useMemo(
    () =>
      (bibleQuery.data?.entries ?? [])
        .filter(isVisual)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [bibleQuery.data],
  );
  const entry = entries.find((e) => e.id === entryId) ?? entries[0] ?? null;

  const draftsQuery = useQuery({
    queryKey: bibleDraftsKey(seriesId, entry?.id ?? ''),
    queryFn: () => aiImageDraftsService.listBibleDrafts(seriesId, entry!.id),
    enabled: !!entry,
    refetchInterval: (query: { state: { data?: AiImageDraftDto[] } }) =>
      query.state.data?.some((d) => isActiveDraftStatus(d.status)) ? POLL_MS : false,
  });
  const drafts = useMemo(() => sortDraftsNewestFirst(draftsQuery.data ?? []), [draftsQuery.data]);
  const selected =
    drafts.find((d) => d.id === selectedDraftId) ??
    drafts.find((d) => d.status === 'Used') ??
    drafts[0] ??
    null;
  const generating = drafts.some((d) => isActiveDraftStatus(d.status));
  const locked = entry?.effectiveRevision?.isLocked === true;
  // Plan 19 §6: Series AI — Editor tự khoá Canon từ Model Sheet AI vừa nộp (Producer chỉ nhận thông báo)
  const conceptRevision = [entry?.pendingReviewRevision, entry?.effectiveRevision].find(
    (r) =>
      !!r &&
      r.id === selected?.usedBibleRevisionId &&
      r.reviewStatus === 'ConceptSubmitted' &&
      !r.isLocked &&
      !!r.currentConceptEventId,
  );

  useEffect(() => {
    setSelectedDraftId(null);
    setInstruction('');
  }, [entry?.id]);

  const refresh = () => {
    if (entry) void queryClient.invalidateQueries({ queryKey: bibleDraftsKey(seriesId, entry.id) });
  };
  const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : '');
  const run = async (
    kind: 'generate' | 'use' | 'discard' | 'lock',
    action: () => Promise<void>,
  ) => {
    setBusy(kind);
    try {
      await action();
    } catch (e) {
      toast.error(t('features.aiStudio.bible.toast.failed'), errorText(e));
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const handleGenerate = () =>
    entry &&
    run('generate', async () => {
      const created = await aiImageDraftsService.createBibleDraft(seriesId, entry.id, instruction);
      setSelectedDraftId(created.id);
      toast.success(t('features.aiStudio.bible.toast.queued'));
    });
  const handleUse = () =>
    selected &&
    run('use', async () => {
      await aiImageDraftsService.useBibleDraft(seriesId, selected.id);
      toast.success(t('features.aiStudio.bible.toast.used'));
      void queryClient.invalidateQueries({ queryKey: ['series-bible', seriesId] });
    });
  const handleLockCanon = () =>
    entry &&
    conceptRevision &&
    run('lock', async () => {
      await bibleService.confirmRevision(seriesId, entry.id, conceptRevision.id, {
        conceptEventId: conceptRevision.currentConceptEventId!,
      });
      toast.success(t('features.aiStudio.bible.toast.locked'));
      void queryClient.invalidateQueries({ queryKey: ['series-bible', seriesId] });
    });
  const handleDiscard = () =>
    selected &&
    run('discard', async () => {
      await aiImageDraftsService.discardDraft(seriesId, selected.id);
      setSelectedDraftId(null);
    });

  if (bibleQuery.isLoading) return <Skeleton className='h-96 w-full' />;
  if (!entry) {
    return (
      <EmptyState data-testid='bible-sheet-empty' title={t('features.aiStudio.bible.noEntries')} />
    );
  }

  const ready = selected?.status === 'Ready' || selected?.status === 'Used';

  return (
    <div
      className='grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]'
      data-testid='bible-sheet-studio'
    >
      <Card>
        <CardBody className='flex flex-col gap-3'>
          <Field label={t('features.aiStudio.bible.entry')}>
            <Select
              value={entry.id}
              onChange={(e) => onSelectEntry(e.target.value)}
              data-testid='bible-sheet-entry-select'
            >
              {entries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} · {t(`features.aiStudio.bible.category.${e.category}`)}
                </option>
              ))}
            </Select>
          </Field>
          <div className='flex flex-col gap-1'>
            <span className='text-xs font-medium text-studio-ink'>
              {t('features.aiStudio.bible.description')}
            </span>
            <p className='whitespace-pre-line text-xs text-studio-ink-muted'>{entry.description}</p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className='flex flex-col gap-3'>
          <div
            className='flex min-h-80 items-center justify-center rounded-xl border border-studio-line-soft bg-studio-paper p-3'
            data-testid='bible-sheet-viewer'
          >
            {selected && ready ? (
              <AuthenticatedImage
                src={aiImageDraftsService.getDraftImagePath(seriesId, selected.id)}
                alt={t('features.aiStudio.bible.imageAlt', { name: entry.name })}
                showLoader
                className='max-h-[60vh] w-auto max-w-full rounded-lg object-contain'
              />
            ) : selected && isActiveDraftStatus(selected.status) ? (
              <p className='text-xs text-studio-ink-muted' role='status'>
                {selected.queuePosition
                  ? t('features.aiStudio.viewer.queued', { pos: selected.queuePosition })
                  : t('features.aiStudio.viewer.running')}
              </p>
            ) : selected?.status === 'Failed' ? (
              <p className='text-xs text-rose-700' role='alert'>
                {selected.errorMessage ?? t(`features.aiStudio.draftStatus.Failed`)}
              </p>
            ) : (
              <span className='flex flex-col items-center gap-2 text-xs text-studio-ink-muted'>
                <ImageIcon className='h-6 w-6' aria-hidden='true' />
                {t('features.aiStudio.bible.empty')}
              </span>
            )}
          </div>
          {drafts.length > 0 && (
            <ul
              className='flex gap-2 overflow-x-auto pb-1'
              aria-label={t('features.aiStudio.viewer.filmstrip')}
            >
              {drafts.map((d) => (
                <li key={d.id} className='shrink-0'>
                  <button
                    type='button'
                    onClick={() => setSelectedDraftId(d.id)}
                    aria-pressed={d.id === selected?.id}
                    data-testid={`bible-sheet-draft-${d.id}`}
                    className={cn(
                      'flex h-20 w-20 items-center justify-center overflow-hidden rounded-lg border-2 bg-studio-paper',
                      d.id === selected?.id
                        ? 'border-studio-accent'
                        : 'border-transparent hover:border-studio-accent-border',
                    )}
                  >
                    {d.status === 'Ready' || d.status === 'Used' ? (
                      <AuthenticatedImage
                        src={aiImageDraftsService.getDraftImagePath(seriesId, d.id)}
                        alt={t(`features.aiStudio.draftStatus.${d.status}`)}
                        width={80}
                        height={80}
                        loading='lazy'
                        className='h-full w-full object-cover'
                      />
                    ) : (
                      <span className='px-1 text-center text-xs text-studio-ink-muted'>
                        {t(`features.aiStudio.draftStatus.${d.status}`)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className='flex flex-col gap-3'>
          {locked && (
            <Alert tone='warning' data-testid='bible-sheet-locked'>
              {t('features.aiStudio.bible.locked')}
            </Alert>
          )}
          <Field label={t('features.aiStudio.bible.instruction')}>
            <Textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={t('features.aiStudio.bible.instructionPlaceholder')}
              rows={4}
              maxLength={1000}
              data-testid='bible-sheet-instruction'
            />
          </Field>
          <Button
            variant='ai'
            leadingIcon={<Sparkles className='h-4 w-4' aria-hidden='true' />}
            loading={busy === 'generate'}
            disabled={busy !== null || generating}
            onClick={() => void handleGenerate()}
            data-testid='bible-sheet-generate'
          >
            {t('features.aiStudio.bible.generate')}
          </Button>
          {selected?.status === 'Used' && (
            <Badge tone='success' size='sm'>
              {t('features.aiStudio.bible.usedBadge')}
            </Badge>
          )}
          {conceptRevision && (
            <div className='flex flex-col gap-1'>
              <Button
                variant='success'
                size='sm'
                leadingIcon={<Lock className='h-3.5 w-3.5' aria-hidden='true' />}
                loading={busy === 'lock'}
                disabled={busy !== null}
                onClick={() => void handleLockCanon()}
                data-testid='bible-sheet-lock'
              >
                {t('features.aiStudio.bible.lockCanon')}
              </Button>
              <p className='text-xs text-studio-ink-muted'>
                {t('features.aiStudio.bible.lockHint')}
              </p>
            </div>
          )}
          {selected?.status === 'Ready' && (
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='success'
                size='sm'
                leadingIcon={<CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />}
                loading={busy === 'use'}
                disabled={busy !== null || locked}
                onClick={() => void handleUse()}
                data-testid='bible-sheet-use'
              >
                {t('features.aiStudio.bible.use')}
              </Button>
              <Button
                variant='danger'
                size='sm'
                leadingIcon={<Trash2 className='h-3.5 w-3.5' aria-hidden='true' />}
                loading={busy === 'discard'}
                disabled={busy !== null}
                onClick={() => void handleDiscard()}
                data-testid='bible-sheet-discard'
              >
                {t('features.aiStudio.bible.discard')}
              </Button>
            </div>
          )}
          <p className='text-xs text-studio-ink-muted'>{t('features.aiStudio.bible.note')}</p>
        </CardBody>
      </Card>
    </div>
  );
};
