import React, { useMemo, useState } from 'react';
import { chapterReadinessQueryKey } from '@/shared/lib/chapterQueryKeys';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Select } from '@/shared/ui';
import {
  chapterService,
  type ChapterDto,
  type ScriptCommentDto,
  type ScriptStatus,
  type ScriptVersionRow,
  type ScriptVersionSummaryDto,
} from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import { assignmentService } from '@/services/assignment.service';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import {
  EMPTY_BASE,
  renderRow,
  rowLineId,
  type RowLabels,
} from '@/shared/features/script-versions/versionDiff';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import {
  countVersionComments,
  filterCommentsByVersion,
  type VersionCommentKind,
} from '@/shared/features/script-review/versionCommentFilter';
import {
  ScriptCommentComposer,
  ScriptCommentItemCard,
} from '@/shared/features/script-review/ScriptCommentCard';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Tabs } from '@/shared/ui/Tabs';
import { useToast } from '@/shared/context/ToastContext';
import { EDITOR_DASHBOARD_QUERY_KEY } from '@/roles/editor/hooks/useEditorQueue';
import {
  SubmittedScriptPane,
  type ComposerTarget,
  type LineMarks,
} from '@/shared/features/script-review/SubmittedScriptPane';
import { ChecksTab, type FindingDecision } from '@/roles/editor/views/script-review/ChecksTab';
import { formatDate } from '@/shared/ui/dashboard/format';
import { ScriptBibleSubTab } from '@/roles/editor/views/production/ScriptBibleSubTab';

export interface ScriptTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
  isProducer?: boolean;
  renderBible?: (data: {
    rows: ScriptVersionRow[];
    cast: Awaited<ReturnType<typeof chapterCastService.getChapterCast>> | undefined;
    bible: Awaited<ReturnType<typeof bibleService.getSeriesBible>> | undefined;
    focusEntryId: string | null;
    loading: boolean;
    error: Error | null;
    retry: () => void;
  }) => React.ReactNode;
}

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

const OPEN_FINDING = new Set<string>(OPEN_FINDING_STATUSES);

type ScriptViewMode = 'read' | 'compare';
type CommentTab = 'open' | 'closed' | 'unresolved';

const commentTabOf = (c: ScriptCommentDto): CommentTab =>
  c.status === 'UnresolvedAtFreeze'
    ? 'unresolved'
    : c.status === 'Open' || c.status === 'Reopened'
      ? 'open'
      : 'closed';

