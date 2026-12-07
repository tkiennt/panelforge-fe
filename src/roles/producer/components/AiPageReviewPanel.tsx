import React, { useMemo, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, CheckCircle2, ImageIcon, Undo2, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/format';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Badge, Button, Field, Skeleton, Tabs, Textarea, type SurfaceTone } from '@/shared/ui';
import { AiChapterSteps, aiChapterStepStatuses } from '@/shared/features/ai-agents/AiChapterSteps';
import { panelService } from '@/services/panel.service';
import { chapterService } from '@/services/chapter.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import { elementService } from '@/services/element.service';
import { buildPageComposite, selectDrawableElements } from '@/shared/utils/compositePageRenderer';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { textStyleOf } from '@/roles/letterer/lib/translationCells';
import { aiSubmissionKey } from '@/roles/editor/views/ai-studio/aiStudioModel';
import {
  aiImageDraftsService,
  type AiImageDraftDto,
  type AiPageReviewDecision,
  type AiPageState,
  type AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';

export const AI_PAGE_STATE_TONE: Record<AiPageState, SurfaceTone> = {
  Empty: 'neutral',
  InProgress: 'info',
  AwaitingReview: 'warning',
  ChangesRequested: 'danger',
  Approved: 'success',
};

export const aiReviewKey = (chapterId: string) => ['ai-review', chapterId] as const;

/** Ảnh chính hiện hành của panel = nháp Used chốt gần nhất. */
export const currentMainImage = (drafts: AiImageDraftDto[] | undefined): AiImageDraftDto | null =>
  (drafts ?? [])
    .filter((d) => d.status === 'Used')
    .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0] ?? null;

export interface AiPageReviewPanelProps {
  seriesId: string;
  chapterId: string;
  chapterStarted?: boolean;
}

/**
 * Q45 / Plan 19 §2.6: hàng chờ duyệt ảnh AI theo trang của một chương. Producer xem ảnh chính của từng panel rồi Duyệt hoặc Trả sửa
 * (kèm lý do). Server chặn tự duyệt (BR-06) và trang còn panel chưa có ảnh; màn chỉ hiện lỗi server trả.
 */
export const AiPageReviewPanel: React.FC<AiPageReviewPanelProps> = ({
  seriesId,
  chapterId,
  chapterStarted = true,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  // Ô lý do chỉ mở khi Producer bấm "Trả sửa", để màn duyệt mặc định chỉ có ảnh trang và nút Duyệt.
  const [returning, setReturning] = useState(false);
  // Plan 19 §6.7: Producer xem trang theo bản gốc hoặc từng bản dịch Editor làm trước khi nộp. '' = bản gốc.
  const [viewLang, setViewLang] = useState('');

  const editionsQuery = useQuery({
    queryKey: ['chapter-editions', chapterId],
    queryFn: () => chapterEditionService.getChapterEditions(chapterId),
    select: (editions) => editions.filter((e) => e.isOpened === true),
  });
  const openedEditions = editionsQuery.data ?? [];
  const translationQuery = useQuery({
    queryKey: ['ai-review', 'translation', chapterId, viewLang],
    queryFn: () => chapterEditionService.getTranslationWorkspace(chapterId, viewLang),
    enabled: !!viewLang,
  });

  const reviewQuery = useQuery({
    queryKey: aiReviewKey(chapterId),
    queryFn: () => aiImageDraftsService.getChapterAiReview(chapterId),
  });
  const pages = useMemo(() => reviewQuery.data ?? [], [reviewQuery.data]);
  const page: AiPageReviewStateDto | null =
    pages.find((p) => p.pageId === selectedPageId) ??
    pages.find((p) => p.state === 'AwaitingReview') ??
    pages[0] ??
    null;

  const panelsQuery = useQuery({
    queryKey: ['ai-studio', 'panels', page?.pageId],
    queryFn: () => panelService.getPanelsByPage(page!.pageId),
    enabled: !!page,
  });
  const panels = useMemo(
    () =>
      [...(panelsQuery.data ?? [])].sort(
        (a, b) => a.readingOrder - b.readingOrder || a.panelNumber - b.panelNumber,
      ),
    [panelsQuery.data],
  );
  // Plan 19 §6.4: Producer duyệt trang hoàn chỉnh (ảnh chốt + lớp chữ), không chỉ từng ảnh panel
  const compositeQuery = useQuery({
    queryKey: [
      'ai-review',
      'composite',
      chapterId,
      page?.pageId,
      page?.lastChosenAt ?? null,
      viewLang,
      translationQuery.dataUpdatedAt,
    ],
    queryFn: async () => {
      const [artworks, snapshot] = await Promise.all([
        artworkService.getArtworks(chapterId, page!.pageId),
        elementService.getPageSnapshot(page!.pageId),
      ]);
      const translated = viewLang
        ? translationQuery.data?.pages.find((p) => p.pageId === page!.pageId)
        : undefined;
      // Bản dịch: giữ lớp ảnh, thay lớp chữ gốc bằng lớp bản dịch (đúng như người đọc ngôn ngữ đó thấy).
      const elements = translated
        ? [
            ...selectDrawableElements(snapshot.elements ?? []),
            ...translated.elements.map((el) => ({
              elementId: el.elementId,
              elementType: el.elementType,
              zIndex: el.zIndex,
              x: el.x,
              y: el.y,
              width: el.width,
              height: el.height,
              rotation: el.rotation,
              content: el.text ?? '',
              style: textStyleOf(el.style),
              isRemoved: false,
            })),
          ]
        : (snapshot.elements ?? []);
      return buildPageComposite({
        panels,
        artworks,
        elements,
        drawText: true,
        textLang: viewLang || null,
        getAccessUrl: async (assetReferenceId) =>
          resolveArtworkUrl(
            (await artworkService.getArtworkAccessLink(chapterId, assetReferenceId)).url,
          ),
      });
    },
    enabled: !!page && panels.length > 0 && (!viewLang || translationQuery.isSuccess),
  });

  const draftQueries = useQueries({
    queries: panels.map((p) => ({
      queryKey: ['ai-studio', 'drafts', seriesId, p.id],
      queryFn: () => aiImageDraftsService.listPanelDrafts(seriesId, p.id),
    })),
  });

  const submissionQuery = useQuery({
    queryKey: aiSubmissionKey(chapterId),
    queryFn: () => aiImageDraftsService.getAiSubmission(chapterId),
  });
  const submitted = !!submissionQuery.data && submissionQuery.data.state !== 'Editing';

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: aiReviewKey(chapterId) });
    void queryClient.invalidateQueries({ queryKey: aiSubmissionKey(chapterId) });
    void queryClient.invalidateQueries({ queryKey: ['ai-progress', seriesId] });
  };

  // Quyết định 6: duyệt nốt các trang còn chờ rồi duyệt chương (Gate 3); bàn giao vẫn là bước riêng.
  const approveAllMutation = useMutation({
    mutationFn: async () => {
      await aiImageDraftsService.approveAllAiPages(chapterId);
      const approved = await chapterService.approveChapter(chapterId);
      // Plan 19 §6.7: bản dịch nộp cùng chương được nghiệm thu luôn khi Producer duyệt cả chương.
      const editions = await chapterEditionService.getChapterEditions(chapterId);
      for (const e of editions.filter((x) => x.isOpened && x.status === 'EditorApproved'))
        await chapterEditionService.approveEdition(chapterId, e.languageCode);
      return approved;
    },
    onSuccess: () => toast.success(t('features.aiStudio.review.approvedAllToast')),
    onError: (e) =>
      toast.error(
        t('features.aiStudio.review.approveAllFailed'),
        e instanceof Error ? e.message : undefined,
      ),
    onSettled: () => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: ['chapters'] });
      void queryClient.invalidateQueries({ queryKey: ['chapter-editions', chapterId] });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (decision: AiPageReviewDecision) =>
      aiImageDraftsService.reviewAiPage(chapterId, page!.pageId, {
        decision,
        note: note.trim() || null,
      }),
    onSuccess: (updated) => {
      setNote('');
      setReturning(false);
      toast.success(
        updated.state === 'Approved'
          ? t('features.aiStudio.review.approvedToast', { page: updated.pageNumber })
          : t('features.aiStudio.review.returnedToast', { page: updated.pageNumber }),
      );
      refresh();
    },
    onError: (e) =>
      toast.error(t('features.aiStudio.review.failed'), e instanceof Error ? e.message : undefined),
  });

  if (reviewQuery.isLoading) return <Skeleton className='h-48 w-full' />;
  if (pages.length === 0)
    return <p className='text-xs text-studio-ink-muted'>{t('features.aiStudio.editor.noPages')}</p>;

  const canApproveAll =
    submissionQuery.data?.state === 'Submitted' &&
    pages.every((p) => p.state === 'AwaitingReview' || p.state === 'Approved');
  const canDecide =
    submitted &&
    (page?.state === 'AwaitingReview' ||
      page?.state === 'ChangesRequested' ||
      page?.state === 'Approved');

  const panelGrid = (
    <ul
      className='grid grid-cols-2 gap-2 lg:grid-cols-3'
      aria-label={t('features.aiStudio.review.imagesLabel')}
    >
      {panels.map((panel, i) => {
        const main = currentMainImage(draftQueries[i]?.data);
        return (
          <li
            key={panel.id}
            className='flex flex-col gap-1 rounded-lg border border-studio-line-soft bg-studio-paper p-2'
          >
            <span className='text-xs font-semibold text-studio-ink'>
              {t('features.aiStudio.panels.panelLabel', { num: panel.panelNumber })}
            </span>
            {main ? (
              <AuthenticatedImage
                src={aiImageDraftsService.getDraftImagePath(seriesId, main.id)}
                alt={t('features.aiStudio.viewer.imageAlt', { panel: panel.panelNumber })}
                width={240}
                height={240}
                loading='lazy'
                showLoader
                className='aspect-square w-full rounded object-contain'
              />
            ) : (
              <span className='flex aspect-square items-center justify-center gap-1 text-xs text-studio-ink-muted'>
                <ImageIcon className='h-3.5 w-3.5' aria-hidden='true' />
                {t('features.aiStudio.state.empty')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className='flex flex-col gap-3'>
      {submissionQuery.data && (
        <AiChapterSteps
          statuses={aiChapterStepStatuses(submissionQuery.data.state, pages, chapterStarted)}
          showTranslate={openedEditions.length > 0}
          data-testid={submitted ? 'ai-review-steps' : 'ai-review-not-submitted'}
          hint={
            !submitted
              ? t('features.aiStudio.review.notSubmitted')
              : t('features.aiStudio.review.submittedHint', {
                  at: submissionQuery.data.submittedAt
                    ? formatDateTime(submissionQuery.data.submittedAt)
                    : '',
                })
          }
          actions={
            submitted ? (
              <Button
                variant='success'
                size='sm'
                leadingIcon={<CheckCheck className='h-3.5 w-3.5' aria-hidden='true' />}
                disabled={!canApproveAll || reviewMutation.isPending}
                loading={approveAllMutation.isPending}
                onClick={() => approveAllMutation.mutate()}
                data-testid='ai-review-approve-all'
              >
                {t('features.aiStudio.review.approveAll')}
              </Button>
            ) : undefined
          }
        />
      )}
      <div className='grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]' data-testid='ai-page-review'>
        <ul className='flex flex-col gap-1' aria-label={t('features.aiStudio.review.pagesLabel')}>
          {pages.map((p) => (
            <li key={p.pageId}>
              <button
                type='button'
                onClick={() => {
                  setSelectedPageId(p.pageId);
                  setReturning(false);
                  setNote('');
                }}
                aria-current={p.pageId === page?.pageId ? 'true' : undefined}
                data-testid={`ai-review-page-${p.pageNumber}`}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs',
                  p.pageId === page?.pageId
                    ? 'border-studio-accent-border bg-studio-accent-soft text-studio-ink'
                    : 'border-transparent hover:bg-studio-hover',
                )}
              >
                <span className='font-semibold text-studio-ink'>
                  {t('features.aiStudio.editor.pageOption', { num: p.pageNumber })}
                  <span className='ml-1 font-normal text-studio-ink-muted'>
                    {p.panelsChosen}/{p.panelsTotal}
                  </span>
                </span>
                <Badge tone={AI_PAGE_STATE_TONE[p.state]} size='sm'>
                  {t(`features.aiStudio.pageState.${p.state}`)}
                </Badge>
              </button>
            </li>
          ))}
        </ul>

        {page && (
          <div className='flex flex-col gap-3'>
            {openedEditions.length > 0 && (
              <Tabs
                aria-label={t('features.aiStudio.review.langLabel')}
                value={viewLang}
                onChange={setViewLang}
                data-testid='ai-review-lang'
                items={[
                  {
                    id: '',
                    label: t('features.aiStudio.review.langOriginal'),
                    testId: 'ai-review-lang-original',
                  },
                  ...openedEditions.map((e) => ({
                    id: e.languageCode,
                    label: e.languageCode.toUpperCase(),
                    count: t(`features.aiStudio.review.editionState.${e.status}`),
                    testId: `ai-review-lang-${e.languageCode}`,
                  })),
                ]}
              />
            )}
            <figure className='flex flex-col gap-1' data-testid='ai-review-composite'>
              <figcaption className='text-xs font-semibold text-studio-ink'>
                {viewLang
                  ? t('features.aiStudio.review.compositeLabelLang', {
                      lang: viewLang.toUpperCase(),
                    })
                  : t('features.aiStudio.review.compositeLabel')}
              </figcaption>
              {compositeQuery.isLoading || translationQuery.isLoading ? (
                <Skeleton className='aspect-[2/3] w-full max-w-md' />
              ) : compositeQuery.data?.dataUrl ? (
                <img
                  src={compositeQuery.data.dataUrl}
                  alt={t('features.aiStudio.review.compositeAlt', { page: page.pageNumber })}
                  width={600}
                  height={900}
                  className='h-auto w-full max-w-md rounded-lg border border-studio-line-soft'
                />
              ) : (
                <p className='text-xs text-studio-ink-muted'>
                  {t('features.aiStudio.review.compositeEmpty')}
                </p>
              )}
            </figure>
            {compositeQuery.data?.dataUrl ? (
              <details className='text-xs' data-testid='ai-review-panels-toggle'>
                <summary className='cursor-pointer font-semibold text-studio-ink-muted'>
                  {t('features.aiStudio.review.showPanels', { count: panels.length })}
                </summary>
                <div className='mt-2'>{panelGrid}</div>
              </details>
            ) : (
              panelGrid
            )}

            {page.latestReview && (
              <p className='text-xs text-studio-ink-muted' data-testid='ai-review-latest'>
                {t(`features.aiStudio.review.latest.${page.latestReview.decision}`, {
                  at: formatDateTime(page.latestReview.createdAt),
                })}
                {page.latestReview.note ? ` · ${page.latestReview.note}` : ''}
              </p>
            )}

            {returning ? (
              <div className='flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50/60 p-3 dark:border-rose-900 dark:bg-rose-950/30'>
                <Field label={t('features.aiStudio.review.noteLabel')}>
                  <Textarea
                    rows={2}
                    value={note}
                    maxLength={2000}
                    autoFocus
                    placeholder={t('features.aiStudio.review.notePlaceholder')}
                    onChange={(e) => setNote(e.target.value)}
                    data-testid='ai-review-note'
                  />
                </Field>
                <div className='flex flex-wrap gap-2'>
                  <Button
                    variant='danger'
                    size='sm'
                    leadingIcon={<Undo2 className='h-3.5 w-3.5' aria-hidden='true' />}
                    disabled={!canDecide || !note.trim() || reviewMutation.isPending}
                    loading={reviewMutation.isPending}
                    onClick={() => reviewMutation.mutate('ChangesRequested')}
                    data-testid='ai-review-return'
                  >
                    {t('features.aiStudio.review.sendReturn')}
                  </Button>
                  <Button
                    variant='ghost'
                    size='sm'
                    leadingIcon={<X className='h-3.5 w-3.5' aria-hidden='true' />}
                    onClick={() => setReturning(false)}
                    data-testid='ai-review-return-cancel'
                  >
                    {t('common.actions.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className='flex flex-wrap gap-2'>
                <Button
                  variant='success'
                  size='sm'
                  leadingIcon={<CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />}
                  disabled={
                    !submitted || page.state !== 'AwaitingReview' || reviewMutation.isPending
                  }
                  loading={reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate('Approved')}
                  data-testid='ai-review-approve'
                >
                  {t('features.aiStudio.review.approve')}
                </Button>
                <Button
                  variant='secondary'
                  size='sm'
                  leadingIcon={<Undo2 className='h-3.5 w-3.5' aria-hidden='true' />}
                  disabled={!canDecide || reviewMutation.isPending}
                  onClick={() => setReturning(true)}
                  data-testid='ai-review-return-open'
                >
                  {t('features.aiStudio.review.requestChanges')}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
