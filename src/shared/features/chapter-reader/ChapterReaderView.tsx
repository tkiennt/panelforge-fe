import { readMemberScript } from '@/shared/features/script-review/readMemberScript';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, BookOpen, CheckCircle2, Flag, MessageSquare, History } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Alert, Badge, Button, EmptyState, PageHeader, Spinner, type AlertTone } from '@/shared/ui';
import {
  buildChapterProductionUrl,
  buildRoleChapterReaderUrl,
  buildScriptEditorUrl,
  type StudioReaderRole,
} from '@/app/routePaths';
import { chapterService, ChapterDto, ScriptVersionRow } from '@/services/chapter.service';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { ReworkDueField } from '@/shared/features/task-board/ReworkDueField';
import { suggestReworkDue } from '@/shared/lib/handover';
import { dueInputToIso } from '@/shared/lib/taskGridSelection';
import { formatDateTime } from '@/lib/format';
import { useChapterPagesLoader } from '@/shared/features/series-reader/useChapterPagesLoader';
import type { ChangeRequestDto, PanelDto, TaskGridDto } from '@/types';

export interface ChapterReaderViewProps {
  currentUserId?: string;
  readerRole: StudioReaderRole;
  onShowToast: (title: string, desc: string, options?: { tone?: AlertTone }) => void;
}

