import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ImageIcon, Loader2, Sparkles, XCircle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { useToast } from '@/shared/context/ToastContext';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import {
  Alert,
  Badge,
  Card,
  CardBody,
  ConfirmDialog,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Skeleton,
  Tabs,
} from '@/shared/ui';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import {
  AiImageApiError,
  aiImageDraftsService,
  isActiveDraftStatus,
  type AiImageDraftDto,
} from '@/services/aiImageDrafts.service';
import { AiStudioPanelList } from './AiStudioPanelList';
import { AiChapterSubmissionBar } from './AiChapterSubmissionBar';
import { AiStudioInspector } from './AiStudioInspector';
import { BibleModelSheetStudio } from './BibleModelSheetStudio';
import { AiVersionGraphModal } from '@/shared/features/ai-agents/AiVersionGraphModal';
import type { ImageConsistencyResultDto } from '@/types/pipeline';
import {
  aiSubmissionKey,
  chosenCount,
  panelStateOf,
  scriptRowsForPanel,
  sortDraftsNewestFirst,
  type AiPanelState,
} from './aiStudioModel';

const POLL_MS = 3000;

const draftsKey = (seriesId: string, panelId: string) =>
  ['ai-studio', 'drafts', seriesId, panelId] as const;

/**
 * Q45 / Plan 19 – AI Studio của Editor: chọn chương → trang → panel, sinh ảnh thuần (không chữ) theo kịch bản,
 * xem các nháp và chốt một ảnh làm ảnh chính của panel (BR-11 khoá chương ở server). Producer duyệt ở bước sau.
 */
