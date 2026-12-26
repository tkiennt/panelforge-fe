import React, { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { RotateCcw, Sparkles } from 'lucide-react';
import type { PanelDto, StageTaskDto, TaskGridStageDto } from '@/types';
import {
  resolveReworkReasonDisplay,
  type ChangeRequestLayer,
  type StageTaskChangeItemRequest,
  type VisualDeviationDto,
} from '@/types/pipeline';
import { assignmentService, extractError } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { ImageViewerLightbox } from '@/shared/components/image-viewer/ImageViewerLightbox';
import { VisionFindingImages } from '@/shared/features/visual-consistency/VisionFindingImages';
import {
  toDesignSheets,
  withDesignSheets,
} from '@/shared/features/visual-consistency/designSheets';
import type { DraftRegion } from '@/roles/editor/hooks/useStageTaskPageReview';
import {
  ReopenStageTaskForm,
  isReopenConflictError,
  type ReopenRegion,
} from '@/shared/features/collaboration/ReopenStageTaskForm';
import { PanelChangeItemsPicker } from '@/shared/features/collaboration/PanelChangeItemsPicker';
import {
  buildPanelChangeItems,
  getPanelChangeItemsIssue,
  type PanelCommentDraft,
} from '@/shared/features/collaboration/panelChangeItems';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import { ReworkDueField } from '@/shared/features/task-board/ReworkDueField';
import { suggestReworkDue } from '@/shared/lib/handover';
import { dueInputToIso } from '@/shared/lib/taskGridSelection';
import { workStageLabel } from '@/shared/lib/workDisplay';
import {
  Alert,
  Badge,
  Button,
  ChoiceInput,
  Field,
  RangeInput,
  Select,
  StatusBadge,
  Textarea,
} from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { isLetteringStage } from './pageReviewRules';

interface SharedProps {
  chapterId: string;
  /** Các ô của trang đang mở. */
  tasks: StageTaskDto[];
  stages: TaskGridStageDto[];
  panels: PanelDto[];
  onSuccess: (message: string) => void;
  onError: (err: unknown, fallback: string) => void;
}

const layerOf = (stage?: TaskGridStageDto): ChangeRequestLayer =>
  isLetteringStage(stage, stage ? [stage] : null) ? 'Lettering' : 'Artwork';

/** Trạng thái từng công đoạn của trang; ô đã duyệt mở lại được (REV-09). */
export const PageStageList: React.FC<
  SharedProps & {
    pageNumber: number;
    pageImageUrl?: string | null;
    memberNamesMap: Map<string, string>;
    canReopen: boolean;
  }
> = ({
  chapterId,
  tasks,
  stages,
  panels,
  pageNumber,
  pageImageUrl,
  memberNamesMap,
  canReopen,
  onSuccess,
  onError,
}) => {
  const { t } = useTranslation();
  const [reopeningId, setReopeningId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; isConflict: boolean } | null>(null);

  const rows = stages.flatMap((stage) =>
    tasks
      .filter((task) => task.pipelineStageId === stage.id && task.status !== 'Cancelled')
      .map((task) => ({ stage, task })),
  );
  if (rows.length === 0) return null;

  const reopen = async (
    task: StageTaskDto,
    stage: TaskGridStageDto,
    reason: string,
    panelIds: string[],
    regions: ReopenRegion[],
  ) => {
    setBusy(true);
    setError(null);
    const layer = layerOf(stage);
    const items: StageTaskChangeItemRequest[] = regions.map((r) => ({
      panelId: r.panelId,
      layer,
      comment: reason,
      region: r.box,
    }));
    try {
      await assignmentService.reopenStageTask(
        chapterId,
        task.id,
        reason,
        panelIds.length > 0 ? panelIds : undefined,
        items.length > 0 ? items : undefined,
      );
      setReopeningId(null);
      onSuccess(t('review.chapterReview.toast.cellReopenedDesc'));
    } catch (err) {
      setError({
        message: extractError(err, t('review.chapterReview.toast.returnErrorDesc')),
        isConflict: isReopenConflictError(err),
      });
      // 409 cũng có thể do ô vừa đổi trạng thái: tải lại lưới
      onError(err, t('review.chapterReview.toast.returnErrorDesc'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className='space-y-1' data-testid='page-stage-list'>
      <h3 className='text-xs font-semibold text-studio-ink-muted'>
        {t('review.chapterReview.gate2GridTitle', { page: pageNumber })}
      </h3>
      <ul className='divide-y divide-studio-line-soft'>
        {rows.map(({ stage, task }) => {
          const reason = resolveReworkReasonDisplay(task);
          return (
            <li
              key={task.id}
              className='space-y-1 py-2 text-xs'
              data-testid={`stage-row-${task.id}`}
            >
              <div className='flex flex-wrap items-center gap-2'>
                <span className='min-w-0 flex-1'>
                  <span className='font-semibold text-studio-ink'>
                    {workStageLabel(stage.name)}
                  </span>
                  <span className='text-studio-ink-subtle'>
                    {' · '}
                    {task.assigneeUserId
                      ? (memberNamesMap.get(task.assigneeUserId) ??
                        t('review.chapterReview.defaultAssignee'))
                      : t('review.chapterReview.unassigned')}
                  </span>
                </span>
                {task.isInputOutdated && (
                  <Badge tone='warning' size='sm'>
                    {t('review.chapterReview.inputOutdatedBadge')}
                  </Badge>
                )}
                <StatusBadge kind='assignment' status={task.status} size='sm' />
                {canReopen && task.status === 'Approved' && !task.isInputOutdated && (
                  <Button
                    size='sm'
                    variant='ghost'
                    disabled={busy}
                    aria-expanded={reopeningId === task.id}
                    aria-label={`${t('review.reopenForm.openBtn')} ${workStageLabel(stage.name)}`}
                    onClick={() => {
                      setError(null);
                      setReopeningId(reopeningId === task.id ? null : task.id);
                    }}
                    data-testid={`reopen-stage-${task.id}`}
                  >
                    <RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />
                    {t('review.reopenForm.openBtn')}
                  </Button>
                )}
              </div>
              {reason && (
                <p className='text-studio-ink-muted'>
                  {reason.kind === 'reopen' && (
                    <span className='font-semibold'>
                      {t('review.chapterReview.reopenReasonPrefix')}{' '}
                    </span>
                  )}
                  {reason.text}
                </p>
              )}
              {reopeningId === task.id && (
                <ReopenStageTaskForm
                  panels={panels}
                  busy={busy}
                  errorMessage={error?.message}
                  isGate3Conflict={error?.isConflict}
                  pageImageUrl={pageImageUrl}
                  onCancel={() => setReopeningId(null)}
                  onConfirm={(text, panelIds, regions) =>
                    reopen(task, stage, text, panelIds, regions)
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/** Chạy kiểm tra kịch bản và nét vẽ của cả chương, kèm số khớp/lệch theo ngưỡng (BR-21). */
export const ConsistencyChecks: React.FC<{
  chapterId: string;
  /** Có thì tải Series Bible để hiện character sheet đúng phiên bản Vision đã chấm. */
  seriesId?: string;
  canRun: boolean;
  onOpenPage?: (pageNumber: number) => void;
  onSuccess: SharedProps['onSuccess'];
  onError: SharedProps['onError'];
}> = ({ chapterId, seriesId, canRun, onOpenPage, onSuccess, onError }) => {
  const { t } = useTranslation();
  const [threshold, setThreshold] = useState(0.75);
  const [busy, setBusy] = useState<'script' | 'visual' | null>(null);
  const [preview, setPreview] = useState<{ imageUrl: string; title: string } | null>(null);

  const { data: report, isError } = useQuery({
    queryKey: ['visual-consistency', chapterId, threshold],
    queryFn: () => assignmentService.getVisualConsistencyReport(chapterId, threshold),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });
  const openDeviations = useMemo(
    () =>
      (report?.deviations ?? []).filter(
        (d) => d.isDeviation && [...OPEN_FINDING_STATUSES, 'Stale'].includes(String(d.status)),
      ),
    [report],
  );
  const bibleQuery = useQuery({
    queryKey: ['series', seriesId, 'bible'],
    queryFn: () => bibleService.getSeriesBible(seriesId!),
    enabled: Boolean(seriesId) && openDeviations.length > 0,
    retry: false,
  });
  const deviations = useMemo(() => {
    const designs = toDesignSheets(bibleQuery.data?.entries);
    return designs.length === 0 ? openDeviations : withDesignSheets(openDeviations, designs);
  }, [openDeviations, bibleQuery.data?.entries]);

  const runScript = async () => {
    setBusy('script');
    try {
      const res = await assignmentService.runConsistencyCheck(chapterId);
      onSuccess(
        t('review.chapterReview.toast.consistencyDoneDesc', {
          newCount: res.newCount,
          openCount: res.openCount,
        }),
      );
    } catch (err) {
      onError(err, t('review.chapterReview.toast.consistencyErrorDesc'));
    } finally {
      setBusy(null);
    }
  };

  const runVisual = async () => {
    setBusy('visual');
    try {
      await assignmentService.runVisualConsistencyCheck(chapterId, threshold);
      onSuccess(
        t('review.chapterReview.toast.visualDoneDesc', { threshold: Math.round(threshold * 100) }),
      );
    } catch (err) {
      onError(err, t('review.chapterReview.toast.visualErrorDesc'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className='space-y-2 pb-2' data-testid='consistency-checks'>
      {canRun && (
        <>
          <div className='flex flex-wrap gap-2'>
            <Button
              size='sm'
              variant='ai'
              loading={busy === 'visual'}
              disabled={busy !== null}
              onClick={() => void runVisual()}
              data-testid='run-visual-check'
            >
              <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
              {t('production.review.tools.runVisual')}
            </Button>
            <Button
              size='sm'
              variant='secondary'
              loading={busy === 'script'}
              disabled={busy !== null}
              onClick={() => void runScript()}
              data-testid='run-script-check'
            >
              {t('production.review.tools.runScript')}
            </Button>
          </div>
          <label className='flex items-center gap-2 text-xs text-studio-ink-muted'>
            <span className='shrink-0'>{t('review.chapterReview.aiThresholdLabel')}</span>
            <RangeInput
              min={0.5}
              max={0.95}
              step={0.05}
              value={threshold}
              disabled={busy !== null}
              onChange={(e) => setThreshold(Number(e.target.value))}
              aria-valuetext={`${Math.round(threshold * 100)}%`}
              className='min-w-0 flex-1'
            />
            <span className='font-mono tabular-nums'>{Math.round(threshold * 100)}%</span>
          </label>
        </>
      )}
      {isError ? (
        <Alert tone='danger'>{t('production.review.tools.visualError')}</Alert>
      ) : (
        report && (
          <p className='text-xs text-studio-ink-muted' data-testid='visual-summary'>
            {t('production.review.tools.visualSummary', {
              total: report.totalEvaluated,
              passed: report.passedCount,
              deviated: report.deviationCount,
            })}
          </p>
        )
      )}
      {deviations.length > 0 && (
        <ul className='space-y-1' data-testid='visual-deviations'>
          {deviations.map((d) => {
            const place =
              d.pageNumber != null
                ? t('review.chapterReview.panelLabel', {
                    page: d.pageNumber,
                    panel: d.panelNumber ?? '?',
                  })
                : null;
            return (
              <li
                key={d.findingId}
                className='flex flex-wrap items-center gap-x-2 text-xs'
                data-testid={`visual-deviation-${d.findingId}`}
              >
                {place && onOpenPage ? (
                  <Button size='sm' variant='ghost' onClick={() => onOpenPage(d.pageNumber!)}>
                    {place}
                  </Button>
                ) : (
                  place
                )}
                <span className='text-studio-ink'>{d.characterName}</span>
                <span className='font-mono tabular-nums text-studio-danger'>
                  {Math.round(d.similarityScore * 100)}%
                </span>
                {String(d.status) === 'Stale' && (
                  <Badge tone='warning' size='sm'>
                    {t('review.chapterReview.staleVisualBadge')}
                  </Badge>
                )}
                <DeviationImages finding={d} onPreview={setPreview} />
              </li>
            );
          })}
        </ul>
      )}
      <ImageViewerLightbox
        isOpen={preview !== null}
        onClose={() => setPreview(null)}
        showCaptions
        slides={
          preview ? [{ src: preview.imageUrl, title: preview.title, alt: preview.title }] : []
        }
      />
    </div>
  );
};

/** Ảnh character sheet và ảnh đã chấm của một độ lệch; chỉ lấy link ảnh khi mở. */
const DeviationImages: React.FC<{
  finding: VisualDeviationDto;
  onPreview: (preview: { imageUrl: string; title: string }) => void;
}> = ({ finding, onPreview }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <details
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
      className='basis-full space-y-2'
    >
      <summary className='focus-ring w-fit cursor-pointer text-xs font-semibold text-studio-ink-muted hover:text-studio-ink max-md:min-h-10'>
        {t('production.review.tools.showImages')}
      </summary>
      <VisionFindingImages
        finding={finding}
        enabled={isOpen}
        sheetLabel={t('review.artworkReview.checks.sheet')}
        artworkLabel={t('review.artworkReview.checks.oldArtwork')}
        onPreview={onPreview}
      />
    </details>
  );
};

const CHECKLIST = ['script', 'bible', 'readingOrder', 'artQuality', 'spelling'] as const;
type ChecklistId = (typeof CHECKLIST)[number];

const checklistKey = (chapterId: string) => `pf_review_checklist_${chapterId}`;

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};

/** Danh sách tự kiểm của người duyệt, lưu trên máy theo chương. */
export const ReviewChecklist: React.FC<{ chapterId: string }> = ({ chapterId }) => {
  const { t } = useTranslation();
  const [checked, setChecked] = useState(() =>
    readJson<Partial<Record<ChecklistId, boolean>>>(checklistKey(chapterId), {}),
  );
  const toggle = (id: ChecklistId) => {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    localStorage.setItem(checklistKey(chapterId), JSON.stringify(next));
  };
  const done = CHECKLIST.filter((id) => checked[id]).length;

  return (
    <details
      className='border-t border-studio-line-soft pt-2 text-xs'
      data-testid='review-checklist'
    >
      <summary className='cursor-pointer font-semibold text-studio-ink-muted hover:text-studio-ink'>
        {t('production.review.tools.checklistTitle', { done, total: CHECKLIST.length })}
      </summary>
      <div className='mt-2 space-y-1.5'>
        {CHECKLIST.map((id) => (
          <label key={id} className='flex cursor-pointer items-start gap-2 text-studio-ink'>
            <ChoiceInput
              type='checkbox'
              checked={Boolean(checked[id])}
              onChange={() => toggle(id)}
              className='mt-0.5 size-3.5'
            />
            <span>{t(`review.chapterReview.checklistItems.${id}`)}</span>
          </label>
        ))}
        <p className='text-studio-ink-subtle'>{t('production.review.tools.checklistHint')}</p>
      </div>
    </details>
  );
};

interface ReturnDraft {
  items: PanelCommentDraft[];
  summary: string;
}
const EMPTY_DRAFT: ReturnDraft = { items: [], summary: '' };
// Kèm lượt nộp để nháp cũ không hiện lại ở bài nộp sau
const returnDraftKey = (task: StageTaskDto) =>
  `pf_return_draft_${task.id}_${task.attemptCount ?? 0}`;
const hasContent = (d: ReturnDraft) => d.items.length > 0 || d.summary.trim() !== '';

/** Trả một ô đang chờ duyệt do người duyệt chọn, nhận xét riêng từng khung (Q35 / BR-39). */
export const ReturnTaskForm: React.FC<
  SharedProps & {
    currentUserId?: string | null;
    regions: DraftRegion[];
    /** Khung có vùng khoanh vừa gửi kèm: form chính bỏ chọn để không gửi trùng. */
    onRegionsSent: (panelIds: string[]) => void;
    onDirtyChange?: (dirty: boolean) => void;
  }
> = ({
  chapterId,
  tasks,
  stages,
  panels,
  currentUserId,
  regions,
  onRegionsSent,
  onDirtyChange,
  onSuccess,
  onError,
}) => {
  const { t } = useTranslation();
  const returnable = tasks.filter(
    (task) =>
      (task.status === 'Submitted' || task.status === 'UnderReview') &&
      (!currentUserId || task.assigneeUserId !== currentUserId) &&
      (!task.reviewerUserId || task.reviewerUserId === currentUserId),
  );
  const [taskId, setTaskId] = useState('');
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [due, setDue] = useState(() => suggestReworkDue(new Date()));
  const [busy, setBusy] = useState(false);

  const target = returnable.find((task) => task.id === taskId);
  const dirty = Boolean(target) && hasContent(draft);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  if (returnable.length === 0) return null;

  const stageOf = (task: StageTaskDto) => stages.find((s) => s.id === task.pipelineStageId);
  const selectTask = (id: string) => {
    const next = returnable.find((task) => task.id === id);
    setTaskId(id);
    setDraft(next ? readJson(returnDraftKey(next), EMPTY_DRAFT) : EMPTY_DRAFT);
  };
  const updateDraft = (patch: Partial<ReturnDraft>) => {
    if (!target) return;
    const next = { ...draft, ...patch };
    setDraft(next);
    if (hasContent(next)) localStorage.setItem(returnDraftKey(target), JSON.stringify(next));
    else localStorage.removeItem(returnDraftKey(target));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || busy || getPanelChangeItemsIssue(draft.items)) return;
    setBusy(true);
    const items = buildPanelChangeItems(draft.items, layerOf(stageOf(target))).flatMap((item) => {
      const own = regions.filter((r) => r.panelId === item.panelId);
      return own.length > 0 ? own.map((r) => ({ ...item, region: r.box })) : [item];
    });
    try {
      await assignmentService.requestStageTaskChanges(chapterId, target.id, {
        items,
        comment: draft.summary.trim() || null,
        reworkDueDate: dueInputToIso(due),
      });
      localStorage.removeItem(returnDraftKey(target));
      onRegionsSent([...new Set(items.filter((i) => i.region).map((i) => i.panelId))]);
      setTaskId('');
      setDraft(EMPTY_DRAFT);
      onSuccess(t('production.review.tools.returnSuccess'));
    } catch (err) {
      onError(err, t('review.chapterReview.toast.returnErrorDesc'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className='space-y-2 border-t border-studio-line-soft pt-2'
      data-testid='return-task-form'
    >
      <Field
        label={t('production.review.tools.returnTitle')}
        hint={t('production.review.tools.returnHint')}
      >
        <Select
          value={target?.id ?? ''}
          disabled={busy}
          onChange={(e) => selectTask(e.target.value)}
        >
          <option value=''>{t('production.review.tools.returnPlaceholder')}</option>
          {returnable.map((task) => (
            <option key={task.id} value={task.id}>
              {workStageLabel(stageOf(task)?.name ?? '')}
            </option>
          ))}
        </Select>
      </Field>
      {target && (
        <>
          <PanelChangeItemsPicker
            panels={panels}
            value={draft.items}
            onChange={(items) => updateDraft({ items })}
            disabled={busy}
            testIdPrefix='return-items'
          />
          <Field label={t('review.changeItemsPicker.summaryLabel')}>
            <Textarea
              rows={2}
              value={draft.summary}
              disabled={busy}
              onChange={(e) => updateDraft({ summary: e.target.value })}
            />
          </Field>
          <ReworkDueField value={due} onChange={setDue} disabled={busy} testId='return-due' />
          <Button
            type='submit'
            size='sm'
            className='w-full'
            loading={busy}
            disabled={getPanelChangeItemsIssue(draft.items) !== null}
          >
            {t('production.review.tools.returnSubmit')}
          </Button>
        </>
      )}
    </form>
  );
};
