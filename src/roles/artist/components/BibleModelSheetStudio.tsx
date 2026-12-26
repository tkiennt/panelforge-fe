import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImageIcon, Paintbrush, Trash2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Alert, Button, Card, CardBody, Field, Textarea, Pressable } from '@/shared/ui';
import type { BibleEntryRevisionDto, BibleReviewStatus } from '@/services/bible.service';
import {
  aiImageDraftsService,
  isActiveDraftStatus,
  type AiImageDraftDto,
} from '@/services/aiImageDrafts.service';

const POLL_MS = 3000;

const bibleDraftsKey = (seriesId: string, entryId: string) =>
  ['ai-studio', 'bible-drafts', seriesId, entryId] as const;

function sortDraftsNewestFirst(drafts: AiImageDraftDto[]): AiImageDraftDto[] {
  return [...drafts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type DraftTargetRevision = { kind: 'id'; id: string } | { kind: 'none' } | { kind: 'invalid' };

function parseDraftTargetRevision(
  draft: Pick<AiImageDraftDto, 'bibleRevisionIdsJson'>,
): DraftTargetRevision {
  const raw = draft.bibleRevisionIdsJson?.trim();
  if (!raw) return { kind: 'invalid' };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { kind: 'invalid' };
    if (parsed.length === 0) return { kind: 'none' };
    if (typeof parsed[0] === 'string' && parsed[0].trim()) {
      return { kind: 'id', id: parsed[0].trim() };
    }
    return { kind: 'invalid' };
  } catch {
    return { kind: 'invalid' };
  }
}

function matchesTargetRevision(
  draft: Pick<AiImageDraftDto, 'bibleRevisionIdsJson'>,
  targetRevisionId: string | null,
): boolean {
  const target = targetRevisionId?.trim();
  const parsed = parseDraftTargetRevision(draft);
  if (!target) return parsed.kind === 'none';
  return parsed.kind === 'id' && parsed.id.toLowerCase() === target.toLowerCase();
}

export interface BibleModelSheetStudioProps {
  seriesId: string;
  entryId: string;
  entryName: string;
  entryCategoryLabel?: string;
  entryDescription?: string;
  variantLabel?: string;
  targetRevisionId: string | null;
  expectedVersionNumber?: number | null;
  reviewStatus?: BibleReviewStatus | null;
  isLocked?: boolean;
  blockedReason?: string | null;
  onUsed?: (updated?: BibleEntryRevisionDto) => void | Promise<void>;
}

/**
 * TASK-456.17 – AI vẽ Model Sheet Bible cho Artist trong màn chi tiết mục Bible: tạo nháp từ mô tả
 * của Writer (cộng yêu cầu thêm) và nộp một ảnh làm Concept cho biến thể đang xem; Editor duyệt và khoá Canon sau (BR-06).
 */
export const BibleModelSheetStudio: React.FC<BibleModelSheetStudioProps> = ({
  seriesId,
  entryId,
  entryName,
  entryCategoryLabel,
  entryDescription,
  variantLabel,
  targetRevisionId,
  expectedVersionNumber,
  reviewStatus = null,
  isLocked = false,
  blockedReason = null,
  onUsed,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [instruction, setInstruction] = useState('');
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [submittedDraftId, setSubmittedDraftId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'generate' | 'use' | 'discard' | null>(null);
  const busyRef = useRef(false);

  const draftsQuery = useQuery({
    queryKey: bibleDraftsKey(seriesId, entryId),
    queryFn: () => aiImageDraftsService.listBibleDrafts(seriesId, entryId),
    enabled: Boolean(seriesId && entryId),
    refetchInterval: (query: { state: { data?: AiImageDraftDto[] } }) =>
      query.state.data?.some(
        (d) => matchesTargetRevision(d, targetRevisionId) && isActiveDraftStatus(d.status),
      )
        ? POLL_MS
        : false,
  });

  const drafts = useMemo(
    () =>
      sortDraftsNewestFirst(
        (draftsQuery.data ?? []).filter((d) => matchesTargetRevision(d, targetRevisionId)),
      ),
    [draftsQuery.data, targetRevisionId],
  );

  const selected =
    drafts.find((d) => d.id === selectedDraftId) ??
    (reviewStatus !== 'ReworkRequired' ? drafts.find((d) => d.status === 'Used') : undefined) ??
    drafts[0] ??
    null;
  const generating = drafts.some((d) => isActiveDraftStatus(d.status));
  const unavailableReason = blockedReason || null;
  const isActionDisabled = isLocked || Boolean(unavailableReason);

  useEffect(() => {
    setSelectedDraftId(null);
    setSubmittedDraftId(null);
    setActionError(null);
    setInstruction('');
  }, [entryId, targetRevisionId]);

  useEffect(() => {
    setSubmittedDraftId(null);
  }, [reviewStatus]);

  const refresh = () => {
    if (seriesId && entryId) {
      void queryClient.invalidateQueries({ queryKey: bibleDraftsKey(seriesId, entryId) });
    }
  };

  const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : '');

  const run = async (kind: 'generate' | 'use' | 'discard', action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setActionError(null);
    try {
      await action();
    } catch (e) {
      const msg = errorText(e);
      setActionError(msg || t('features.aiStudio.bible.toast.failed'));
      toast.error(t('features.aiStudio.bible.toast.failed'), msg);
    } finally {
      busyRef.current = false;
      setBusy(null);
      refresh();
    }
  };

  const normalizedTargetRevisionId = targetRevisionId?.trim() || null;

  const handleGenerate = () =>
    !isActionDisabled &&
    run('generate', async () => {
      const created = await aiImageDraftsService.createBibleDraft(seriesId, entryId, {
        instruction,
        ...(normalizedTargetRevisionId ? { targetRevisionId: normalizedTargetRevisionId } : {}),
      });
      setSelectedDraftId(created.id);
      toast.success(t('features.aiStudio.bible.toast.queued'));
    });

  const handleUse = () =>
    selected &&
    !isActionDisabled &&
    matchesTargetRevision(selected, targetRevisionId) &&
    run('use', async () => {
      const updated = await aiImageDraftsService.useBibleDraft(
        seriesId,
        selected.id,
        normalizedTargetRevisionId
          ? {
              targetRevisionId: normalizedTargetRevisionId,
              expectedVersionNumber,
            }
          : {},
      );
      setSubmittedDraftId(selected.id);
      toast.success(t('features.aiStudio.bible.toast.used'));
      void queryClient.invalidateQueries({ queryKey: ['series-bible', seriesId] });
      await onUsed?.(updated);
    });

  const handleDiscard = () =>
    selected &&
    run('discard', async () => {
      await aiImageDraftsService.discardDraft(seriesId, selected.id);
      setSelectedDraftId(null);
    });

  const effectiveStatus =
    selected && submittedDraftId === selected.id && selected.status === 'Ready'
      ? 'Used'
      : selected?.status;
  const ready = effectiveStatus === 'Ready' || effectiveStatus === 'Used';
  const isSubmittedPendingCanon =
    !isLocked && (reviewStatus === 'ConceptSubmitted' || Boolean(submittedDraftId));

  return (
    <div className='flex flex-col gap-4 p-5' data-testid='bible-sheet-studio'>
      <Card className='rounded-none border border-studio-ink bg-studio-paper-pure shadow-none'>
        <CardBody className='flex flex-col gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <span
              className='text-sm font-bold text-studio-ink'
              data-testid='bible-sheet-entry-name'
            >
              {entryName}
            </span>
            {entryCategoryLabel && (
              <span className='text-xs text-studio-ink-muted'>· {entryCategoryLabel}</span>
            )}
            {variantLabel && (
              <span
                className='border border-studio-line px-1.5 py-0.5 text-xs text-studio-ink-muted'
                data-testid='bible-sheet-variant'
              >
                {t('features.aiStudio.bible.variantLabel', { variant: variantLabel })}
              </span>
            )}
          </div>
          {entryDescription?.trim() && (
            <div className='flex flex-col gap-1'>
              <span className='text-xs font-medium text-studio-ink'>
                {t('features.aiStudio.bible.description')}
              </span>
              <p className='whitespace-pre-line text-xs text-studio-ink-muted'>
                {entryDescription}
              </p>
            </div>
          )}
        </CardBody>
      </Card>

      <Card className='rounded-none border border-studio-line bg-studio-paper-pure shadow-none'>
        <CardBody className='flex flex-col gap-3'>
          <div
            className='flex min-h-72 items-center justify-center border border-studio-line-soft bg-studio-hover p-3'
            data-testid='bible-sheet-viewer'
          >
            {selected && ready ? (
              <AuthenticatedImage
                src={aiImageDraftsService.getDraftImagePath(seriesId, selected.id)}
                alt={t('features.aiStudio.bible.imageAlt', { name: entryName })}
                showLoader
                className='max-h-[55vh] w-auto max-w-full object-contain'
              />
            ) : selected && isActiveDraftStatus(selected.status) ? (
              <p className='text-xs text-studio-ink-muted' role='status'>
                {selected.queuePosition
                  ? t('features.aiStudio.viewer.queued', { pos: selected.queuePosition })
                  : t('features.aiStudio.viewer.running')}
              </p>
            ) : selected?.status === 'Failed' ? (
              <p className='text-xs text-studio-danger' role='alert'>
                {selected.errorMessage ?? t('features.aiStudio.draftStatus.Failed')}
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
              {drafts.map((d) => {
                const thumbStatus =
                  submittedDraftId === d.id && d.status === 'Ready' ? 'Used' : d.status;
                return (
                  <li key={d.id} className='shrink-0'>
                    <Pressable
                      type='button'
                      onClick={() => setSelectedDraftId(d.id)}
                      aria-pressed={d.id === selected?.id}
                      data-testid={`bible-sheet-draft-${d.id}`}
                      className={cn(
                        'focus-ring flex h-20 w-20 items-center justify-center overflow-hidden border-2 bg-studio-hover',
                        d.id === selected?.id
                          ? 'border-studio-ink'
                          : 'border-transparent hover:border-studio-line',
                      )}
                    >
                      {thumbStatus === 'Ready' || thumbStatus === 'Used' ? (
                        <AuthenticatedImage
                          src={aiImageDraftsService.getDraftImagePath(seriesId, d.id)}
                          alt={t(`features.aiStudio.draftStatus.${thumbStatus}`)}
                          width={80}
                          height={80}
                          loading='lazy'
                          className='h-full w-full object-cover'
                        />
                      ) : (
                        <span className='px-1 text-center text-xs text-studio-ink-muted'>
                          {t(`features.aiStudio.draftStatus.${thumbStatus}`)}
                        </span>
                      )}
                    </Pressable>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card className='rounded-none border border-studio-line bg-studio-paper-pure shadow-none'>
        <CardBody className='flex flex-col gap-3'>
          {isLocked && (
            <Alert tone='warning' className='rounded-none' data-testid='bible-sheet-locked'>
              {t('features.aiStudio.bible.locked')}
            </Alert>
          )}
          {unavailableReason && (
            <Alert tone='warning' className='rounded-none' data-testid='bible-sheet-blocked'>
              {unavailableReason}
            </Alert>
          )}
          {actionError && (
            <Alert
              tone='danger'
              role='alert'
              className='rounded-none'
              data-testid='bible-sheet-error'
            >
              {actionError}
            </Alert>
          )}
          {isSubmittedPendingCanon && (
            <Alert tone='info' className='rounded-none' data-testid='bible-sheet-pending-canon'>
              {t('features.aiStudio.bible.pendingCanon')}
            </Alert>
          )}
          <Field label={t('features.aiStudio.bible.instruction')}>
            <Textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder={t('features.aiStudio.bible.instructionPlaceholder')}
              rows={3}
              maxLength={1000}
              className='rounded-none'
              data-testid='bible-sheet-instruction'
            />
          </Field>
          <Button
            variant='primary'
            className='min-h-10 rounded-none'
            leadingIcon={<Paintbrush className='h-4 w-4' aria-hidden='true' />}
            loading={busy === 'generate'}
            disabled={busy !== null || generating || isActionDisabled}
            onClick={() => void handleGenerate()}
            data-testid='bible-sheet-generate'
          >
            {t('features.aiStudio.bible.generate')}
          </Button>
          {effectiveStatus === 'Used' && (
            <span
              className='inline-flex items-center gap-1.5 text-xs font-semibold text-studio-ink'
              data-testid='bible-sheet-used-badge'
            >
              <span className='size-2 bg-studio-ink' aria-hidden='true' />
              {t('features.aiStudio.bible.usedBadge')}
            </span>
          )}
          {effectiveStatus === 'Ready' && (
            <div className='flex flex-wrap gap-2'>
              <Button
                variant='secondary'
                size='sm'
                className='min-h-10 rounded-none'
                leadingIcon={<CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />}
                loading={busy === 'use'}
                disabled={busy !== null || isActionDisabled}
                onClick={() => void handleUse()}
                data-testid='bible-sheet-use'
              >
                {t('features.aiStudio.bible.use')}
              </Button>
              <Button
                variant='danger'
                size='sm'
                className='min-h-10 rounded-none'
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

export default BibleModelSheetStudio;