export const SubmittedScriptReview: React.FC<ScriptTabProps> = ({
  chapter,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
  isProducer = false,
  renderBible,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const sub = searchParams.get('sub') === 'bible' ? 'bible' : 'script';
  const [focusEntryId, setFocusEntryId] = useState<string | null>(null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const [pickedTab, setPickedTab] = useState<CommentTab | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pickedVersion, setPickedVersion] = useState<{
    chapterId: string;
    versionId: string;
  } | null>(null);
  const [viewMode, setViewMode] = useState<ScriptViewMode>('read');
  const [commentFilter, setCommentFilter] = useState<{
    versionId: string;
    kind: VersionCommentKind;
  } | null>(null);
  const [checksBusy, setChecksBusy] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const setSub = (next: string) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === 'script') params.delete('sub');
        else params.set('sub', next);
        return params;
      },
      { replace: true },
    );

  const scriptStatus: ScriptStatus =
    chapter.scriptStatus ?? (chapter.isScriptFrozen ? 'Frozen' : 'Draft');

  const readinessQuery = useQuery({
    queryKey: chapterReadinessQueryKey(chapter.id),
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
    staleTime: 30 * 1000,
  });
  const hasSubmission = Boolean(chapter.lastSubmittedVersionId);
  const versionsQuery = useQuery({
    queryKey: ['chapter-script-versions', chapter.id],
    queryFn: () => chapterService.getScriptVersions(chapter.id),
    enabled: hasSubmission,
    staleTime: 60 * 1000,
  });
  // Editor chỉ xem các bản Writer đã nộp (bản mới lưu là nháp riêng của Writer)
  const submittedVersions = useMemo(
    () =>
      (versionsQuery.data ?? [])
        .filter((v) => v.submittedAt || v.id === chapter.lastSubmittedVersionId)
        .sort((a, b) => b.versionNumber - a.versionNumber),
    [versionsQuery.data, chapter.lastSubmittedVersionId],
  );
  const selectedVersionId =
    pickedVersion?.chapterId === chapter.id
      ? pickedVersion.versionId
      : (chapter.lastSubmittedVersionId ?? null);
  const isLatestVersion = selectedVersionId === chapter.lastSubmittedVersionId;
  const compareFromId = useMemo(() => {
    const idx = submittedVersions.findIndex((v) => v.id === selectedVersionId);
    const older = idx >= 0 ? submittedVersions[idx + 1] : undefined;
    if (older) return older.id;
    return (isLatestVersion ? chapter.previousSubmittedVersionId : null) ?? EMPTY_BASE;
  }, [submittedVersions, selectedVersionId, isLatestVersion, chapter.previousSubmittedVersionId]);

  const pushedQuery = useQuery({
    queryKey: ['script-version', chapter.id, selectedVersionId],
    queryFn: () => chapterService.getScriptVersion(chapter.id, selectedVersionId!),
    enabled: Boolean(selectedVersionId) && hasSubmission,
    staleTime: 60 * 1000,
  });
  const findingsQuery = useQuery({
    queryKey: ['consistency-findings', chapter.id],
    queryFn: () => assignmentService.fetchConsistencyFindings(chapter.id),
    enabled: hasSubmission,
    staleTime: 30 * 1000,
  });
  const commentsQuery = useQuery({
    queryKey: ['script-comments', chapter.id],
    queryFn: () => chapterService.getScriptComments(chapter.id),
    staleTime: 30 * 1000,
  });
  const castQuery = useQuery({
    queryKey: ['chapter-cast', chapter.id],
    queryFn: () => chapterCastService.getChapterCast(chapter.id),
    staleTime: 30 * 1000,
  });
  const bibleQuery = useQuery({
    queryKey: ['bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: Boolean(seriesId),
    staleTime: 30 * 1000,
  });

  const pushed = pushedQuery.data ?? null;
  const comments = useMemo(() => commentsQuery.data ?? [], [commentsQuery.data]);
  const selectedVersion = useMemo(
    () => submittedVersions.find((v) => v.id === selectedVersionId) ?? null,
    [submittedVersions, selectedVersionId],
  );
  const activeCommentFilter =
    commentFilter && selectedVersionId && commentFilter.versionId === selectedVersionId
      ? commentFilter.kind
      : null;
  const versionCounts = useMemo(
    () =>
      selectedVersionId
        ? countVersionComments(comments, selectedVersionId)
        : { openCount: 0, resolvedCount: 0 },
    [comments, selectedVersionId],
  );
  const liveComments = useMemo(() => comments.filter((c) => !c.withdrawnAt), [comments]);
  const tabCounts = useMemo(() => {
    const counts: Record<CommentTab, number> = { open: 0, closed: 0, unresolved: 0 };
    for (const c of liveComments) counts[commentTabOf(c)] += 1;
    return counts;
  }, [liveComments]);
  // Chưa chọn thì mở nhóm đầu tiên có góp ý (kịch bản đã khoá không còn góp ý mở).
  const commentTab =
    pickedTab ??
    (['open', 'closed', 'unresolved'] as const).find((tab) => tabCounts[tab] > 0) ??
    'open';
  const displayedTab =
    activeCommentFilter === 'resolved' ? 'closed' : (activeCommentFilter ?? commentTab);
  const visibleComments = useMemo(
    () =>
      activeCommentFilter && selectedVersionId
        ? filterCommentsByVersion(comments, selectedVersionId, activeCommentFilter)
        : liveComments.filter((c) => commentTabOf(c) === commentTab),
    [comments, liveComments, commentTab, activeCommentFilter, selectedVersionId],
  );
  const canComment =
    (isEditor || isProducer) && scriptStatus !== 'Frozen' && Boolean(pushed) && isLatestVersion;
  const findings = useMemo(() => findingsQuery.data ?? [], [findingsQuery.data]);
  const openFindingCount = findings.filter((f) => OPEN_FINDING.has(String(f.status))).length;

  const labels: RowLabels = useMemo(
    () => ({
      page: (n) => t('production.scriptTab.rowPage', { n }, `Trang ${n}`),
      panel: (n) => t('production.scriptTab.rowPanel', { n }, `K${n}`),
      caption: t('production.scriptTab.caption', 'Lời dẫn'),
      sfx: t('production.scriptTab.sfx', 'SFX'),
      thought: t('production.scriptTab.thought', 'Suy nghĩ'),
    }),
    [t],
  );
  const renderText = (row: ScriptVersionRow) => renderRow(row, labels);
  const rows = useMemo(() => pushed?.rows ?? [], [pushed]);

  const marks = useMemo(() => {
    const map = new Map<string, LineMarks>();
    for (const c of comments) {
      if (!c.scriptLineId || (c.status !== 'Open' && c.status !== 'Reopened')) continue;
      const m = map.get(c.scriptLineId) ?? { comments: 0, findings: [] };
      m.comments += 1;
      map.set(c.scriptLineId, m);
    }
    return map;
  }, [comments]);

  const openComments = comments.filter((c) => c.status === 'Open' || c.status === 'Reopened');

  const lineIds = useMemo(() => new Set(rows.map((r) => rowLineId(r)).filter(Boolean)), [rows]);
  const rowByLineId = useMemo(() => {
    const map = new Map<string, ScriptVersionRow>();
    for (const r of rows) {
      const id = rowLineId(r);
      if (id) map.set(id, r);
    }
    return map;
  }, [rows]);

  const locateLabel = (lineId: string | null | undefined) => {
    const row = lineId ? rowByLineId.get(lineId) : undefined;
    if (!row) return t('production.scriptTab.locationGeneral', 'Góp ý chung');
    return row.panel > 0
      ? t(
          'production.scriptTab.locationRow',
          { page: row.page, panel: row.panel },
          `Trang ${row.page} · Panel ${row.panel}`,
        )
      : t('production.scriptTab.locationPage', { page: row.page }, `Trang ${row.page}`);
  };

  const versionLabel = (v: ScriptVersionSummaryDto) => {
    const base = t(
      'production.scriptTab.versionOption',
      { n: v.versionNumber, date: formatDate(v.submittedAt || v.createdAt) },
      `Bản ${v.versionNumber} · ${formatDate(v.submittedAt || v.createdAt)}`,
    );
    if (v.source === 'Import')
      return `${base} · ${t('production.scriptStudio.versions.sourceImport')}`;
    if (v.source === 'Restore' && v.restoredFromVersionNumber != null)
      return `${base} · ${t('production.scriptStudio.versions.sourceRestore', { n: v.restoredFromVersionNumber })}`;
    return base;
  };

  const handleWithdrawComment = async (commentId: string) => {
    try {
      await chapterService.withdrawScriptComment(chapter.id, commentId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['script-comments', chapter.id] }),
        queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] }),
      ]);
      toast.success(t('production.scriptTab.commentWithdrawn', 'Đã rút góp ý'));
    } catch (err) {
      toast.danger(
        t('common.error', 'Lỗi'),
        errorText(err, t('production.scriptTab.withdrawFailed', 'Không rút được góp ý')),
      );
    }
  };

  const runChecksAction = async (key: string, action: () => Promise<void>, failText: string) => {
    setChecksBusy(key);
    try {
      await action();
    } catch (err) {
      toast.danger(t('common.error', 'Lỗi'), errorText(err, failText));
    } finally {
      setChecksBusy(null);
    }
  };

  const handleRunCheck = () =>
    void runChecksAction(
      'consistency',
      async () => {
        const res = await assignmentService.runConsistencyCheck(chapter.id);
        queryClient.setQueryData(['consistency-findings', chapter.id], res.findings ?? []);
        setCheckedAt(res.checkedAt);
      },
      t('production.scriptTab.checkFailed', 'Không chạy được kiểm tra nhất quán'),
    );

  const handleTriage = (f: ConsistencyFindingDto, decision: FindingDecision, note?: string) =>
    void runChecksAction(
      f.id,
      async () => {
        const updated = await assignmentService.triageConsistencyFinding(
          chapter.id,
          f.id,
          decision,
          note,
        );
        queryClient.setQueryData<ConsistencyFindingDto[]>(
          ['consistency-findings', chapter.id],
          (list) => (list ?? []).map((x) => (x.id === updated.id ? updated : x)),
        );
      },
      t('production.scriptTab.triageFailed', 'Không lưu được phân loại'),
    );

  const handleFindingToComment = (f: ConsistencyFindingDto) => {
    const row = f.scriptLineId ? rowByLineId.get(f.scriptLineId) : undefined;
    if (!row || !f.scriptLineId || !canComment) return;
    setViewMode('read');
    setActiveLineId(f.scriptLineId);
    setComposer({
      scriptLineId: f.scriptLineId,
      quotedText: renderText(row),
      initialText: f.message,
    });
  };

  const handleSaveComment = async (text: string) => {
    if (!canComment || isSaving) return;
    setIsSaving(true);
    try {
      await chapterService.addScriptComment(chapter.id, {
        scriptLineId: composer?.scriptLineId,
        quotedText: composer?.quotedText,
        body: text,
      });
      setComposer(null);
      setComposerKey((k) => k + 1);
      setPickedTab('open');
      setCommentFilter(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['script-comments', chapter.id] }),
        queryClient.invalidateQueries({ queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] }),
      ]);
      toast.success(t('production.scriptTab.commentSaved', 'Đã gửi góp ý'));
    } catch (err) {
      toast.danger(
        t('common.error', 'Lỗi'),
        errorText(err, t('production.scriptTab.commentFailed', 'Không gửi được góp ý')),
      );
    } finally {
      setIsSaving(false);
    }
  };

  const bibleSummary = readinessQuery.data?.bible;
  const notCanonCount = bibleSummary
    ? bibleSummary.pendingApprovalCount +
      bibleSummary.missingArtCount +
      bibleSummary.missingDefinitionCount +
      bibleSummary.reworkCount
    : null;

  const writerName = pushed?.version?.authorName || null;

  return (
    <div
      className='space-y-3 max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 max-sm:[&_select]:min-h-10 max-sm:[&_summary]:min-h-10'
      data-testid='editor-script-tab'
    >
      <div className='flex flex-wrap items-center gap-3'>
        <Tabs
          idPrefix='script-section'
          aria-label={t('production.scriptTab.subTabs', 'Kịch bản hoặc Series Bible')}
          value={sub}
          onChange={setSub}
          items={[
            { id: 'script', label: t('production.scriptTab.script', 'Kịch bản') },
            {
              id: 'bible',
              label: t('production.scriptTab.bible', 'Series Bible'),
            },
          ]}
        />
        {notCanonCount !== null && (
          <span className='text-xs text-studio-ink-subtle'>
            {notCanonCount > 0
              ? t(
                  'production.scriptTab.bibleNotCanon',
                  { count: notCanonCount },
                  `${notCanonCount} mục Bible dùng trong chương chưa có canon`,
                )
              : t(
                  'production.scriptTab.bibleAllCanon',
                  'Mọi mục Bible dùng trong chương đã có canon',
                )}
          </span>
        )}
      </div>

      <div
        role='tabpanel'
        id={`script-section-panel-${sub}`}
        aria-labelledby={`script-section-tab-${sub}`}
      >
        {sub === 'bible' ? (
          renderBible ? (
            renderBible({
              rows,
              cast: castQuery.data,
              bible: bibleQuery.data,
              focusEntryId,
              loading: castQuery.isLoading || bibleQuery.isLoading,
              error: castQuery.error || bibleQuery.error,
              retry: () => {
                void castQuery.refetch();
                void bibleQuery.refetch();
              },
            })
          ) : (
            <ScriptBibleSubTab
              chapter={chapter}
              workspaceId={workspaceId}
              seriesId={seriesId}
              currentUserId={currentUserId}
              isEditor={isEditor}
              cast={castQuery.data ?? null}
              isCastLoading={castQuery.isLoading}
              castError={castQuery.error}
              onRetryCast={() => castQuery.refetch()}
              bible={bibleQuery.data ?? null}
              isBibleLoading={bibleQuery.isLoading}
              bibleError={bibleQuery.error}
              onRetryBible={() => bibleQuery.refetch()}
              focusEntryId={focusEntryId}
            />
          )
        ) : !hasSubmission ||
          (versionsQuery.error as { status?: number } | null)?.status === 409 ? (
          <EmptyState title={t('features.scriptReview.comment.firstDraft')} />
        ) : (
          <div className='grid grid-cols-1 border border-studio-ink bg-studio-paper-pure lg:grid-cols-[minmax(0,1fr)_360px]'>
            <section className='min-w-0 overflow-hidden'>
              <header className='flex flex-wrap items-center gap-3 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-2.5'>
                <div className='flex items-center gap-2'>
                  {scriptStatus === 'Frozen' && (
                    <StatusText tone='done'>{t('common.status.scriptFrozen')}</StatusText>
                  )}
                  {scriptStatus === 'InReview' && (
                    <StatusText tone='todo'>{t('production.scriptTab.status.inReview')}</StatusText>
                  )}
                </div>
                <div className='flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-2 text-xs text-studio-ink-subtle'>
                  {writerName && <span>{`Writer ${writerName}`}</span>}
                  {submittedVersions.length > 0 && (
                    <Select
                      aria-label={t('production.scriptTab.versionLabel', 'Phiên bản')}
                      value={selectedVersionId ?? ''}
                      onChange={(e) => {
                        setPickedVersion({ chapterId: chapter.id, versionId: e.target.value });
                        setCommentFilter(null);
                        setComposer(null);
                        setActiveLineId(null);
                      }}
                      className='min-w-0 w-auto max-w-full text-xs'
                    >
                      {submittedVersions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {versionLabel(v)}
                        </option>
                      ))}
                    </Select>
                  )}
                  {selectedVersion &&
                    (versionCounts.openCount > 0 || versionCounts.resolvedCount > 0) && (
                      <div
                        className='flex items-center gap-1.5'
                        data-testid='version-comment-counts'
                      >
                        {versionCounts.openCount > 0 ? (
                          <Button
                            size='sm'
                            variant='ghost'
                            data-testid='version-open-comments-btn'
                            aria-pressed={activeCommentFilter === 'open'}
                            onClick={() =>
                              setCommentFilter(
                                activeCommentFilter === 'open'
                                  ? null
                                  : { versionId: selectedVersion.id, kind: 'open' },
                              )
                            }
                          >
                            {t('production.scriptStudio.versions.openComments', {
                              n: versionCounts.openCount,
                            })}
                          </Button>
                        ) : null}
                        {versionCounts.resolvedCount > 0 ? (
                          <Button
                            size='sm'
                            variant='ghost'
                            data-testid='version-resolved-comments-btn'
                            aria-pressed={activeCommentFilter === 'resolved'}
                            onClick={() =>
                              setCommentFilter(
                                activeCommentFilter === 'resolved'
                                  ? null
                                  : { versionId: selectedVersion.id, kind: 'resolved' },
                              )
                            }
                          >
                            {t('production.scriptStudio.versions.resolvedComments', {
                              n: versionCounts.resolvedCount,
                            })}
                          </Button>
                        ) : null}
                      </div>
                    )}
                  <Tabs
                    idPrefix='script-mode'
                    className='sm:ml-auto'
                    aria-label={t('production.scriptTab.viewModeAria', 'Cách xem kịch bản')}
                    value={viewMode}
                    onChange={(id) => setViewMode(id === 'compare' ? 'compare' : 'read')}
                    items={[
                      { id: 'read', label: t('production.scriptTab.viewRead', 'Bản nộp') },
                      {
                        id: 'compare',
                        label: t('production.scriptTab.viewCompare', 'So với bản nộp trước'),
                      },
                    ]}
                  />
                </div>
              </header>
              <div
                role='tabpanel'
                id={`script-mode-panel-${viewMode}`}
                aria-labelledby={`script-mode-tab-${viewMode}`}
              >
                {scriptStatus === 'Draft' && isLatestVersion && pushed && (
                  <div className='mx-auto max-w-[740px] px-4 pt-4'>
                    <Alert
                      tone='warning'
                      title={t('features.scriptReview.comment.draftBanner', {
                        n: pushed.version.versionNumber,
                      })}
                    />
                  </div>
                )}
                {versionsQuery.isError && (
                  <div className='px-4 pt-3'>
                    <Alert
                      tone='danger'
                      title={t(
                        'production.scriptTab.versionsError',
                        'Không tải được danh sách phiên bản',
                      )}
                      action={
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => versionsQuery.refetch()}
                        >
                          {t('production.retry', 'Thử lại')}
                        </Button>
                      }
                    >
                      {errorText(versionsQuery.error, '')}
                    </Alert>
                  </div>
                )}
                {!isLatestVersion && (
                  <p
                    className='border-b border-studio-line-soft px-4 py-2 text-xs text-studio-ink-subtle'
                    data-testid='script-old-version-notice'
                  >
                    {t(
                      'production.scriptTab.oldVersionNotice',
                      'Đang xem bản nộp cũ · chỉ góp ý trên bản nộp mới nhất.',
                    )}
                  </p>
                )}
                {viewMode === 'compare' && selectedVersionId ? (
                  <div className='p-3'>
                    <ScriptVersionDiff
                      key={`${compareFromId}>${selectedVersionId}`}
                      chapterId={chapter.id}
                      defaultFromId={compareFromId}
                      defaultToId={selectedVersionId}
                      allowWorkingCopy={false}
                      hideSelectors
                    />
                  </div>
                ) : pushedQuery.isLoading ? (
                  <div className='space-y-2 p-4'>
                    <Skeleton className='h-4 w-2/3' />
                    <Skeleton className='h-4 w-1/2' />
                    <Skeleton className='h-4 w-3/4' />
                  </div>
                ) : pushedQuery.isError ? (
                  <div className='p-4'>
                    <Alert
                      tone='danger'
                      title={t('production.scriptTab.loadError', 'Không tải được kịch bản')}
                      action={
                        <Button size='sm' variant='secondary' onClick={() => pushedQuery.refetch()}>
                          {t('production.retry', 'Thử lại')}
                        </Button>
                      }
                    >
                      {errorText(pushedQuery.error, '')}
                    </Alert>
                  </div>
                ) : (
                  <div className='p-4'>
                    <SubmittedScriptPane
                      variant='review'
                      rows={rows}
                      renderText={renderText}
                      marks={marks}
                      comments={comments}
                      canComment={canComment}
                      activeLineId={activeLineId}
                      onSelectLine={setActiveLineId}
                      composer={canComment ? composer : null}
                      onStartComment={setComposer}
                      writerName={writerName}
                      cast={castQuery.data ?? null}
                      bibleEntries={bibleQuery.data?.entries ?? null}
                      onSelectEntity={(entryId: string) => {
                        setFocusEntryId(entryId);
                        setSub('bible');
                      }}
                    />
                  </div>
                )}
              </div>
            </section>

            <aside className='flex min-w-0 flex-col overflow-hidden border-t border-studio-line-soft lg:border-t-0 lg:border-l lg:sticky lg:top-3 lg:self-start lg:max-h-[calc(100dvh-1.5rem)]'>
              <div className='shrink-0 space-y-2 border-b border-studio-line p-4'>
                <h3 className='flex items-center gap-2 text-base font-bold text-studio-ink'>
                  {t('production.scriptTab.commentsHeading')}
                </h3>
                {scriptStatus === 'InReview' && (
                  <p className='text-xs text-studio-ink-muted' data-testid='script-status-block'>
                    {openComments.length > 0
                      ? t('production.scriptTab.statusOpen', { count: openComments.length })
                      : t('production.scriptTab.statusClear')}
                  </p>
                )}
                {liveComments.length > 0 && (
                  <Tabs
                    idPrefix='script-comments'
                    className='[&_button]:px-2'
                    aria-label={t('production.scriptTab.tabsAria')}
                    value={displayedTab}
                    onChange={(id) => {
                      setPickedTab(id as CommentTab);
                      setCommentFilter(null);
                    }}
                    items={[
                      { id: 'open', label: t('production.scriptTab.tabOpen') },
                      { id: 'closed', label: t('production.scriptTab.tabClosed') },
                      { id: 'unresolved', label: t('production.scriptTab.tabUnresolved') },
                    ].map(({ id, label }) => ({
                      id,
                      label:
                        label +
                        (tabCounts[id as CommentTab] ? ` (${tabCounts[id as CommentTab]})` : ''),
                    }))}
                  />
                )}
              </div>
              <div className='min-h-0 flex-1 overflow-y-auto'>
                {(castQuery.error || bibleQuery.error) && (
                  <Alert
                    tone='danger'
                    title={(castQuery.error || bibleQuery.error)?.message}
                    action={
                      <Button
                        onClick={() => {
                          void castQuery.refetch();
                          void bibleQuery.refetch();
                        }}
                      >
                        {t('production.retry')}
                      </Button>
                    }
                  />
                )}
                <section
                  className='p-4'
                  data-testid='script-comments-section'
                  role={liveComments.length ? 'tabpanel' : undefined}
                  id={`script-comments-panel-${displayedTab}`}
                  aria-labelledby={
                    liveComments.length ? `script-comments-tab-${displayedTab}` : undefined
                  }
                >
                  {commentsQuery.isLoading ? (
                    <Skeleton className='h-16 w-full' />
                  ) : commentsQuery.isError ? (
                    <Alert
                      tone='danger'
                      title={t('production.scriptTab.commentsError', 'Không tải được góp ý')}
                      action={
                        <Button
                          size='sm'
                          variant='secondary'
                          onClick={() => commentsQuery.refetch()}
                        >
                          {t('production.retry', 'Thử lại')}
                        </Button>
                      }
                    >
                      {errorText(commentsQuery.error, '')}
                    </Alert>
                  ) : (
                    <div className='space-y-3'>
                      {activeCommentFilter && selectedVersion && (
                        <div
                          data-testid='script-comments-filter'
                          className='flex items-center justify-between gap-2 border-l border-studio-line py-1 pl-3 text-xs text-studio-ink-muted'
                        >
                          <span className='font-semibold'>
                            {t(
                              activeCommentFilter === 'open'
                                ? 'production.scriptStudio.versions.commentFilterOpen'
                                : 'production.scriptStudio.versions.commentFilterResolved',
                              { n: selectedVersion.versionNumber },
                            )}
                          </span>
                          <Button
                            size='sm'
                            variant='ghost'
                            data-testid='clear-version-comment-filter-btn'
                            onClick={() => setCommentFilter(null)}
                          >
                            {t('features.scriptReview.clearVersionFilter')}
                          </Button>
                        </div>
                      )}
                      {visibleComments.length === 0 ? (
                        <p className='text-xs text-studio-ink-subtle'>
                          {t('production.scriptTab.noComments', 'Chưa có góp ý.')}
                        </p>
                      ) : (
                        visibleComments.map((c) => (
                          <ScriptCommentItemCard
                            key={c.id}
                            comment={c}
                            frozen={scriptStatus === 'Frozen'}
                            onReopenComment={async (id, reason) => {
                              await chapterService.reopenScriptComment(chapter.id, id, reason);
                              await queryClient.invalidateQueries({
                                queryKey: ['script-comments', chapter.id],
                              });
                            }}
                            currentUserId={currentUserId ?? undefined}
                            onWithdrawComment={handleWithdrawComment}
                            isSelected={Boolean(c.scriptLineId && c.scriptLineId === activeLineId)}
                            onSelect={(cm) =>
                              cm.scriptLineId && lineIds.has(cm.scriptLineId)
                                ? setActiveLineId(cm.scriptLineId)
                                : undefined
                            }
                          />
                        ))
                      )}
                    </div>
                  )}
                </section>

                <details className='group border-t border-studio-line'>
                  <summary className='flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-sm font-bold text-studio-ink [&::-webkit-details-marker]:hidden'>
                    <ChevronRight
                      className='h-4 w-4 text-studio-ink-subtle transition-transform group-open:rotate-90'
                      aria-hidden='true'
                    />
                    {t('production.scriptTab.charactersPanelTitle')}
                    {Boolean(castQuery.data?.entities.length) && (
                      <span className='text-xs text-studio-ink-muted'>
                        {castQuery.data?.entities.length}
                      </span>
                    )}
                  </summary>
                  <div className='px-4 pb-4'>
                    {(castQuery.data?.entities ?? []).length === 0 ? (
                      <p className='text-xs text-studio-ink-subtle'>
                        {t(
                          'production.scriptTab.noCharactersFound',
                          'Không tìm thấy nhân vật nào.',
                        )}
                      </p>
                    ) : (
                      <div className='space-y-1.5'>
                        {(castQuery.data?.entities ?? []).map((char) => {
                          const hasCanon = Boolean(
                            char.isCanonLocked || char.boundRevision?.isCanonLocked,
                          );
                          return (
                            <Button
                              size='sm'
                              variant='ghost'
                              key={char.bibleEntryId || char.name}
                              type='button'
                              onClick={() => {
                                if (char.bibleEntryId) setFocusEntryId(char.bibleEntryId);
                                setSub('bible');
                              }}
                              className='w-full flex items-center justify-between gap-2 border-b border-studio-line-soft py-2 text-left text-xs hover:bg-studio-hover'
                            >
                              <span className='font-semibold text-studio-ink truncate'>
                                {char.name}
                              </span>
                              {/* Mục quần chúng được miễn Canon (spec V3 §5.4), không báo "Chưa có Canon". */}
                              {char.isCrowd && !hasCanon ? (
                                <span>{t('bible.crowd.badge')}</span>
                              ) : (
                                <StatusText tone={hasCanon ? 'done' : 'waiting'}>
                                  {hasCanon
                                    ? t('production.scriptTab.canonReady', 'Đã có canon')
                                    : t('production.scriptTab.canonMissing', 'Chưa canon')}
                                </StatusText>
                              )}
                            </Button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </details>

                <details
                  className='group border-t border-studio-line'
                  data-testid='script-checks-section'
                >
                  <summary className='flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-sm font-bold text-studio-ink [&::-webkit-details-marker]:hidden'>
                    <ChevronRight
                      className='h-4 w-4 text-studio-ink-subtle transition-transform group-open:rotate-90'
                      aria-hidden='true'
                    />
                    {findingsQuery.isSuccess && openFindingCount > 0
                      ? t(
                          'production.scriptTab.checksTitle',
                          { count: openFindingCount },
                          `Kiểm tra nhất quán · ${openFindingCount} đang mở`,
                        )
                      : t('production.scriptTab.checksTitlePlain', 'Kiểm tra nhất quán')}
                  </summary>
                  {findingsQuery.isLoading ? (
                    <div className='px-4 pb-4'>
                      <Skeleton className='h-16 w-full' />
                    </div>
                  ) : findingsQuery.isError ? (
                    <div className='px-4 pb-4'>
                      <Alert
                        tone='danger'
                        title={t(
                          'production.scriptTab.findingsError',
                          'Không tải được kết quả kiểm tra',
                        )}
                        action={
                          <Button
                            size='sm'
                            variant='secondary'
                            onClick={() => findingsQuery.refetch()}
                          >
                            {t('production.retry', 'Thử lại')}
                          </Button>
                        }
                      >
                        {errorText(findingsQuery.error, '')}
                      </Alert>
                    </div>
                  ) : (
                    <ChecksTab
                      chapter={chapter}
                      cast={castQuery.data ?? null}
                      findings={findings}
                      locateLabel={locateLabel}
                      onSelectAnchor={(key) => {
                        if (key.startsWith('line:')) setActiveLineId(key.slice(5));
                      }}
                      canTriage={isEditor}
                      canComment={canComment}
                      isProducer={isProducer}
                      busy={checksBusy}
                      onRunCheck={handleRunCheck}
                      checkedAt={checkedAt}
                      onTriage={handleTriage}
                      onFindingToComment={handleFindingToComment}
                    />
                  )}
                </details>
              </div>
              {canComment && (
                <div className='shrink-0 border-t border-studio-line bg-studio-zone p-4'>
                  <ScriptCommentComposer
                    key={composerKey}
                    autoFocus={false}
                    busy={isSaving}
                    initialText={composer?.initialText}
                    quotedText={composer?.quotedText}
                    hint={t('production.scriptTab.pickLine')}
                    onSave={(text) => void handleSaveComment(text)}
                    onCancel={() => setComposer(null)}
                  />
                </div>
              )}
            </aside>
          </div>
        )}
      </div>
    </div>
  );
};
