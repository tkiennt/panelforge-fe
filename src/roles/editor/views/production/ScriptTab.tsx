import React, { useMemo, useState } from 'react';
import { chapterReadinessQueryKey } from '@/shared/lib/chapterQueryKeys';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  chapterService,
  type ChapterDto,
  type ScriptStatus,
  type ScriptVersionRow,
} from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import { assignmentService } from '@/services/assignment.service';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import { buildScriptReviewUrl } from '@/app/routePaths';
import {
  EMPTY_BASE,
  renderRow,
  rowLineId,
  type RowLabels,
} from '@/shared/features/script-versions/versionDiff';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import { ScriptCommentItemCard } from '@/shared/features/script-review/ScriptCommentCard';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { useToast } from '@/shared/context/ToastContext';
import { EDITOR_DASHBOARD_QUERY_KEY } from '@/roles/editor/hooks/useEditorQueue';
import {
  SubmittedScriptPane,
  type ComposerTarget,
  type LineMarks,
} from '@/roles/editor/views/script-review/SubmittedScriptPane';
import { ChecksTab, type FindingDecision } from '@/roles/editor/views/script-review/ChecksTab';
import { formatDate } from '@/shared/ui/dashboard/format';
import { ScriptBibleSubTab } from './ScriptBibleSubTab';

export interface ScriptTabProps {
  chapter: ChapterDto;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isEditor: boolean;
}

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

const OPEN_FINDING = new Set<string>(OPEN_FINDING_STATUSES);

type ScriptViewMode = 'read' | 'compare';

