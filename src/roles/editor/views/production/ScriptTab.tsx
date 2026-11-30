import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  chapterService,
  type ChapterDto,
  type ScriptStatus,
  type ScriptVersionRow,
} from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { buildScriptReviewUrl } from '@/app/routePaths';
import {
  renderRow,
  rowLineId,
  type RowLabels,
} from '@/shared/features/script-versions/versionDiff';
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
    queryKey: ['chapter-readiness', chapter.id],
    queryFn: () => chapterService.getChapterReadiness(chapter.id),
    staleTime: 30 * 1000,
  });
  const pushedQuery = useQuery({
    queryKey: ['script-version', chapter.id, chapter.lastSubmittedVersionId],
    queryFn: () => chapterService.getScriptVersion(chapter.id, chapter.lastSubmittedVersionId!),
    enabled: Boolean(chapter.lastSubmittedVersionId) && scriptStatus !== 'Draft',
    staleTime: 60 * 1000,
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
  const assignmentsQuery = useQuery({
    queryKey: ['chapter-assignments', chapter.id],
    queryFn: () => assignmentService.getAssignments(chapter.id),
    enabled: Boolean(chapter.id),
    staleTime: 60 * 1000,
  });

  const pushed = pushedQuery.data ?? null;
  const comments = useMemo(() => commentsQuery.data ?? [], [commentsQuery.data]);
  const canComment = isEditor && scriptStatus === 'InReview' && Boolean(pushed);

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

  const handleSaveComment = async (text: string) => {
    if (!composer || isSaving) return;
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
        className: 'bg-stone-100 text-stone-600 border-stone-200',
      };
    if (scriptStatus === 'InReview')
      return {
        label: t('production.scriptTab.status.inReview', 'Chờ bạn duyệt'),
        className: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    return null;
  })();

  const writerAssignment = assignmentsQuery.data?.find(
    (a) =>
      String(a.assignedRole).toUpperCase() === 'WRITER' ||
      a.stageName?.toLowerCase().includes('script') ||
      a.stageName?.toLowerCase().includes('kịch bản'),
  );

  const writerName =
    pushed?.version?.authorName ||
    (chapter as any).writerName ||
    (chapter as any).writer?.name ||
    (chapter as any).writer?.fullName ||
    (chapter as any).authorName ||
    (writerAssignment as any)?.assigneeName ||
    (writerAssignment as any)?.assigneeUserName ||
    (castQuery.data as any)?.writerName ||
    (castQuery.data as any)?.authorName ||
    null;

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
                  <span className='rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800'>
                    {notCanonCount}
                  </span>
                ) : undefined,
            },
          ]}
        />
        {notCanonCount !== null && (
          <span className='text-xs text-stone-500'>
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
          <section className='min-w-0 rounded-xl border border-stone-200/80 bg-white'>
            <header className='flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-4 py-2.5'>
              <div className='flex items-center gap-2'>
                <h3 className='text-sm font-bold text-stone-900'>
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
              <div className='flex items-center gap-3 text-xs text-stone-500'>
                {writerName && <span>{`Writer ${writerName}`}</span>}
                <Link
                  to={buildScriptReviewUrl(workspaceId, seriesId, chapter.id)}
                  className='font-semibold text-orange-700 hover:underline'
                >
                  {t('production.scriptTab.openFull', 'Mở màn duyệt đầy đủ')}
                </Link>
              </div>
            </header>
            {pushedQuery.isLoading ? (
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
                rows={rows}
                renderText={renderText}
                marks={marks}
                comments={comments}
                canComment={canComment}
                activeLineId={activeLineId}
                onSelectLine={setActiveLineId}
                composer={composer}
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
            <section className='rounded-xl border border-stone-200/80 bg-white p-4'>
              <h3 className='mb-2 text-sm font-bold text-stone-900'>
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
                    <p className='text-xs text-stone-500'>
                      {t('production.scriptTab.pickLine', 'Bấm một dòng kịch bản để góp ý.')}
                    </p>
                  )}
                  {comments.length === 0 ? (
                    <p className='text-xs text-stone-400'>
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

            {scriptStatus === 'InReview' && (
              <section
                className='rounded-xl border border-stone-200/80 bg-stone-50 p-4 text-xs text-stone-700'
                data-testid='script-status-block'
              >
                <h3 className='mb-1 text-sm font-bold text-stone-900'>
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