export const EditorAiStudioView: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { seriesId = '' } = useParams<{ workspaceId: string; seriesId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const chapterParam = searchParams.get('chapter');
  const pageParam = searchParams.get('page');
  const panelParam = searchParams.get('panel');
  const tab = searchParams.get('tab') === 'bible' ? 'bible' : 'panels';

  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AiImageDraftDto | null>(null);
  const [busy, setBusy] = useState<'generate' | 'use' | 'discard' | 'preview' | null>(null);
  const [outdatedDraft, setOutdatedDraft] = useState<AiImageDraftDto | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [consistency, setConsistency] = useState<{
    draftId: string;
    result: ImageConsistencyResultDto;
  } | null>(null);

  const updateParams = useCallback(
    (next: {
      chapter?: string | null;
      page?: string | null;
      panel?: string | null;
      tab?: string | null;
      entry?: string | null;
    }) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(next)) {
            if (value) params.set(key, value);
            else params.delete(key);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: !!seriesId,
  });
  const adminOff = seriesQuery.data?.aiImageDisabledByAdmin === true;
  const aiOn =
    !adminOff && seriesQuery.data?.aiImageLevel != null && seriesQuery.data.aiImageLevel !== 'Off';

  const chaptersQuery = useQuery({
    queryKey: ['ai-studio', 'chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: !!seriesId && aiOn,
  });
  const chapters = useMemo(
    () => [...(chaptersQuery.data?.items ?? [])].sort((a, b) => a.chapterNumber - b.chapterNumber),
    [chaptersQuery.data],
  );
  const chapterId =
    chapterParam && chapters.some((c) => c.id === chapterParam)
      ? chapterParam
      : (chapters[0]?.id ?? null);
  const selectedChapter = chapters.find((c) => c.id === chapterId) ?? null;
  const chapterStarted = selectedChapter ? selectedChapter.status !== 'PreProduction' : true;

  const pagesQuery = useQuery({
    queryKey: ['ai-studio', 'pages', chapterId],
    queryFn: () => pageService.getPagesByChapter(chapterId!),
    enabled: !!chapterId,
  });
  const pages = useMemo(
    () => [...(pagesQuery.data ?? [])].sort((a, b) => a.pageNumber - b.pageNumber),
    [pagesQuery.data],
  );
  const page = pages.find((p) => String(p.pageNumber) === pageParam) ?? pages[0] ?? null;

  const panelsQuery = useQuery({
    queryKey: ['ai-studio', 'panels', page?.id],
    queryFn: () => panelService.getPanelsByPage(page!.id),
    enabled: !!page,
  });
  const panels = useMemo(
    () =>
      [...(panelsQuery.data ?? [])].sort(
        (a, b) => a.readingOrder - b.readingOrder || a.panelNumber - b.panelNumber,
      ),
    [panelsQuery.data],
  );
  const panel = panels.find((p) => p.id === panelParam) ?? panels[0] ?? null;

  // Q45: quyết định của Producer theo trang (trả sửa kèm lý do hiện ngay trên AI Studio)
  const reviewQuery = useQuery({
    queryKey: ['ai-review', chapterId],
    queryFn: () => aiImageDraftsService.getChapterAiReview(chapterId!),
    enabled: !!chapterId,
  });
  const pageReview = reviewQuery.data?.find((r) => r.pageId === page?.id) ?? null;
  const submissionQuery = useQuery({
    queryKey: aiSubmissionKey(chapterId ?? ''),
    queryFn: () => aiImageDraftsService.getAiSubmission(chapterId!),
    enabled: !!chapterId,
  });
  const chapterLocked = !!submissionQuery.data && submissionQuery.data.state !== 'Editing';

  const scriptQuery = useQuery({
    queryKey: ['ai-studio', 'script', chapterId],
    queryFn: () => chapterService.getScriptWorkingCopy(chapterId!),
    enabled: !!chapterId,
  });

  const draftQueries = useQueries({
    queries: panels.map((p) => ({
      queryKey: draftsKey(seriesId, p.id),
      queryFn: () => aiImageDraftsService.listPanelDrafts(seriesId, p.id),
      refetchInterval: (query: { state: { data?: AiImageDraftDto[] } }) =>
        query.state.data?.some((d) => isActiveDraftStatus(d.status)) ? POLL_MS : false,
    })),
  });

  const panelStates = useMemo(() => {
    const states: Record<string, AiPanelState> = {};
    panels.forEach((p, i) => {
      states[p.id] = panelStateOf(draftQueries[i]?.data);
    });
    return states;
  }, [panels, draftQueries]);

  const panelIndex = panel ? panels.findIndex((p) => p.id === panel.id) : -1;
  const drafts = useMemo(
    () =>
      sortDraftsNewestFirst((panelIndex >= 0 ? draftQueries[panelIndex]?.data : undefined) ?? []),
    [draftQueries, panelIndex],
  );
  const selectedDraft =
    drafts.find((d) => d.id === selectedDraftId) ??
    drafts.find((d) => d.status === 'Used') ??
    drafts[0] ??
    null;
  const generating = drafts.some((d) => isActiveDraftStatus(d.status));
  // Dải phiên bản xếp cũ → mới (v1 là bản sinh đầu tiên), như dải phiên bản của bàn vẽ Artist.
  const draftVersions = useMemo(
    () => drafts.map((draft, i) => ({ draft, version: drafts.length - i })).reverse(),
    [drafts],
  );

  // Đổi panel: bỏ chọn nháp và prompt xem trước của panel cũ.
  useEffect(() => {
    setSelectedDraftId(null);
    setPreview(null);
  }, [panel?.id]);

  const scriptRows = useMemo(
    () =>
      page && panel
        ? scriptRowsForPanel(scriptQuery.data?.rows, page.pageNumber, panel.panelNumber)
        : [],
    [scriptQuery.data, page, panel],
  );

  const refreshPanel = useCallback(() => {
    if (panel) void queryClient.invalidateQueries({ queryKey: draftsKey(seriesId, panel.id) });
    void queryClient.invalidateQueries({ queryKey: ['ai-review', chapterId] });
    if (chapterId) void queryClient.invalidateQueries({ queryKey: aiSubmissionKey(chapterId) });
  }, [queryClient, seriesId, panel, chapterId]);

  const errorText = (e: unknown, fallback: string) =>
    e instanceof Error && e.message ? e.message : fallback;

  const previewMutation = useMutation({
    mutationFn: (instruction: string) =>
      aiImageDraftsService.previewPrompt(seriesId, panel!.id, {
        instruction: instruction.trim() || null,
      }),
    onMutate: () => setBusy('preview'),
    onSuccess: (dto) => setPreview(dto),
    onError: (e) => toast.error(t('features.aiStudio.toast.previewFailed'), errorText(e, '')),
    onSettled: () => setBusy(null),
  });

  const consistencyMutation = useMutation({
    mutationFn: (draftId: string) => aiImageDraftsService.checkDraftConsistency(seriesId, draftId),
    onSuccess: (result, draftId) => setConsistency({ draftId, result }),
    onError: (e) => toast.error(t('features.aiStudio.toast.consistencyFailed'), errorText(e, '')),
  });

  const handleGenerate = async (input: {
    instruction: string;
    editedPrompt: string | null;
    fromParent: boolean;
  }) => {
    if (!panel) return;
    setBusy('generate');
    try {
      const instruction = input.instruction.trim() || null;
      // Plan 19 §6.8: "Sinh từ ảnh đang xem" đi qua regenerate để BE gắn ảnh nháp gốc làm tham chiếu bố cục.
      const created =
        input.fromParent && selectedDraft
          ? await aiImageDraftsService.regenerateDraft(seriesId, selectedDraft.id, instruction, {
              editedPrompt: input.editedPrompt,
              useParentAsReference: true,
            })
          : await aiImageDraftsService.createDraft(seriesId, panel.id, {
              instruction,
              editedPrompt: input.editedPrompt,
            });
      setSelectedDraftId(created.id);
      toast.success(t('features.aiStudio.toast.queued'));
      refreshPanel();
    } catch (e) {
      if (e instanceof AiImageApiError && e.status === 409 && e.code === 'AI_CHAPTER_NOT_STARTED') {
        toast.error(t('features.aiStudio.script.notStartedError'));
        void queryClient.invalidateQueries({ queryKey: ['ai-studio', 'chapters', seriesId] });
      } else {
        toast.error(t('features.aiStudio.toast.generateFailed'), errorText(e, ''));
      }
    } finally {
      setBusy(null);
    }
  };

  const handleUse = async (draft: AiImageDraftDto, acceptOutdatedContent = false) => {
    setBusy('use');
    try {
      await aiImageDraftsService.useDraft(
        seriesId,
        draft.id,
        acceptOutdatedContent ? { acceptOutdatedContent } : undefined,
      );
      setOutdatedDraft(null);
      toast.success(t('features.aiStudio.toast.used'));
      refreshPanel();
    } catch (e) {
      if (e instanceof AiImageApiError && e.status === 409 && e.code === 'AI_DRAFT_OUTDATED') {
        setOutdatedDraft(draft);
      } else if (
        e instanceof AiImageApiError &&
        e.status === 409 &&
        e.code === 'AI_CHAPTER_NOT_STARTED'
      ) {
        toast.error(t('features.aiStudio.script.notStartedError'));
        void queryClient.invalidateQueries({ queryKey: ['ai-studio', 'chapters', seriesId] });
      } else {
        toast.error(t('features.aiStudio.toast.useFailed'), errorText(e, ''));
        refreshPanel();
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDiscard = async (draft: AiImageDraftDto) => {
    setBusy('discard');
    try {
      await aiImageDraftsService.discardDraft(seriesId, draft.id);
      setSelectedDraftId(null);
      refreshPanel();
    } catch (e) {
      toast.error(t('features.aiStudio.toast.discardFailed'), errorText(e, ''));
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <PageHeader
      icon={<Sparkles className='h-4 w-4 text-violet-600' aria-hidden='true' />}
      eyebrow={seriesQuery.data?.title}
      title={t('features.aiStudio.editor.title')}
      description={t('features.aiStudio.editor.description')}
    />
  );

  if (seriesQuery.isLoading) {
    return (
      <div className='flex flex-col gap-4 p-6'>
        <Skeleton className='h-12 w-1/3' />
        <Skeleton className='h-96 w-full' />
      </div>
    );
  }

  if (!aiOn) {
    return (
      <div className='flex flex-col gap-4 p-6'>
        {header}
        <EmptyState
          data-testid='ai-studio-off'
          icon={<Sparkles className='h-6 w-6' aria-hidden='true' />}
          title={t('features.aiStudio.editor.offTitle')}
          description={
            adminOff
              ? t('features.aiStudio.switch.adminOff')
              : t('features.aiStudio.editor.offDescription')
          }
        />
      </div>
    );
  }

  const pageStateSuffix = (pageId: string) => {
    const state = reviewQuery.data?.find((r) => r.pageId === pageId)?.state;
    return state && state !== 'Empty' && state !== 'InProgress'
      ? ` · ${t(`features.aiStudio.pageState.${state}`)}`
      : '';
  };

  const pageStates = panels.map((p) => panelStates[p.id] ?? 'empty');

  return (
    <div className='flex flex-col gap-4 p-6' data-testid='editor-ai-studio'>
      {header}

      <Tabs
        aria-label={t('features.aiStudio.tabs.label')}
        value={tab}
        onChange={(id) => updateParams({ tab: id === 'bible' ? 'bible' : null })}
        items={[
          {
            id: 'panels',
            label: t('features.aiStudio.tabs.panels'),
            testId: 'ai-studio-tab-panels',
          },
          { id: 'bible', label: t('features.aiStudio.tabs.bible'), testId: 'ai-studio-tab-bible' },
        ]}
      />

      {tab === 'bible' ? (
        <BibleModelSheetStudio
          seriesId={seriesId}
          entryId={searchParams.get('entry')}
          onSelectEntry={(entry) => updateParams({ entry })}
        />
      ) : (
        <>
          {chapterId && (
            <AiChapterSubmissionBar
              seriesId={seriesId}
              chapterId={chapterId}
              submission={submissionQuery.data}
              pages={reviewQuery.data ?? []}
              chapterStarted={chapterStarted}
              scriptStatus={selectedChapter?.scriptStatus}
            />
          )}
          {pageReview?.state === 'ChangesRequested' && pageReview.latestReview && (
            <Alert
              tone='warning'
              title={t('features.aiStudio.editor.returnedTitle', { page: pageReview.pageNumber })}
              data-testid='ai-studio-returned'
            >
              {pageReview.latestReview.note}
            </Alert>
          )}

          {chaptersQuery.isSuccess && chapters.length === 0 ? (
            <EmptyState title={t('features.aiStudio.editor.noChapters')} />
          ) : (
            <div className='grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]'>
              {/* Cột trái: chương, trang, panel */}
              <Card>
                <CardBody className='flex flex-col gap-3'>
                  <Field label={t('features.aiStudio.editor.chapter')}>
                    <Select
                      value={chapterId ?? ''}
                      onChange={(e) =>
                        updateParams({ chapter: e.target.value, page: null, panel: null })
                      }
                      data-testid='ai-studio-chapter-select'
                    >
                      {chapters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {t('features.aiStudio.editor.chapterOption', { num: c.chapterNumber })}
                          {c.title ? ` · ${c.title}` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t('features.aiStudio.editor.page')}>
                    <Select
                      value={page ? String(page.pageNumber) : ''}
                      onChange={(e) =>
                        updateParams({ chapter: chapterId, page: e.target.value, panel: null })
                      }
                      disabled={pages.length === 0}
                      data-testid='ai-studio-page-select'
                    >
                      {pages.map((p) => (
                        <option key={p.id} value={String(p.pageNumber)}>
                          {t('features.aiStudio.editor.pageOption', { num: p.pageNumber })}
                          {pageStateSuffix(p.id)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  {panels.length > 0 && (
                    <p
                      className='text-xs text-studio-ink-muted'
                      data-testid='ai-studio-page-progress'
                    >
                      {t('features.aiStudio.editor.pageProgress', {
                        done: chosenCount(pageStates),
                        total: panels.length,
                      })}
                    </p>
                  )}
                  {pagesQuery.isSuccess && pages.length === 0 ? (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('features.aiStudio.editor.noPages')}
                    </p>
                  ) : panelsQuery.isLoading ? (
                    <Skeleton className='h-32 w-full' />
                  ) : (
                    <AiStudioPanelList
                      panels={panels}
                      states={panelStates}
                      selectedPanelId={panel?.id ?? null}
                      onSelect={(id) =>
                        updateParams({
                          chapter: chapterId,
                          page: page ? String(page.pageNumber) : null,
                          panel: id,
                        })
                      }
                    />
                  )}
                </CardBody>
              </Card>

              {/* Cột giữa: ảnh lớn + dải nháp */}
              <Card>
                <CardBody className='flex flex-col gap-3'>
                  {!panel ? (
                    <EmptyState size='sm' title={t('features.aiStudio.viewer.noPanel')} />
                  ) : (
                    <>
                      <div className='flex items-center justify-between gap-2'>
                        <h2 className='text-sm font-semibold text-studio-ink'>
                          {t('features.aiStudio.viewer.heading', {
                            page: page?.pageNumber ?? '',
                            panel: panel.panelNumber,
                          })}
                        </h2>
                        {selectedDraft?.status === 'Used' && (
                          <Badge tone='success' size='sm'>
                            {t('features.aiStudio.draftStatus.Used')}
                          </Badge>
                        )}
                      </div>
                      <div
                        className='flex min-h-80 items-center justify-center rounded-xl border border-studio-line-soft bg-studio-paper p-3'
                        data-testid='ai-studio-viewer'
                      >
                        {selectedDraft &&
                        (selectedDraft.status === 'Ready' || selectedDraft.status === 'Used') ? (
                          <AuthenticatedImage
                            src={aiImageDraftsService.getDraftImagePath(seriesId, selectedDraft.id)}
                            alt={t('features.aiStudio.viewer.imageAlt', {
                              panel: panel.panelNumber,
                            })}
                            showLoader
                            className='max-h-[60vh] w-auto max-w-full rounded-lg object-contain'
                          />
                        ) : selectedDraft && isActiveDraftStatus(selectedDraft.status) ? (
                          <p className='text-xs text-studio-ink-muted' role='status'>
                            {selectedDraft.queuePosition
                              ? t('features.aiStudio.viewer.queued', {
                                  pos: selectedDraft.queuePosition,
                                })
                              : t('features.aiStudio.viewer.running')}
                          </p>
                        ) : (
                          <span className='flex flex-col items-center gap-2 text-xs text-studio-ink-muted'>
                            <ImageIcon className='h-6 w-6' aria-hidden='true' />
                            {t('features.aiStudio.viewer.empty')}
                          </span>
                        )}
                      </div>
                      {drafts.length > 0 && (
                        // Lucian UX/UI Prompt #176 Version filmstrip: v1, v2… dưới ảnh lớn, giống dải phiên bản của bàn vẽ Artist.
                        <div
                          role='group'
                          aria-label={t('features.aiStudio.viewer.filmstrip')}
                          className='flex flex-wrap gap-1'
                        >
                          {draftVersions.map(({ draft: d, version }) => (
                            <button
                              key={d.id}
                              type='button'
                              onClick={() => setSelectedDraftId(d.id)}
                              aria-pressed={d.id === selectedDraft?.id}
                              title={t(`features.aiStudio.draftStatus.${d.status}`)}
                              data-testid={`ai-studio-draft-${d.id}`}
                              className={cn(
                                'focus-ring inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 font-mono text-xs font-semibold transition-colors',
                                d.id === selectedDraft?.id
                                  ? 'bg-studio-track text-studio-ink'
                                  : 'text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink',
                              )}
                            >
                              v{version}
                              {d.status === 'Used' && (
                                <CheckCircle2
                                  className='h-3 w-3 text-emerald-600'
                                  aria-label={t('features.aiStudio.draftStatus.Used')}
                                />
                              )}
                              {d.status === 'Failed' && (
                                <XCircle
                                  className='h-3 w-3 text-rose-600'
                                  aria-label={t('features.aiStudio.draftStatus.Failed')}
                                />
                              )}
                              {isActiveDraftStatus(d.status) && (
                                <Loader2
                                  className='h-3 w-3 animate-spin text-violet-600'
                                  aria-label={t(`features.aiStudio.draftStatus.${d.status}`)}
                                />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </CardBody>
              </Card>

              {/* Cột phải: kịch bản, prompt, quyết định */}
              <Card>
                <CardBody>
                  {panel ? (
                    <AiStudioInspector
                      key={panel.id}
                      panelId={panel.id}
                      panelNumber={panel.panelNumber}
                      direction={panel.direction}
                      scriptRows={scriptRows}
                      selectedDraft={selectedDraft}
                      preview={preview}
                      previewLoading={previewMutation.isPending}
                      busy={busy}
                      generating={generating}
                      locked={chapterLocked || !chapterStarted}
                      onPreview={(instruction) => previewMutation.mutate(instruction)}
                      onGenerate={(input) => void handleGenerate(input)}
                      onUse={() => selectedDraft && void handleUse(selectedDraft)}
                      onDiscard={() => selectedDraft && void handleDiscard(selectedDraft)}
                      consistency={
                        consistency && consistency.draftId === selectedDraft?.id
                          ? consistency.result
                          : null
                      }
                      checkingConsistency={consistencyMutation.isPending}
                      onCheckConsistency={() =>
                        selectedDraft && consistencyMutation.mutate(selectedDraft.id)
                      }
                      onCompare={chapterId ? () => setCompareOpen(true) : undefined}
                    />
                  ) : (
                    <p className='text-xs text-studio-ink-muted'>
                      {t('features.aiStudio.viewer.noPanel')}
                    </p>
                  )}
                </CardBody>
              </Card>
            </div>
          )}
        </>
      )}

      {compareOpen && panel && chapterId && (
        <AiVersionGraphModal
          isOpen
          onClose={() => setCompareOpen(false)}
          seriesId={seriesId}
          chapterId={chapterId}
          panelId={panel.id}
          panelLabel={t('features.aiStudio.viewer.heading', {
            page: page?.pageNumber ?? '',
            panel: panel.panelNumber,
          })}
        />
      )}

      <ConfirmDialog
        isOpen={outdatedDraft !== null}
        title={t('features.aiStudio.outdated.title')}
        description={t('features.aiStudio.outdated.description')}
        confirmLabel={t('features.aiStudio.outdated.confirm')}
        cancelLabel={t('common.actions.cancel')}
        closeLabel={t('common.actions.close')}
        onConfirm={() => outdatedDraft && void handleUse(outdatedDraft, true)}
        onCancel={() => setOutdatedDraft(null)}
      />
    </div>
  );
};

export default EditorAiStudioView;