export const ChapterReaderView: React.FC<ChapterReaderViewProps> = ({
  currentUserId,
  readerRole,
  onShowToast,
}) => {
  const {
    workspaceId,
    seriesId,
    chapterId = '',
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId: string;
  }>();
  const navigate = useNavigate();
  const { t } = useTranslation('review');
  const { chapterDataMap, loadChapter } = useChapterPagesLoader();
  const canReview = readerRole === 'editor' || readerRole === 'producer';
  const roleTone = readerRole === 'writer' ? 'info' : readerRole === 'editor' ? 'warning' : 'brand';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [series, setSeries] = useState<SeriesDetailDto | null>(null);
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [chapter, setChapter] = useState<ChapterDto | null>(null);
  const [pages, setPages] = useState<PageDto[]>([]);
  const [currentPageId, setCurrentPageId] = useState<string>('');
  const [panelsByPage, setPanelsByPage] = useState<Record<string, PanelDto[]>>({});
  const [changeRequests, setChangeRequests] = useState<ChangeRequestDto[]>([]);
  const [taskGrid, setTaskGrid] = useState<TaskGridDto | null>(null);
  const [scriptRows, setScriptRows] = useState<ScriptVersionRow[]>([]);

  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [reworkDue, setReworkDue] = useState(() => suggestReworkDue(new Date()));
  const [submittingComment, setSubmittingComment] = useState(false);
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const pageSectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Load all initial chapter metadata and assets
  const loadChapterData = useCallback(async () => {
    if (!chapterId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [chapterData, seriesData, allChapters, pagesData, crData, gridData] = await Promise.all(
        [
          chapterService.getChapterById(chapterId).catch(() => null),
          seriesId
            ? seriesService.getSeriesById(seriesId).catch(() => null)
            : Promise.resolve(null),
          seriesId
            ? chapterService
                .getChaptersBySeries(seriesId, 1, 100)
                .catch(() => ({ items: [] as ChapterDto[] }))
            : Promise.resolve({ items: [] as ChapterDto[] }),
          pageService.getPagesByChapter(chapterId).catch(() => [] as PageDto[]),
          assignmentService.getChangeRequests(chapterId).catch(() => [] as ChangeRequestDto[]),
          assignmentService.getTaskGrid(chapterId).catch(() => null),
        ],
      );

      if (chapterData) setChapter(chapterData);
      if (seriesData) setSeries(seriesData);
      if (allChapters?.items) setChapters(allChapters.items);
      if (crData) setChangeRequests(crData);
      if (gridData) setTaskGrid(gridData);
      const scriptCopy =
        readerRole === 'writer'
          ? await chapterService.getScriptWorkingCopy(chapterId).catch(() => null)
          : chapterData && (await readMemberScript(chapterData).catch(() => null));
      setScriptRows(scriptCopy?.rows ?? []);

      const sortedPages = [...pagesData].sort((a, b) => a.pageNumber - b.pageNumber);
      setPages(sortedPages);

      if (sortedPages.length > 0) {
        setCurrentPageId(sortedPages[0].id);

        // Fetch panels for each page
        const panelsEntries = await Promise.all(
          sortedPages.map(async (pg) => {
            const pList = await panelService.getPanelsByPage(pg.id).catch(() => [] as PanelDto[]);
            return [pg.id, pList.sort((a, b) => a.panelNumber - b.panelNumber)] as const;
          }),
        );
        const panelsMap = Object.fromEntries(panelsEntries);
        setPanelsByPage(panelsMap);
      }
    } catch (err: any) {
      setLoadError(err?.message || t('readerView.loadErrorDesc'));
    } finally {
      setLoading(false);
    }
  }, [chapterId, seriesId, t, readerRole]);

  useEffect(() => {
    loadChapterData();
  }, [loadChapterData]);

  useEffect(() => {
    if (chapterId) void loadChapter(chapterId);
  }, [chapterId, loadChapter]);

  const loadedPageImages = chapterDataMap[chapterId]?.pages ?? [];

  // Current page object and its panels
  const currentPage = useMemo(
    () => pages.find((p) => p.id === currentPageId) || pages[0] || null,
    [pages, currentPageId],
  );

  const currentPagePanels = useMemo(
    () => (currentPage ? panelsByPage[currentPage.id] || [] : []),
    [currentPage, panelsByPage],
  );

  const selectedPanel = useMemo(
    () => currentPagePanels.find((p) => p.id === selectedPanelId) || null,
    [currentPagePanels, selectedPanelId],
  );

  // Script lines matching the current page
  const currentPageScriptBlocks = useMemo(() => {
    if (!currentPage) return [];
    const pNum = currentPage.pageNumber;
    const pageRows = scriptRows.filter((row) => Number(row.page) === pNum);
    const scriptPanelNumbers = Array.from(
      new Set(pageRows.map((row) => Number(row.panel)).filter((panel) => panel > 0)),
    ).sort((a, b) => a - b);
    const panelNumbers =
      scriptPanelNumbers.length > 0
        ? scriptPanelNumbers
        : currentPagePanels.map((panel) => panel.panelNumber);

    return panelNumbers.map((panelNumber) => {
      const panel = currentPagePanels.find((item) => item.panelNumber === panelNumber) ?? null;
      const lines = pageRows.filter(
        (row) =>
          Number(row.panel) === panelNumber &&
          row.type !== 'page' &&
          row.type !== 'panel' &&
          Boolean(row.text?.trim()),
      );
      return {
        panel,
        panelNumber,
        lines,
      };
    });
  }, [currentPage, currentPagePanels, scriptRows]);

  // Filter change requests for current page/panel
  const openChangeRequests = useMemo(
    () => changeRequests.filter((c) => String(c.status) === 'Open'),
    [changeRequests],
  );

  const currentPanelChangeRequests = useMemo(() => {
    if (!selectedPanel) {
      return changeRequests.filter(
        (c) =>
          (c.pageId && c.pageId === currentPage?.id) ||
          currentPagePanels.some((p) => p.id === c.panelId),
      );
    }
    return changeRequests.filter(
      (c) => c.panelId === selectedPanel.id || (c.pageId && c.pageId === currentPage?.id),
    );
  }, [changeRequests, selectedPanel, currentPage, currentPagePanels]);

  // Find assignee artist for selected panel/page
  const currentTask = useMemo(() => {
    if (!taskGrid || !currentPage) return null;
    return taskGrid.tasks.find((t) => t.pageId === currentPage.id && t.status !== 'Cancelled');
  }, [taskGrid, currentPage]);

  const assignedArtistName = useMemo(() => {
    return currentTask?.assigneeUserId || null;
  }, [currentTask]);

  // Actions
  const handleSelectPanel = (panelId: string) => {
    setSelectedPanelId(panelId);
  };

  useEffect(() => {
    const root = readerScrollRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const mostVisible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        const pageId = (mostVisible?.target as HTMLElement | undefined)?.dataset.pageId;
        if (!pageId) return;

        setCurrentPageId((current) => {
          if (current === pageId) return current;
          // Q35 / BR-39: sang trang mới thì người duyệt phải tự chọn khung, không chọn sẵn khung đầu.
          setSelectedPanelId(null);
          return pageId;
        });
      },
      {
        root,
        rootMargin: '-18% 0px -45% 0px',
        threshold: [0.2, 0.4, 0.6],
      },
    );

    pages.forEach((page) => {
      const element = pageSectionRefs.current[page.id];
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, [pages, panelsByPage]);

  const handleAddComment = async (type: 'comment' | 'rework') => {
    if (!canReview || !commentText.trim() || !chapterId || !selectedPanel) return;
    setSubmittingComment(true);
    try {
      if (currentTask) {
        const comment = commentText.trim();
        await assignmentService.requestStageTaskChanges(chapterId, currentTask.id, {
          items: [{ panelId: selectedPanel.id, layer: 'Artwork', comment }],
          comment,
          reworkDueDate: dueInputToIso(reworkDue),
        });
        const updated = await assignmentService.getChangeRequests(chapterId);
        setChangeRequests(updated);
      } else {
        const fallbackCr = {
          id: `cr-${Date.now()}`,
          assignmentId: '',
          chapterId,
          panelId: selectedPanel.id,
          pageId: currentPage?.id,
          description: commentText.trim(),
          status: 'Open' as const,
          responsibleUserId: '',
          createdByUserId: currentUserId || 'Editor',
          createdAt: new Date().toISOString(),
        } as unknown as ChangeRequestDto;
        setChangeRequests((prev) => [fallbackCr, ...prev]);
      }
      setCommentText('');
      onShowToast(
        type === 'rework' ? t('readerView.reworkRequestedTitle') : t('readerView.commentSentTitle'),
        t('readerView.commentForPanelDesc', { number: selectedPanel.panelNumber }),
      );
    } catch (err: any) {
      onShowToast(
        t('readerView.commentErrorTitle'),
        err.message || t('readerView.commentErrorDesc'),
        { tone: 'danger' },
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleApprovePage = async () => {
    if (!canReview || !currentPage || !chapterId) return;
    try {
      // Approve grid tasks corresponding to this page
      const pageTasks =
        taskGrid?.tasks.filter((t) => t.pageId === currentPage.id && t.status === 'Submitted') ||
        [];
      const approvableTasks = pageTasks.filter(
        (t): t is typeof t & { currentSubmissionId: string } => Boolean(t.currentSubmissionId),
      );
      if (pageTasks.length > 0 && approvableTasks.length === 0) {
        onShowToast(t('readerView.approvePageErrorTitle'), t('readerView.missingSubmissionId'), {
          tone: 'danger',
        });
        return;
      }
      const results = await Promise.allSettled(
        approvableTasks.map((t) =>
          assignmentService.approveStageTask(chapterId, t.id, t.currentSubmissionId),
        ),
      );
      const rejected = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (rejected) {
        // Duyệt một phần vẫn phải tải lại để thấy ô nào đã qua; lý do chặn lấy nguyên từ API.
        loadChapterData();
        onShowToast(
          t('readerView.approvePageErrorTitle'),
          rejected.reason?.message || t('readerView.approvePageErrorDesc'),
          { tone: 'danger' },
        );
        return;
      }
      onShowToast(
        t('readerView.approvePageSuccessTitle'),
        t('readerView.approvePageSuccessDesc', { page: currentPage.pageNumber }),
      );
      loadChapterData();
    } catch (err: any) {
      onShowToast(
        t('readerView.approvePageErrorTitle'),
        err?.message || t('readerView.approvePageErrorDesc'),
        { tone: 'danger' },
      );
    }
  };

  return (
    <div className='flex min-h-screen w-full flex-col bg-studio-canvas font-sans text-studio-ink'>
      <PageHeader
        variant='toolbar'
        icon={<BookOpen aria-hidden='true' />}
        eyebrow={t(`readerView.roles.${readerRole}.eyebrow`)}
        title={
          series?.title
            ? `${series.title} · ${t('readerView.chapterLabel', { number: chapter?.chapterNumber || 1 })}`
            : t('readerView.chapterLabel', { number: chapter?.chapterNumber || 1 })
        }
        description={t(`readerView.roles.${readerRole}.description`)}
        className='sticky top-0 z-[var(--studio-z-sticky)]'
        actions={
          <div className='flex flex-wrap items-center justify-end gap-2'>
            <Badge tone={roleTone}>{t(`readerView.roles.${readerRole}.badge`)}</Badge>
            <label htmlFor='chapter-reader-select' className='sr-only'>
              {t('readerView.chapterSelectLabel')}
            </label>
            <select
              id='chapter-reader-select'
              value={chapterId}
              onChange={(event) =>
                navigate(
                  buildRoleChapterReaderUrl(
                    readerRole,
                    workspaceId || '',
                    seriesId || '',
                    event.target.value,
                  ),
                )
              }
              className='min-h-8 max-w-[220px] rounded-lg border border-studio-line-soft bg-studio-hover px-3 text-xs font-semibold text-studio-ink focus:border-studio-accent focus:outline-none'
            >
              {chapters.map((item) => (
                <option key={item.id} value={item.id}>
                  {t('readerView.chapterOption', {
                    number: item.chapterNumber,
                    title: item.title || t('readerView.draftFallback'),
                  })}
                </option>
              ))}
            </select>
            <Button
              variant='ghost'
              size='sm'
              onClick={() => {
                if (!workspaceId || !seriesId) return;
                const backUrl =
                  readerRole === 'writer'
                    ? buildScriptEditorUrl(workspaceId, seriesId, { chapterId })
                    : buildChapterProductionUrl(workspaceId, seriesId, { chapterId, tab: 'read' });
                navigate(backUrl);
              }}
            >
              {t(`readerView.roles.${readerRole}.back`)}
            </Button>
          </div>
        }
      />

      {loading && (
        <div className='flex flex-1 items-center justify-center py-24 text-studio-ink-subtle'>
          <Spinner size='lg' tone='current' />
        </div>
      )}

      {!loading && loadError && (
        <div className='p-4 sm:p-6'>
          <Alert
            tone='danger'
            title={t('readerView.loadErrorTitle')}
            action={
              <Button size='sm' variant='secondary' onClick={() => void loadChapterData()}>
                {t('common.actions.retry')}
              </Button>
            }
          >
            {loadError}
          </Alert>
        </div>
      )}

      {/* Proper Empty State when chapter has no pages / submissions (NEVER an error) */}
      {!loading && !loadError && pages.length === 0 && (
        <div className='flex flex-1 items-center justify-center p-8'>
          <EmptyState
            icon={<BookOpen aria-hidden='true' />}
            title={t('readerView.emptyDraftTitle')}
            description={t('readerView.emptyDraftDesc')}
            className='max-w-md'
          />
        </div>
      )}

      {/* Main View-Reader Content */}
      {!loading && pages.length > 0 && currentPage && (
        <div className='p-4 sm:p-6 max-w-[1720px] mx-auto w-full space-y-3' id='view-reader'>
          {/* Top Review Bar */}
          <div className='h-14 px-5 bg-studio-paper-pure border border-studio-line-soft rounded-xl shadow-xs flex items-center justify-between gap-4 flex-wrap'>
            <div className='flex items-center gap-3'>
              <div className='flex items-center gap-1.5'>
                <BookOpen className='w-4 h-4 text-studio-accent-text' />
                <h2 className='text-xs font-bold text-studio-ink whitespace-nowrap'>
                  {t(`readerView.roles.${readerRole}.title`, {
                    number: chapter?.chapterNumber || 1,
                    title: chapter?.title || t('readerView.draftFallback'),
                  })}
                </h2>
              </div>
              <span className='text-studio-ink-subtle'>|</span>
              <div className='flex items-center gap-1 px-2.5 py-1 rounded-md bg-studio-hover text-studio-ink text-xs font-semibold'>
                <span>
                  {t('readerView.pageIndicator', {
                    current: String(currentPage.pageNumber).padStart(2, '0'),
                    total: String(pages.length).padStart(2, '0'),
                  })}
                </span>
              </div>
            </div>

            {canReview && (
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  id='btn-rework-count'
                  className='px-3 py-1.5 rounded-lg bg-studio-danger-soft text-studio-danger border border-studio-danger/30 hover:bg-studio-danger-soft text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs'
                >
                  <Flag className='w-3.5 h-3.5 text-studio-danger' />
                  <span>{t('readerView.reworkCount', { count: openChangeRequests.length })}</span>
                </button>
                {(() => {
                  const submittedPageTasks =
                    taskGrid?.tasks.filter(
                      (task) => task.pageId === currentPage.id && task.status === 'Submitted',
                    ) ?? [];
                  const missingSubId =
                    submittedPageTasks.length > 0 &&
                    submittedPageTasks.every((task) => !task.currentSubmissionId);
                  return (
                    <button
                      type='button'
                      disabled={missingSubId}
                      title={missingSubId ? t('readerView.missingSubmissionId') : undefined}
                      onClick={handleApprovePage}
                      className='px-3.5 py-1.5 rounded-lg bg-studio-success hover:opacity-90 text-studio-paper-pure text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed'
                    >
                      <CheckCircle2 className='w-3.5 h-3.5' />
                      <span>{t('readerView.approvePage', 'Duyệt đạt trang này')}</span>
                    </button>
                  );
                })()}
              </div>
            )}
          </div>

          {/* 3-Column Reader Canvas Layout */}
          <div className='flex h-[calc(100dvh-13rem)] min-h-[680px] overflow-hidden rounded-2xl border border-studio-line-soft bg-studio-paper-pure shadow-xs'>
            {/* Column 1: Left (w-80): Kịch bản đối chiếu */}
            <div className='w-80 shrink-0 bg-studio-hover border-r border-studio-line-soft flex flex-col justify-between overflow-y-auto'>
              <div className='p-3.5 space-y-3'>
                <div className='pb-2 border-b border-studio-line-soft'>
                  <div className='flex items-center justify-between'>
                    <span className='text-xs font-bold text-studio-ink uppercase tracking-wider flex items-center gap-1.5'>
                      <History className='w-3.5 h-3.5 text-studio-accent-text' />
                      <span>{t('readerView.scriptRefTitle', 'Kịch bản đối chiếu')}</span>
                    </span>
                    <span className='text-xs font-mono px-1.5 py-0.5 bg-studio-track text-studio-ink-muted rounded font-semibold'>
                      {t('readerView.pageShort', {
                        page: String(currentPage.pageNumber).padStart(2, '0'),
                      })}
                    </span>
                  </div>
                  <p className='text-xs text-studio-ink-subtle mt-0.5'>
                    {t(
                      'readerView.scriptRefSubtitle',
                      'Đồng bộ trực tiếp theo khung tranh đang soi',
                    )}
                  </p>
                </div>

                <div className='space-y-2'>
                  {currentPageScriptBlocks.length === 0 ? (
                    <div className='p-4 text-center text-xs text-studio-ink-subtle'>
                      {t('readerView.noMatchingScript')}
                    </div>
                  ) : (
                    currentPageScriptBlocks.map(({ panel, panelNumber, lines }, idx) => {
                      const isSelected = Boolean(panel && selectedPanel?.id === panel.id);
                      const hasOpenCr = Boolean(
                        panel &&
                        changeRequests.some(
                          (request) =>
                            request.panelId === panel.id && String(request.status) === 'Open',
                        ),
                      );

                      return (
                        <button
                          key={panel?.id ?? panelNumber}
                          type='button'
                          id={`script-card-${idx + 1}`}
                          onClick={() => panel && handleSelectPanel(panel.id)}
                          disabled={!panel}
                          className={`w-full p-2.5 text-left rounded-xl shadow-2xs transition-all space-y-1.5 ${
                            isSelected
                              ? 'bg-studio-accent-soft/70 border-2 border-studio-accent'
                              : 'bg-studio-paper-pure border border-studio-line-soft enabled:hover:border-studio-line-control'
                          }`}
                        >
                          <div className='flex items-center justify-between'>
                            <span className='text-xs font-bold text-studio-ink'>
                              {t('readerView.panelCode', {
                                page: currentPage.pageNumber,
                                panel: panelNumber,
                              })}
                            </span>
                            {hasOpenCr && (
                              <Badge tone='danger' size='sm' icon={<Flag aria-hidden='true' />}>
                                {t('readerView.hasReworkFlag')}
                              </Badge>
                            )}
                          </div>

                          {lines.length > 0 ? (
                            lines.map((line, lIdx) => {
                              const lineType = String(line.type).toLowerCase();
                              return (
                                <div key={line.key || lIdx} className='text-xs'>
                                  {lineType === 'dialogue' || lineType === 'thought' ? (
                                    <div className='bg-studio-hover p-1.5 rounded border border-studio-line-soft text-studio-ink'>
                                      {line.label && (
                                        <span className='font-bold text-studio-ink mr-1'>
                                          @{line.label}:
                                        </span>
                                      )}
                                      <span>"{line.text}"</span>
                                    </div>
                                  ) : lineType === 'sfx' ? (
                                    <div className='font-mono text-studio-accent-text font-bold text-xs'>
                                      SFX: {line.text}
                                    </div>
                                  ) : (
                                    <p className='text-studio-ink-muted italic leading-relaxed text-xs'>
                                      {line.text}
                                    </p>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            <p className='text-studio-ink-subtle italic text-xs'>
                              {t('readerView.actionPanelNoDialogue')}
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Column 2: Continuous reader on the PanelForge paper surface */}
            <div
              ref={readerScrollRef}
              className='min-w-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth bg-[#F4F1EA] px-4 py-6 sm:px-6 [scrollbar-gutter:stable]'
              data-testid='chapter-reader-scroll'
            >
              <div className='mx-auto max-w-[760px] space-y-8'>
                {pages.map((page, pageIndex) => {
                  const loadedPage = loadedPageImages.find((entry) => entry.page.id === page.id);
                  const isCurrent = page.id === currentPage.id;
                  const pageHasRework = changeRequests.some(
                    (request) => request.pageId === page.id && String(request.status) === 'Open',
                  );
                  const aspectRatio =
                    page.widthPx > 0 && page.heightPx > 0
                      ? `${page.widthPx} / ${page.heightPx}`
                      : '2 / 3';

                  return (
                    <section
                      key={page.id}
                      ref={(element) => {
                        pageSectionRefs.current[page.id] = element;
                      }}
                      data-page-id={page.id}
                      aria-current={isCurrent ? 'page' : undefined}
                      className={`overflow-hidden rounded-xl border bg-studio-paper-pure shadow-sm transition-[border-color,box-shadow] ${
                        isCurrent ? 'border-studio-accent-border' : 'border-studio-line-soft/90'
                      }`}
                    >
                      <div className='flex items-center justify-between gap-3 border-b border-studio-line-soft bg-studio-hover px-4 py-2.5'>
                        <span className='font-mono text-xs font-semibold text-studio-ink-muted'>
                          {t('readerView.pageShort', {
                            page: String(page.pageNumber).padStart(2, '0'),
                          })}
                        </span>
                        {pageHasRework && (
                          <Badge tone='danger'>{t('readerView.statusNeedsRework')}</Badge>
                        )}
                      </div>

                      <div
                        className='pf-paper-light relative w-full bg-studio-paper-pure'
                        style={{ aspectRatio }}
                      >
                        {loadedPage?.imageUrl ? (
                          <img
                            src={loadedPage.imageUrl}
                            alt={t('readerView.pageArtworkAlt', { page: page.pageNumber })}
                            width={page.widthPx || 1200}
                            height={page.heightPx || 1800}
                            loading={pageIndex === 0 ? 'eager' : 'lazy'}
                            fetchPriority={pageIndex === 0 ? 'high' : 'auto'}
                            className='block h-auto w-full object-contain'
                          />
                        ) : (
                          <div className='flex h-full min-h-[420px] flex-col items-center justify-center gap-2 bg-studio-hover px-6 text-center text-studio-ink-subtle'>
                            <BookOpen
                              className='h-7 w-7 text-studio-ink-subtle'
                              aria-hidden='true'
                            />
                            <span className='text-sm font-semibold'>
                              {t('readerView.pageArtworkEmpty', { page: page.pageNumber })}
                            </span>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>

            {/* Column 3: Right (w-80): Nhận xét & Góp ý */}
            <div className='w-80 shrink-0 bg-studio-paper-pure border-l border-studio-line-soft flex flex-col justify-between overflow-y-auto'>
              <div className='p-3.5 space-y-3.5'>
                <div className='pb-2 border-b border-studio-line-soft flex items-center justify-between'>
                  <div className='flex items-center gap-1.5'>
                    <MessageSquare className='w-3.5 h-3.5 text-studio-ink-muted' />
                    <span className='text-xs font-bold text-studio-ink uppercase tracking-wider'>
                      {t('readerView.feedbackTitle', 'Nhận xét & Góp ý')}
                    </span>
                  </div>
                  <span className='px-1.5 py-0.5 rounded bg-studio-hover text-studio-ink-muted font-semibold text-xs'>
                    {t('readerView.itemCount', { count: currentPanelChangeRequests.length })}
                  </span>
                </div>

                {canReview ? (
                  <div className='bg-studio-hover border border-studio-line-soft rounded-xl p-3 space-y-2'>
                    <div className='flex items-center justify-between text-xs'>
                      <span
                        id='selected-panel-badge'
                        className='font-bold text-studio-accent-text bg-studio-accent-soft px-2 py-0.5 rounded border border-studio-accent-border'
                      >
                        {selectedPanel
                          ? t('readerView.selectedPanelBadge', {
                              number: selectedPanel.panelNumber,
                            })
                          : t('changeItemsPicker.noFrameSelected')}
                      </span>
                      <span className='text-xs text-studio-ink-subtle font-mono'>
                        {t('readerView.artistLabel', {
                          name: assignedArtistName || t('readerView.defaultArtistName'),
                        })}
                      </span>
                    </div>

                    <textarea
                      id='panel-comment-input'
                      rows={3}
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder={t(
                        'readerView.panelCommentPlaceholder',
                        'Nhập nhận xét chi tiết cho khung tranh này...',
                      )}
                      className='w-full text-xs p-2 rounded-lg bg-studio-paper-pure border border-studio-line-soft focus:outline-none focus:border-studio-line-control placeholder:text-studio-ink-faint resize-none shadow-2xs'
                    />
                    {!selectedPanel && (
                      <p
                        data-testid='reader-change-blocker'
                        className='flex items-start gap-1 text-xs text-studio-warning'
                      >
                        <AlertTriangle className='w-3.5 h-3.5 shrink-0 mt-px' aria-hidden='true' />
                        <span>{t('changeItemsPicker.pickFrameOnPage')}</span>
                      </p>
                    )}
                    {currentTask && (
                      <ReworkDueField
                        value={reworkDue}
                        onChange={setReworkDue}
                        disabled={submittingComment}
                        testId='reader-rework-due'
                      />
                    )}

                    <div className='flex items-center gap-1.5 pt-1'>
                      <button
                        type='button'
                        disabled={submittingComment || !commentText.trim() || !selectedPanel}
                        onClick={() => handleAddComment('comment')}
                        className='flex-1 py-1.5 px-2 rounded-lg bg-studio-hover hover:bg-studio-track text-studio-ink-muted text-xs font-medium transition-colors cursor-pointer disabled:opacity-50'
                      >
                        {t('readerView.btnComment', 'Bình luận')}
                      </button>
                      <button
                        type='button'
                        disabled={submittingComment || !commentText.trim() || !selectedPanel}
                        onClick={() => handleAddComment('rework')}
                        className='flex-1 py-1.5 px-2 rounded-lg bg-studio-danger hover:opacity-90 text-studio-paper-pure text-xs font-bold transition-colors shadow-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50'
                      >
                        <Flag className='w-3 h-3' />
                        <span>{t('readerView.btnRequestRework', 'Yêu cầu vẽ lại')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <Alert tone='info'>{t('readerView.roles.writer.readOnlyNotice')}</Alert>
                )}

                {/* Discussions list */}
                <div className='space-y-2'>
                  <div className='text-xs font-bold text-studio-ink-subtle uppercase tracking-wider px-1'>
                    {t('readerView.threadsTitle', {
                      count: currentPanelChangeRequests.length,
                    })}
                  </div>
                  <div id='panel-comments-list' className='space-y-2.5'>
                    {currentPanelChangeRequests.length === 0 ? (
                      <div className='p-4 text-center text-xs text-studio-ink-subtle italic'>
                        {t('readerView.noPanelFeedback')}
                      </div>
                    ) : (
                      currentPanelChangeRequests.map((cr) => {
                        const isRework = String(cr.status) === 'Open';
                        return (
                          <div
                            key={cr.id}
                            className={`p-3 rounded-xl border space-y-2 ${
                              isRework
                                ? 'bg-studio-danger-soft border-studio-danger/30'
                                : 'bg-studio-hover border-studio-line-soft'
                            }`}
                          >
                            <div className='flex items-start justify-between gap-1'>
                              <div className='flex items-center gap-1.5'>
                                <div className='w-5 h-5 rounded-full bg-studio-ink text-studio-paper-pure text-xs font-bold flex items-center justify-center'>
                                  PF
                                </div>
                                <div className='text-xs font-bold text-studio-ink'>
                                  {cr.createdByUserId || t('readerView.defaultEditorName')}
                                </div>
                              </div>
                              <span
                                className={`px-1.5 py-0.5 rounded text-xs font-bold font-mono ${
                                  isRework
                                    ? 'bg-studio-danger-soft text-studio-danger'
                                    : 'bg-studio-mint-soft text-studio-success border border-studio-success/40'
                                }`}
                              >
                                {isRework
                                  ? t('readerView.statusNeedsReworkFlag')
                                  : t('readerView.statusApproved')}
                              </span>
                            </div>
                            <p className='text-xs text-studio-ink leading-relaxed'>
                              {cr.description}
                            </p>
                            <div className='flex items-center justify-between pt-1 border-t border-studio-line-soft/60 text-xs'>
                              <span
                                className={
                                  isRework
                                    ? 'text-studio-danger font-semibold'
                                    : 'text-studio-success'
                                }
                              >
                                {isRework
                                  ? t('readerView.waitingArtist', 'Chờ họa sĩ sửa lại')
                                  : t('readerView.statusCompleted')}
                              </span>
                              <span className='text-studio-ink-subtle font-mono'>
                                {formatDateTime(cr.createdAt, {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Keyboard shortcuts footer */}
              <div className='p-3 border-t border-studio-line-soft bg-studio-hover text-center'>
                <div className='text-xs text-studio-ink-subtle'>
                  {t('readerView.shortcutsHint', 'Phím tắt: 1 2 3 chuyển khung tranh')}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