export const ScriptTab: React.FC<ScriptTabProps> = ({
  chapter,
  workspaceId,
  seriesId,
  currentUserId,
  isEditor,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const sub = searchParams.get('sub') === 'bible' ? 'bible' : 'script';
  const [focusEntryId, setFocusEntryId] = useState<string | null>(null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pickedVersion, setPickedVersion] = useState<{
    chapterId: string;
    versionId: string;
  } | null>(null);
  const [viewMode, setViewMode] = useState<ScriptViewMode>('read');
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
  const hasSubmission = Boolean(chapter.lastSubmittedVersionId) && scriptStatus !== 'Draft';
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
  const canComment = isEditor && scriptStatus === 'InReview' && Boolean(pushed) && isLatestVersion;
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
      if (!c.scriptLineId || c.resolvedAt || c.withdrawnAt) continue;
      const m = map.get(c.scriptLineId) ?? { comments: 0, findings: [] };
      m.comments += 1;
      map.set(c.scriptLineId, m);
    }
    return map;
  }, [comments]);

  const openComments = comments.filter((c) => !c.resolvedAt && !c.withdrawnAt);

  const lineIds = useMemo(() => new Set(rows.map((r) => rowLineId(r)).filter(Boolean)), [rows]);
  const rowByLineId = useMemo(() => {
    const map = new Map<string, ScriptVersionRow>();
    for (const r of rows) {
      const id = rowLineId(r);
      if (id) map.set(id, r);
    }
    return map;
  }, [rows]);

  const locateLabel = (_sceneId: string | null | undefined, lineId: string | null | undefined) => {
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

  const versionLabel = (v: {
    versionNumber: number;
    submittedAt?: string | null;
    createdAt: string;
  }) =>
    t(
      'production.scriptTab.versionOption',
      { n: v.versionNumber, date: formatDate(v.submittedAt || v.createdAt) },
      `Bản ${v.versionNumber} · ${formatDate(v.submittedAt || v.createdAt)}`,
    );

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
    if (!canComment || !composer || isSaving) return;
    setIsSaving(true);
    try {
      await chapterService.addScriptComment(chapter.id, {
        sceneId: null,
        scriptLineId: composer.scriptLineId,
        quotedText: composer.quotedText,
        body: text,
      });
      setComposer(null);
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

  const statusChip = (() => {
    if (scriptStatus === 'Frozen')
      return {
        label: t('production.scriptTab.status.frozen', 'Đã khoá'),
        className:
          'bg-studio-hover dark:bg-stone-800 text-studio-ink-muted dark:text-stone-300 border-studio-line-soft dark:border-stone-700',
      };
    if (scriptStatus === 'InReview')
      return {
        label: t('production.scriptTab.status.inReview', 'Chờ bạn duyệt'),
        className:
          'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    return null;
  })();

  const writerName = pushed?.version?.authorName || null;

  return (
    <div className='space-y-3' data-testid='editor-script-tab'>
      <div className='flex flex-wrap items-center gap-3'>
        <SegTabs
          aria-label={t('production.scriptTab.subTabs', 'Kịch bản hoặc Series Bible')}
          value={sub}
          onChange={setSub}
          items={[
            { id: 'script', label: t('production.scriptTab.script', 'Kịch bản') },
            {
              id: 'bible',
              label: t('production.scriptTab.bible', 'Series Bible'),
              count:
                notCanonCount && notCanonCount > 0 ? (
                  <span className='rounded-full bg-amber-100 dark:bg-amber-950/40 px-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300'>
                    {notCanonCount}
                  </span>
                ) : undefined,
            },
          ]}
        />
        {notCanonCount !== null && (
          <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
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

      {sub === 'bible' ? (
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
      ) : scriptStatus === 'Draft' ||
        (!chapter.lastSubmittedVersionId && !pushedQuery.isLoading) ? (
        <EmptyState
          title={
            writerName
              ? t(
                  'production.scriptTab.draftWithWriter',
                  { name: writerName },
                  `Writer ${writerName} đang viết kịch bản`,
                )
              : t('production.scriptTab.draft', 'Writer đang viết kịch bản')
          }
          description={t('production.scriptTab.draftDesc', 'Chưa có bản nộp để duyệt.')}
        />
      ) : (
        <div className='grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px] items-start'>
          <section className='min-w-0 rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900'>
            <header className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft dark:border-stone-800 px-4 py-2.5'>
              <div className='flex items-center gap-2'>
                <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100'>
                  {t('production.scriptTab.script', 'Kịch bản')}
                </h3>
                {statusChip && (
                  <span
                    className={cn(
                      'rounded-full border px-2 py-px text-xs font-medium',
                      statusChip.className,
                    )}
                  >
                    {statusChip.label}
                  </span>
                )}
              </div>
              <div className='flex flex-wrap items-center gap-2 text-xs text-studio-ink-subtle dark:text-stone-400'>
                {writerName && <span>{`Writer ${writerName}`}</span>}
                {submittedVersions.length > 0 && (
                  <select
                    aria-label={t('production.scriptTab.versionLabel', 'Phiên bản')}
                    value={selectedVersionId ?? ''}
                    onChange={(e) => {
                      setPickedVersion({ chapterId: chapter.id, versionId: e.target.value });
                      setComposer(null);
                      setActiveLineId(null);
                    }}
                    className='rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-xs text-studio-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200'
                  >
                    {submittedVersions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {versionLabel(v)}
                      </option>
                    ))}
                  </select>
                )}
                <SegTabs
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
            {versionsQuery.isError && (
              <div className='px-4 pt-3'>
                <Alert
                  tone='danger'
                  title={t(
                    'production.scriptTab.versionsError',
                    'Không tải được danh sách phiên bản',
                  )}
                  action={
                    <Button size='sm' variant='secondary' onClick={() => versionsQuery.refetch()}>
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
                className='border-b border-studio-line-soft px-4 py-2 text-xs text-studio-ink-subtle dark:border-stone-800 dark:text-stone-400'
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
              <SubmittedScriptPane
                variant='embedded'
                rows={rows}
                renderText={renderText}
                marks={marks}
                comments={comments}
                canComment={canComment}
                activeLineId={activeLineId}
                onSelectLine={setActiveLineId}
                composer={canComment ? composer : null}
                onStartComment={setComposer}
                onSaveComment={(text) => void handleSaveComment(text)}
                onCancelComment={() => setComposer(null)}
                writerName={writerName}
                cast={castQuery.data ?? null}
                bibleEntries={bibleQuery.data?.entries ?? null}
                onSelectEntity={(entryId: string) => {
                  setFocusEntryId(entryId);
                  setSub('bible');
                }}
              />
            )}
          </section>

          <aside className='space-y-3 lg:sticky lg:top-3'>
            <section className='rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 p-4'>
              <div className='mb-2 flex items-center justify-between gap-2'>
                <h3 className='text-sm font-bold text-studio-ink dark:text-stone-100'>
                  {t('production.scriptTab.charactersPanelTitle', 'Nhân vật trong chương')}
                </h3>
                <span className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                  {(castQuery.data?.entities ?? []).length}
                </span>
              </div>
              {(castQuery.data?.entities ?? []).length === 0 ? (
                <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                  {t('production.scriptTab.noCharactersFound', 'Không tìm thấy nhân vật nào.')}
                </p>
              ) : (
                <div className='space-y-1.5'>
                  {(castQuery.data?.entities ?? []).map((char) => {
                    const hasCanon = Boolean(
                      char.isCanonLocked || char.boundRevision?.isCanonLocked,
                    );
                    return (
                      <button
                        key={char.bibleEntryId || char.name}
                        type='button'
                        onClick={() => {
                          if (char.bibleEntryId) setFocusEntryId(char.bibleEntryId);
                          setSub('bible');
                        }}
                        className='w-full flex items-center justify-between gap-2 rounded-lg border border-studio-line-soft/80 bg-studio-paper-warm/50 px-2.5 py-1.5 text-left text-xs hover:border-orange-300 hover:bg-studio-accent-soft/40 dark:border-stone-800 dark:bg-stone-800/50 cursor-pointer transition-colors'
                      >
                        <span className='font-semibold text-studio-ink dark:text-stone-100 truncate'>
                          {char.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                            hasCanon
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          }`}
                        >
                          {hasCanon
                            ? t('production.scriptTab.canonReady', 'Đã có canon')
                            : t('production.scriptTab.canonMissing', 'Chưa canon')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className='rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 p-4'>
              <h3 className='mb-2 text-sm font-bold text-studio-ink dark:text-stone-100'>
                {t(
                  'production.scriptTab.commentsTitle',
                  { count: openComments.length },
                  `Góp ý · ${openComments.length} đang mở`,
                )}
              </h3>
              {commentsQuery.isLoading ? (
                <Skeleton className='h-16 w-full' />
              ) : commentsQuery.isError ? (
                <Alert
                  tone='danger'
                  title={t('production.scriptTab.commentsError', 'Không tải được góp ý')}
                  action={
                    <Button size='sm' variant='secondary' onClick={() => commentsQuery.refetch()}>
                      {t('production.retry', 'Thử lại')}
                    </Button>
                  }
                >
                  {errorText(commentsQuery.error, '')}
                </Alert>
              ) : (
                <div className='space-y-2'>
                  {canComment && !composer && (
                    <p className='text-xs text-studio-ink-subtle dark:text-stone-400'>
                      {t('production.scriptTab.pickLine', 'Bấm một dòng kịch bản để góp ý.')}
                    </p>
                  )}
                  {comments.length === 0 ? (
                    <p className='text-xs text-studio-ink-faint dark:text-stone-500'>
                      {t('production.scriptTab.noComments', 'Chưa có góp ý.')}
                    </p>
                  ) : (
                    comments
                      .filter((c) => !c.withdrawnAt)
                      .map((c) => (
                        <ScriptCommentItemCard
                          key={c.id}
                          comment={c}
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

            <details
              className='group rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure dark:border-stone-800 dark:bg-stone-900'
              data-testid='script-checks-section'
            >
              <summary className='flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-sm font-bold text-studio-ink dark:text-stone-100 [&::-webkit-details-marker]:hidden'>
                <ChevronRight
                  className='h-4 w-4 text-studio-ink-subtle dark:text-stone-400 transition-transform group-open:rotate-90'
                  aria-hidden='true'
                />
                {findingsQuery.isSuccess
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
                      <Button size='sm' variant='secondary' onClick={() => findingsQuery.refetch()}>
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
                  isProducer={false}
                  busy={checksBusy}
                  onRunCheck={handleRunCheck}
                  checkedAt={checkedAt}
                  onTriage={handleTriage}
                  onFindingToComment={handleFindingToComment}
                />
              )}
              <div className='border-t border-studio-line-soft px-4 py-2.5 dark:border-stone-800'>
                <Link
                  to={buildScriptReviewUrl(workspaceId, seriesId, chapter.id)}
                  className='text-xs text-studio-ink-subtle hover:text-studio-ink hover:underline dark:text-stone-400 dark:hover:text-stone-200'
                >
                  {t('production.scriptTab.openFull', 'Mở màn duyệt đầy đủ')}
                </Link>
              </div>
            </details>

            {scriptStatus === 'InReview' && (
              <section
                className='rounded-xl border border-studio-line-soft/80 dark:border-stone-800 bg-studio-paper-warm dark:bg-stone-800/50 p-4 text-xs text-studio-ink-muted dark:text-stone-300'
                data-testid='script-status-block'
              >
                <h3 className='mb-1 text-sm font-bold text-studio-ink dark:text-stone-100'>
                  {t('production.scriptTab.statusTitle', 'Trạng thái')}
                </h3>
                {openComments.length > 0
                  ? t(
                      'production.scriptTab.statusOpen',
                      { count: openComments.length },
                      `Còn ${openComments.length} góp ý mở — Writer cần xử lý.`,
                    )
                  : t(
                      'production.scriptTab.statusClear',
                      'Không còn góp ý mở · chờ Producer bắt đầu sản xuất.',
                    )}
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
