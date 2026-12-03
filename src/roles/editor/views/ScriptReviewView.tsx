import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  Lock,
  MapPin,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Sparkles,
  Users,
} from 'lucide-react';
import { aiAgentsService, type SceneLite } from '@/services/aiAgents.service';
import { AiAssistPanel } from '@/shared/features/ai-agents/AiAssistPanel';
import { toAiReadingDirection } from '@/shared/features/ai-agents/aiViewUtils';
import { buildBibleUrl, buildChapterProductionUrl, buildScriptReviewUrl } from '@/app/routePaths';
import { AvatarInitials, Badge, Skeleton } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import {
  chapterService,
  type ChapterDto,
  type ScriptCommentDto,
  type ScriptStatus,
  type ScriptVersionDetailDto,
  type ScriptVersionRow,
} from '@/services/chapter.service';
import { seriesService, type SeriesDetailDto } from '@/services/series.service';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';
import { chapterCastService, type ChapterCastDto } from '@/services/chapterCast.service';
import { assignmentService } from '@/services/assignment.service';
import { getBibleArtworkStatus, BIBLE_STATUS_STYLES } from '@/shared/lib/bibleColoring';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import { ProducerSharedHeader } from '@/shared/features/production-workspace/ProducerSharedHeader';
import { ScriptCommentItemCard } from '@/shared/features/script-review/ScriptCommentCard';
import {
  SubmittedScriptPane,
  type ComposerTarget,
  type LineMarks,
} from './script-review/SubmittedScriptPane';
import { ChecksTab, type FindingDecision } from './script-review/ChecksTab';
import { isConflictError } from '@/shared/features/script-review/reviewModel';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import {
  renderRow,
  rowLineId,
  shortHash,
  type RowLabels,
} from '@/shared/features/script-versions/versionDiff';

interface ScriptReviewViewProps {
  currentUserId?: string;
  workspaceRole?: string;
  onShowToast?: (title: string, message: string) => void;
  chapterIdProp?: string;
  onBackToChapters?: () => void;
  chaptersList?: ChapterDto[];
  onSelectChapter?: (chapterId: string) => void;
}

const errorMessage = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

type Tab = 'entities' | 'comments' | 'changes';
type Staleness = 'changed' | 'removed' | null;

/**
 * Duyệt kịch bản theo D12 (01_SCRIPT_PLAN). Lưu = commit, Gửi duyệt = push: Editor đọc đúng bản Writer đã gửi
 * (Chapter.LastSubmittedVersionId), nên Writer sửa tiếp không làm đổi chữ Editor đang góp ý. Góp ý không đổi
 * trạng thái kịch bản; tab "Thay đổi" so bản đang gửi với lần gửi trước. Producer bấm "Bắt đầu sản xuất" khi
 * kịch bản đang chờ duyệt (máy chủ chặn nếu Writer đã sửa sau lần gửi mà chưa gửi lại).
 */
export const ScriptReviewView: React.FC<ScriptReviewViewProps> = ({
  currentUserId,
  workspaceRole,
  onShowToast,
  chapterIdProp,
  onBackToChapters,
  chaptersList,
  onSelectChapter,
}) => {
  const {
    workspaceId,
    seriesId,
    chapterId: routeChapterId = '',
  } = useParams<{
    workspaceId: string;
    seriesId: string;
    chapterId: string;
  }>();
  const chapterId = chapterIdProp || routeChapterId || '';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, lang } = useTranslation('review');
  const { t: tp } = useTranslation('production');

  const initialTabParam = searchParams.get('tab');
  const highlightedEntityId = searchParams.get('entityId') || '';
  const initialTab: Tab =
    initialTabParam === 'comments' || initialTabParam === 'changes' ? initialTabParam : 'entities';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chapter, setChapter] = useState<ChapterDto | null>(null);
  const [pushed, setPushed] = useState<ScriptVersionDetailDto | null>(null);
  const [cast, setCast] = useState<ChapterCastDto | null>(null);
  const [findings, setFindings] = useState<ConsistencyFindingDto[]>([]);
  const [triageConflict, setTriageConflict] = useState<string | null>(null);
  const [comments, setComments] = useState<ScriptCommentDto[]>([]);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const [composer, setComposer] = useState<ComposerTarget | null>(null);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    const nextTab = searchParams.get('tab');
    if (nextTab === 'comments' || nextTab === 'changes' || nextTab === 'entities') {
      setTab(nextTab);
    } else if (nextTab === 'checks') {
      setTab('entities');
    }
  }, [searchParams]);
  const [busy, setBusy] = useState<string | null>(null);
  const [series, setSeries] = useState<SeriesDetailDto | null>(null);
  const [seriesBibleEntries, setSeriesBibleEntries] = useState<BibleEntryDto[]>([]);
  const [fetchedChapters, setFetchedChapters] = useState<ChapterDto[]>([]);
  const [entityFilter, setEntityFilter] = useState<'main' | 'crowd'>('main');
  const [sidePanelCollapsed, setSidePanelCollapsed] = useState(false);

  const role = (workspaceRole ?? '').toLowerCase();
  const isProducer = ['producer', 'owner'].includes(role);
  const isEditor = role === 'editor';

  // FE #31: review biên tập bằng AI theo Scene (workflow Editor, chỉ ra báo cáo, không có Accept)
  const { t: tf } = useTranslation('features');
  const canAiReview = isEditor || isProducer;
  const [aiScenes, setAiScenes] = useState<SceneLite[]>([]);
  const [aiSceneId, setAiSceneId] = useState('');
  const [aiReviewOpen, setAiReviewOpen] = useState(false);
  useEffect(() => {
    if (!chapterId || !canAiReview) return;
    let alive = true;
    aiAgentsService
      .getScenesByChapter(chapterId)
      .then((list) => {
        if (!alive) return;
        const sorted = [...list].sort((a, b) => a.sceneNumber - b.sceneNumber);
        setAiScenes(sorted);
        setAiSceneId((prev) => (sorted.some((s) => s.id === prev) ? prev : (sorted[0]?.id ?? '')));
      })
      .catch(() => alive && setAiScenes([]));
    return () => {
      alive = false;
    };
  }, [chapterId, canAiReview]);

  const loadData = useCallback(async () => {
    if (!chapterId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [chapterData, castData, findingList, commentList, bibleData] = await Promise.all([
        chapterService.getChapterById(chapterId),
        chapterCastService.getChapterCast(chapterId).catch(() => null),
        assignmentService.getConsistencyFindings(chapterId).catch(() => []),
        chapterService.getScriptComments(chapterId).catch(() => []),
        seriesId ? bibleService.getSeriesBible(seriesId).catch(() => null) : Promise.resolve(null),
      ]);
      if (bibleData?.entries) {
        setSeriesBibleEntries(bibleData.entries);
      }
      let pushedVersion = chapterData.lastSubmittedVersionId
        ? await chapterService
            .getScriptVersion(chapterId, chapterData.lastSubmittedVersionId)
            .catch(() => null)
        : null;

      // Fallback: nếu chưa có bản nộp chính thức hoặc không tìm thấy version, thử tải working copy để Editor vẫn đọc được kịch bản
      if (!pushedVersion) {
        try {
          const workingCopy = await chapterService.getScriptWorkingCopy(chapterId);
          if (workingCopy && workingCopy.rows && workingCopy.rows.length > 0) {
            pushedVersion = {
              version: {
                id: 'working-copy',
                versionNumber: 0,
                message: t('scriptReview.pushed.workingCopyDraft'),
                authorUserId: '',
                authorName: '',
                createdAt: new Date().toISOString(),
                lineCount: workingCopy.lineCount || workingCopy.rows.length,
                contentHash: workingCopy.contentHash || '',
                submittedAt: null,
              },
              rows: workingCopy.rows,
            };
          }
        } catch {
          // Bỏ qua nếu không có working copy
        }
      }
      setChapter(chapterData);
      setPushed(pushedVersion);
      setCast(castData);
      setFindings(findingList);
      setComments(commentList);
    } catch (err) {
      setLoadError(errorMessage(err, t('scriptReview.errors.load')));
    } finally {
      setLoading(false);
    }
  }, [chapterId, seriesId, t]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (seriesId) {
      seriesService
        .getSeriesById(seriesId)
        .then(setSeries)
        .catch(() => {});
      if (!chaptersList || chaptersList.length === 0) {
        chapterService
          .getChaptersBySeries(seriesId, 1, 100)
          .then((res) => {
            if (res?.items) setFetchedChapters(res.items);
          })
          .catch(() => {});
      }
    }
  }, [seriesId, chaptersList]);

  const allChapters = chaptersList && chaptersList.length > 0 ? chaptersList : fetchedChapters;

  const entities = useMemo(() => cast?.entities ?? [], [cast]);
  const mainEntities = useMemo(() => entities.filter((e) => !e.isCrowd), [entities]);
  const crowdEntities = useMemo(() => entities.filter((e) => e.isCrowd), [entities]);

  const scriptStatus: ScriptStatus =
    chapter?.scriptStatus ?? (chapter?.isScriptFrozen ? 'Frozen' : 'Draft');
  const isInReview = scriptStatus === 'InReview';
  // Editor (chính) và Producer góp ý khi kịch bản đang chờ duyệt
  const canComment = (isEditor || isProducer) && isInReview && !!pushed;

  const labels: RowLabels = useMemo(
    () => ({
      page: (n) => tp('scriptStudio.versions.rowPage', { n }),
      panel: (n) => tp('scriptStudio.gn.panel', { n }),
      caption: tp('scriptStudio.gn.caption'),
      sfx: tp('scriptStudio.gn.sfx'),
      thought: tp('scriptStudio.versions.rowThought'),
    }),
    [tp],
  );
  const renderText = useCallback((row: ScriptVersionRow) => renderRow(row, labels), [labels]);
  const rows = useMemo(() => pushed?.rows ?? [], [pushed]);

  // ── Tra cứu dòng trong bản đã gửi ──
  const lineIndex = useMemo(() => {
    const map = new Map<string, ScriptVersionRow>();
    rows.forEach((r) => {
      const id = rowLineId(r);
      if (id) map.set(id, r);
    });
    return map;
  }, [rows]);

  const locateLabel = useCallback(
    (_sceneId: string | null | undefined, lineId: string | null | undefined) => {
      const row = lineId ? lineIndex.get(lineId) : undefined;
      if (!row) return t('scriptReview.comments.general');
      return row.panel > 0
        ? t('scriptReview.location.row', { page: row.page, panel: row.panel })
        : t('scriptReview.location.page', { page: row.page });
    },
    [lineIndex, t],
  );

  const locatePanelLabel = useCallback(
    (panelId: string) => {
      const panelRow = rows.find((r) => r.type === 'panel' && r.entityId === panelId);
      if (panelRow && panelRow.panel > 0) {
        return t('scriptReview.location.row', { page: panelRow.page, panel: panelRow.panel });
      }
      return t('artworkReview.checks.panel', { number: `#${panelId.slice(0, 8)}` });
    },
    [rows, t],
  );

  /** Góp ý cũ so với bản đang gửi: dòng bị xoá, hoặc chữ đã khác đoạn trích lúc góp ý. */
  const staleness = useCallback(
    (c: ScriptCommentDto): Staleness => {
      if (!c.scriptLineId || !pushed) return null;
      const row = lineIndex.get(c.scriptLineId);
      if (!row) return 'removed';
      return c.quotedText && renderText(row) !== c.quotedText ? 'changed' : null;
    },
    [lineIndex, pushed, renderText],
  );

  // Góp ý và phát hiện nhất quán hiển thị như dấu trên bản thảo
  const marks = useMemo(() => {
    const map = new Map<string, LineMarks>();
    const at = (lineId: string) => {
      let m = map.get(lineId);
      if (!m) {
        m = { comments: 0, findings: [] };
        map.set(lineId, m);
      }
      return m;
    };
    comments
      .filter((c) => c.scriptLineId && !c.resolvedAt && !c.withdrawnAt)
      .forEach((c) => at(c.scriptLineId as string).comments++);
    findings
      .filter((f) => f.scriptLineId)
      .filter((f) => ['Open', 'Confirmed', 'NeedsClarification'].includes(String(f.status)))
      .forEach((f) => at(f.scriptLineId as string).findings.push(f));
    return map;
  }, [comments, findings]);

  const selectAnchor = (key: string) => {
    if (key.startsWith('line:')) setActiveLineId(key.slice(5));
  };

  const run = async (key: string, action: () => Promise<void>, failTitle: string) => {
    setBusy(key);
    try {
      await action();
    } catch (err) {
      onShowToast?.(failTitle, errorMessage(err, t('scriptReview.errors.generic')));
    } finally {
      setBusy(null);
    }
  };

  // ── Góp ý: lưu ngay, không đổi trạng thái kịch bản ──
  const handleSaveComment = (text: string) => {
    const target = composer;
    if (!target) return;
    void run(
      'comment',
      async () => {
        const saved = await chapterService.addScriptComment(chapterId, {
          sceneId: null,
          scriptLineId: target.scriptLineId,
          quotedText: target.quotedText,
          body: text,
        });
        setComments((list) => [...list, saved]);
        setComposer(null);
        setTab('comments');
      },
      t('scriptReview.comments.saveFailed'),
    );
  };

  const handleWithdrawComment = async (commentId: string) => {
    await run(
      'comment',
      async () => {
        const updated = await chapterService.withdrawScriptComment(chapterId, commentId);
        setComments((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      },
      t('scriptReview.comments.withdrawFailed', 'Không thể rút góp ý'),
    );
  };

  const handleFindingToComment = (f: ConsistencyFindingDto) => {
    const row = f.scriptLineId ? lineIndex.get(f.scriptLineId) : undefined;
    if (!row || !f.scriptLineId || !canComment) return;
    setActiveLineId(f.scriptLineId);
    setComposer({
      scriptLineId: f.scriptLineId,
      quotedText: renderText(row),
      initialText: f.message,
    });
  };

  const handleReloadFindings = () =>
    run(
      'consistency',
      async () => {
        const fresh = await assignmentService.getConsistencyFindings(chapterId);
        setFindings(fresh);
        setTriageConflict(null);
      },
      t('scriptReview.toast.checkFailed'),
    );

  const handleTriage = async (
    f: ConsistencyFindingDto,
    decision: FindingDecision,
    note?: string,
  ) => {
    setBusy(f.id);
    setTriageConflict(null);
    try {
      const updated = await assignmentService.triageConsistencyFinding(
        chapterId,
        f.id,
        decision,
        note,
      );
      setFindings((list) => list.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      if (isConflictError(err)) {
        const msg = errorMessage(err, t('scriptReview.checks.triageConflict'));
        setTriageConflict(msg);
        onShowToast?.(t('scriptReview.toast.triageConflictTitle'), msg);
      } else {
        onShowToast?.(
          t('scriptReview.toast.triageFailed'),
          errorMessage(err, t('scriptReview.errors.generic')),
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRunCheck = () =>
    run(
      'consistency',
      async () => {
        setTriageConflict(null);
        const res = await assignmentService.runConsistencyCheck(chapterId);
        setFindings(res.findings ?? []);
        setCheckedAt(res.checkedAt);
        setTab('entities');
      },
      t('scriptReview.toast.checkFailed'),
    );

  const chapterAction = (key: string, call: () => Promise<ChapterDto>) =>
    run(key, async () => setChapter(await call()), t('scriptReview.toast.canonFailed'));

  /**
   * D12 / Gate 1: Producer bắt đầu sản xuất ở một nơi duy nhất, tab Tiền sản xuất của màn chương,
   * nơi nút chỉ bật khi readiness của API cho phép.
   */
  const handleStartProduction = () =>
    workspaceId && seriesId
      ? navigate(
          buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: chapterId ?? undefined,
            tab: 'pre',
          }),
        )
      : undefined;

  const backToDesk = () =>
    workspaceId && seriesId
      ? navigate(
          buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: chapterId ?? undefined,
            tab: 'script',
          }),
        )
      : navigate('/workspaces');

  if (loading && !chapter) {
    return (
      <div className='flex flex-1 flex-col gap-3 bg-studio-paper-warm p-6' aria-busy='true'>
        <Skeleton className='h-6 w-64 bg-studio-track/70' />
        <Skeleton className='h-40 w-full max-w-3xl rounded-xl bg-studio-track/70' />
        <Skeleton className='h-40 w-full max-w-3xl rounded-xl bg-studio-track/70' />
      </div>
    );
  }

  if (loadError || !chapter) {
    return (
      <div className='flex flex-1 items-center justify-center bg-studio-paper-warm p-6'>
        <div className='max-w-md rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-6 text-center shadow-xs'>
          <AlertTriangle className='mx-auto h-8 w-8 text-rose-600' aria-hidden='true' />
          <p className='mt-2 font-serif text-base font-bold text-studio-ink'>
            {t('scriptReview.errors.loadTitle')}
          </p>
          <p className='mt-1 text-xs text-studio-ink-subtle'>
            {loadError ?? t('scriptReview.errors.load')}
          </p>
          <div className='mt-4 flex justify-center gap-2'>
            <button
              type='button'
              onClick={loadData}
              className='rounded-full bg-studio-accent-hover px-4 py-1.5 text-xs font-semibold text-studio-accent-ink hover:bg-studio-accent-dark'
            >
              {t('scriptReview.common.retry')}
            </button>
            <button
              type='button'
              onClick={backToDesk}
              className='rounded-full border border-studio-line-soft bg-studio-paper-pure px-4 py-1.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover'
            >
              {t('scriptReview.common.backToDesk')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const notice =
    scriptStatus === 'Draft'
      ? t('scriptReview.lifecycle.draftNotice')
      : scriptStatus === 'Frozen'
        ? t('scriptReview.lifecycle.frozenNotice')
        : t('scriptReview.lifecycle.inReviewNotice');
  const openComments = comments.filter((c) => !c.resolvedAt && !c.withdrawnAt).length;
  const dateFormat = (iso: string) =>
    new Date(iso).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB');
  const filteredEntities = entityFilter === 'main' ? mainEntities : crowdEntities;

  const tabLabel = (key: Tab) =>
    key === 'entities'
      ? `${t('scriptReview.tabs.references')} (${entities.length})`
      : key === 'comments'
        ? t('scriptReview.comments.tab', { count: openComments })
        : t('scriptReview.tabs.versions');

  return (
    <div className='flex min-h-0 flex-1 flex-col bg-studio-paper-warm font-sans text-studio-ink'>
      <ProducerSharedHeader
        workspaceId={workspaceId}
        seriesId={seriesId}
        currentChapterId={chapterId}
        chapters={allChapters}
        seriesTitle={series?.title}
        seriesFormat={series?.format}
        currentChapter={chapter}
        subtitle={
          (pushed
            ? t('scriptReview.pushed.version', {
                n: pushed.version.versionNumber,
                hash: shortHash(pushed.version.contentHash),
              })
            : t('scriptReview.pushed.none')) +
          (chapter.scriptSubmittedAt ? ` · ${dateFormat(chapter.scriptSubmittedAt)}` : '')
        }
        onChapterChange={(nextId) => {
          if (onSelectChapter) {
            onSelectChapter(nextId);
          } else if (workspaceId && seriesId) {
            navigate(buildScriptReviewUrl(workspaceId, seriesId, nextId));
          }
        }}
        onBackToChapters={onBackToChapters}
        actionCta={
          isProducer && isInReview ? (
            <div className='flex items-center gap-2'>
              {openComments > 0 && (
                <span
                  data-testid='open-comments-warning'
                  className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800'
                >
                  <AlertTriangle className='h-3.5 w-3.5 text-amber-600' aria-hidden='true' />
                  {t('scriptReview.lifecycle.openCommentsWarning', { count: openComments })}
                </span>
              )}
              {chapter?.status !== 'InProduction' && (
                <button
                  type='button'
                  onClick={handleStartProduction}
                  className='inline-flex items-center gap-1.5 rounded-lg bg-studio-accent-hover px-3.5 py-1.5 text-xs font-semibold text-studio-accent-ink hover:bg-studio-accent-dark shadow-xs cursor-pointer'
                >
                  <Play className='h-3.5 w-3.5' aria-hidden='true' />
                  {t('scriptReview.lifecycle.startProduction')}
                </button>
              )}
            </div>
          ) : undefined
        }
      />
      <span data-testid='script-status-badge' className='hidden' aria-hidden='true'>
        {scriptStatus === 'Frozen' && <Lock className='h-3.5 w-3.5' aria-hidden='true' />}
        {t(`scriptReview.lifecycle.status.${scriptStatus}`)}
      </span>

      <div className='flex min-h-0 flex-1 flex-col lg:flex-row relative'>
        <main className='min-h-0 min-w-0 flex-1 overflow-y-auto'>
          <div className='mx-auto mt-4 max-w-4xl px-4 sm:px-6 flex items-center justify-between gap-2'>
            <div className='flex-1 min-w-0 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2'>
              <p className='text-xs leading-normal text-amber-900'>{notice}</p>
            </div>
            <button
              type='button'
              onClick={() => setSidePanelCollapsed((v) => !v)}
              aria-label={
                sidePanelCollapsed
                  ? t('scriptReview.sidePanel.expand')
                  : t('scriptReview.sidePanel.collapse')
              }
              title={
                sidePanelCollapsed
                  ? t('scriptReview.sidePanel.expand')
                  : t('scriptReview.sidePanel.collapse')
              }
              data-testid='toggle-script-sidepanel-btn'
              className='hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-studio-line-soft bg-studio-paper-pure hover:bg-studio-paper-warm text-xs font-semibold text-studio-ink-muted shrink-0 cursor-pointer transition-colors'
            >
              {sidePanelCollapsed ? (
                <>
                  <PanelRightOpen className='w-4 h-4 text-accent-dark' aria-hidden='true' />
                  <span>{t('scriptReview.sidePanel.toggleLabel')}</span>
                </>
              ) : (
                <PanelRightClose className='w-4 h-4 text-studio-ink-subtle' aria-hidden='true' />
              )}
            </button>
          </div>
          {pushed ? (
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
              onSaveComment={handleSaveComment}
              onCancelComment={() => setComposer(null)}
              writerName={
                pushed?.version?.authorName ||
                chapter?.createdBy ||
                t('scriptReview.manuscript.defaultWriter', 'Writer')
              }
              cast={cast}
              bibleEntries={seriesBibleEntries}
            />
          ) : (
            <p className='mx-auto mt-6 max-w-3xl px-4 text-sm text-studio-ink-subtle'>
              {t('scriptReview.pushed.none')}
            </p>
          )}
        </main>

        {!sidePanelCollapsed && (
          <aside className='flex max-h-[45vh] w-full shrink-0 flex-col border-t border-studio-line-soft bg-studio-paper-pure lg:max-h-none lg:w-[25rem] xl:w-[27rem] lg:min-w-[320px] lg:max-w-[440px] lg:border-l lg:border-t-0 min-w-0'>
            <div
              role='tablist'
              className='flex shrink-0 border-b border-head-line bg-head-wash px-2 overflow-x-auto'
            >
              {(['entities', 'comments', 'changes'] as const).map((key) => (
                <button
                  key={key}
                  type='button'
                  role='tab'
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                    tab === key
                      ? 'border-accent text-accent-dark'
                      : 'border-transparent text-studio-ink-muted hover:text-studio-ink'
                  }`}
                >
                  {tabLabel(key)}
                </button>
              ))}
            </div>

            <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
              {tab === 'entities' ? (
                <>
                  <section
                    aria-label={t('scriptReview.tabs.checks')}
                    className='border-b border-studio-line-soft'
                  >
                    {canAiReview && (
                      <div
                        data-testid='editor-ai-review'
                        className='space-y-2 border-b border-studio-line-soft p-4'
                      >
                        {aiScenes.length > 0 ? (
                          <div className='flex flex-wrap items-end gap-2'>
                            <label className='flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-studio-ink-muted'>
                              {tf('aiAgents.editorReview.sceneLabel')}
                              <select
                                data-testid='editor-ai-review-scene'
                                value={aiSceneId}
                                onChange={(e) => setAiSceneId(e.target.value)}
                                className='rounded-lg border border-studio-line-soft bg-studio-paper-pure px-2 py-1.5 text-xs'
                              >
                                {aiScenes.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {`#${s.sceneNumber}${s.heading ? ` · ${s.heading}` : ''}`}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              type='button'
                              data-testid='editor-ai-review-open'
                              disabled={!aiSceneId || !chapter}
                              onClick={() => setAiReviewOpen(true)}
                              className='inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50'
                            >
                              <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
                              {tf('aiAgents.editorReview.button')}
                            </button>
                          </div>
                        ) : (
                          <p className='text-xs text-studio-ink-subtle'>
                            {tf('aiAgents.editorReview.noScenes')}
                          </p>
                        )}
                        <p className='text-xs text-studio-ink-subtle'>
                          {tf('aiAgents.editorReview.hint')}
                        </p>
                      </div>
                    )}
                    <ChecksTab
                      chapter={chapter}
                      cast={cast}
                      findings={findings}
                      locateLabel={locateLabel}
                      locatePanelLabel={locatePanelLabel}
                      onSelectAnchor={selectAnchor}
                      canTriage={isEditor || isProducer}
                      canComment={canComment}
                      isProducer={isProducer}
                      busy={busy}
                      onRunCheck={handleRunCheck}
                      checkedAt={checkedAt}
                      triageConflict={triageConflict}
                      onReloadFindings={handleReloadFindings}
                      onTriage={handleTriage}
                      onFindingToComment={handleFindingToComment}
                      openComments={openComments}
                      onOpenEntities={() => setTab('entities')}
                      onFreeze={handleStartProduction}
                    />
                  </section>
                  <div className='p-4 space-y-4'>
                    <div className='flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-studio-line-soft'>
                      <div>
                        <h3 className='text-xs font-bold text-studio-ink'>
                          {t('scriptReview.entities.title', 'Thực thể trong kịch bản')} (
                          {entities.length})
                        </h3>
                        <p className='text-xs text-studio-ink-subtle'>
                          {t(
                            'scriptReview.entities.subtitle',
                            'Kiểm tra tính sẵn sàng của bản vẽ & hồ sơ nhân vật',
                          )}
                        </p>
                      </div>
                      <div className='inline-flex p-0.5 rounded-lg bg-studio-hover border border-studio-line-soft text-xs shrink-0'>
                        <button
                          type='button'
                          onClick={() => setEntityFilter('main')}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            entityFilter === 'main'
                              ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                              : 'text-studio-ink-muted hover:text-studio-ink'
                          }`}
                        >
                          {t('scriptReview.entities.filterMain', 'Chính')} ({mainEntities.length})
                        </button>
                        <button
                          type='button'
                          onClick={() => setEntityFilter('crowd')}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            entityFilter === 'crowd'
                              ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                              : 'text-studio-ink-muted hover:text-studio-ink'
                          }`}
                        >
                          {t('scriptReview.entities.filterCrowd', 'Quần chúng')} (
                          {crowdEntities.length})
                        </button>
                      </div>
                    </div>

                    <div className='space-y-2.5'>
                      {filteredEntities.length === 0 ? (
                        <p className='py-6 text-center text-xs text-studio-ink-faint'>
                          {t('scriptReview.entities.empty', 'Không có thực thể nào phù hợp')}
                        </p>
                      ) : (
                        filteredEntities.map((item) => {
                          const isCrowd = item.isCrowd;
                          const isLocked =
                            !isCrowd &&
                            (Boolean(item.isCanonLocked) ||
                              Boolean(item.boundRevision?.isCanonLocked) ||
                              item.boundRevision?.status === 'CanonLocked' ||
                              item.bibleStatus === 'CanonLocked');
                          const isPendingConfirm =
                            !isCrowd &&
                            !isLocked &&
                            (item.boundRevision?.status === 'ConceptSubmitted' ||
                              item.bibleStatus === 'WaitingForConfirmation');
                          const isRework =
                            !isCrowd &&
                            !isLocked &&
                            (item.boundRevision?.status === 'ReworkRequired' ||
                              item.bibleStatus === 'ReworkRequired');
                          const isHighlighted = highlightedEntityId === item.bibleEntryId;

                          return (
                            <div
                              key={item.bibleEntryId}
                              data-testid={`script-entity-card-${item.bibleEntryId}`}
                              className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                                isHighlighted
                                  ? 'ring-2 ring-orange-500 bg-studio-accent-soft/50 border-studio-accent-border'
                                  : !isLocked && !isCrowd
                                    ? 'bg-amber-50/50 border-amber-200'
                                    : 'bg-studio-paper-warm/70 border-studio-line-soft hover:bg-studio-paper-warm'
                              }`}
                            >
                              <div className='flex items-center gap-2.5 min-w-0'>
                                {item.category === 'Location' || isCrowd ? (
                                  <div
                                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                      item.category === 'Location'
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-studio-track text-studio-ink-muted'
                                    }`}
                                  >
                                    {item.category === 'Location' ? (
                                      <MapPin className='w-3.5 h-3.5' />
                                    ) : (
                                      <Users className='w-3.5 h-3.5' />
                                    )}
                                  </div>
                                ) : (
                                  <AvatarInitials
                                    id={item.bibleEntryId}
                                    name={item.name}
                                    size={32}
                                    className='bg-stone-900 text-xs font-bold'
                                  />
                                )}
                                <div className='min-w-0'>
                                  <div className='text-xs font-bold text-studio-ink truncate'>
                                    {item.name}
                                  </div>
                                  <div className='text-xs text-studio-ink-subtle flex items-center gap-1'>
                                    <span>
                                      {item.boundRevision?.variantLabel
                                        ? `[${item.boundRevision.variantLabel}]`
                                        : item.category === 'Character'
                                          ? `[${t('scriptReview.defaultVariant')}]`
                                          : item.category}
                                    </span>
                                    {item.boundRevision?.versionNumber && (
                                      <span className='font-mono text-xs text-studio-ink-subtle'>
                                        v{item.boundRevision.versionNumber}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className='flex items-center gap-1.5 shrink-0'>
                                {isCrowd ? (
                                  <Badge tone='neutral'>
                                    {t('scriptReview.entities.statusExempt', 'Miễn trừ')}
                                  </Badge>
                                ) : isLocked ? (
                                  <Badge tone='success'>
                                    {t('scriptReview.entities.statusLocked', 'Đã chốt thiết kế')}
                                  </Badge>
                                ) : isPendingConfirm ? (
                                  <Badge tone='warning'>
                                    {t('scriptReview.entities.statusInReview', 'Chờ duyệt vẽ')}
                                  </Badge>
                                ) : isRework ? (
                                  <Badge tone='danger'>
                                    {t('scriptReview.entities.statusRework', 'Cần vẽ lại')}
                                  </Badge>
                                ) : (
                                  <Badge tone='danger'>
                                    {t('scriptReview.entities.statusMissing', 'Chưa có bản vẽ')}
                                  </Badge>
                                )}
                                {workspaceId && seriesId && (
                                  <button
                                    type='button'
                                    onClick={() =>
                                      navigate(
                                        buildBibleUrl(workspaceId, seriesId, {
                                          entry: item.bibleEntryId,
                                        }),
                                      )
                                    }
                                    title={t(
                                      'scriptReview.entities.openDesignSheet',
                                      'Mở hồ sơ thiết kế',
                                    )}
                                    aria-label={t(
                                      'scriptReview.entities.openDesignSheet',
                                      'Mở hồ sơ thiết kế',
                                    )}
                                    className='p-1 rounded-md text-studio-ink-subtle hover:text-studio-ink hover:bg-studio-track/70 transition-colors cursor-pointer'
                                  >
                                    <ExternalLink className='w-3.5 h-3.5' aria-hidden='true' />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {cast?.gate?.canStart === false && (
                      <div className='p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2'>
                        <AlertTriangle className='w-4 h-4 text-amber-600 shrink-0 mt-0.5' />
                        <div>
                          <p className='font-semibold'>
                            {t(
                              'scriptReview.entities.blockerTitle',
                              'Kịch bản đang bị chặn duyệt sản xuất:',
                            )}
                          </p>
                          <ul className='list-disc pl-4 mt-1 space-y-0.5 text-studio-ink-muted'>
                            {cast.gate.blockers.map((b, idx) => (
                              <li key={idx}>
                                {typeof b === 'string'
                                  ? b
                                  : (b as any).message ||
                                    (b as any).reason ||
                                    (b as any).code ||
                                    String(b)}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : tab === 'comments' ? (
                comments.length === 0 ? (
                  <p className='p-4 text-xs text-studio-ink-subtle'>
                    {t('scriptReview.comments.empty')}
                  </p>
                ) : (
                  <div className='p-3 space-y-3'>
                    {comments.map((c) => {
                      const stale = staleness(c);
                      const isSelected = activeLineId === c.scriptLineId;
                      return (
                        <div key={c.id} className='space-y-1'>
                          <div className='flex items-center justify-between text-xs px-1 text-studio-ink-subtle'>
                            <span className='font-semibold text-studio-ink-muted'>
                              {locateLabel(c.sceneId, c.scriptLineId)}
                            </span>
                            {stale && (
                              <span className='rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800'>
                                {stale === 'removed'
                                  ? t('scriptReview.comments.staleRemoved')
                                  : t('scriptReview.comments.staleChanged')}
                              </span>
                            )}
                          </div>
                          <ScriptCommentItemCard
                            comment={c}
                            currentUserId={currentUserId}
                            onWithdrawComment={handleWithdrawComment}
                            isSelected={isSelected}
                            onSelect={() => c.scriptLineId && setActiveLineId(c.scriptLineId)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )
              ) : tab === 'changes' ? (
                pushed ? (
                  <>
                    <p className='border-b border-studio-line-soft px-3 py-2 text-xs text-studio-ink-subtle'>
                      {chapter.previousSubmittedVersionId
                        ? t('scriptReview.pushed.sincePrevious')
                        : t('scriptReview.pushed.firstSubmitVsSaved')}
                    </p>
                    <ScriptVersionDiff
                      key={`${chapter.previousSubmittedVersionId ?? 'prev'}>${pushed.version.id}`}
                      chapterId={chapterId}
                      defaultFromId={chapter.previousSubmittedVersionId ?? null}
                      defaultToId={pushed.version.id}
                    />
                  </>
                ) : (
                  <p className='p-4 text-xs text-studio-ink-subtle'>
                    {t('scriptReview.pushed.none')}
                  </p>
                )
              ) : null}
            </div>
          </aside>
        )}
      </div>
      {aiReviewOpen && chapter && seriesId && aiSceneId && (
        <AiAssistPanel
          key={`editor-${aiSceneId}`}
          seriesId={seriesId}
          chapterId={chapterId}
          sceneId={aiSceneId}
          workflowType='Editor'
          title={tf('aiAgents.editorReview.title')}
          briefLabel={tf('aiAgents.editorReview.briefLabel')}
          briefPlaceholder={tf('aiAgents.editorReview.briefPlaceholder')}
          runLabel={tf('aiAgents.editorReview.runLabel')}
          readingDirection={toAiReadingDirection(series?.readingDirection)}
          chapterVersion={chapter.versionVector}
          nameById={Object.fromEntries(seriesBibleEntries.map((e) => [e.id, e.name]))}
          onClose={() => setAiReviewOpen(false)}
          onReload={() => loadData()}
        />
      )}
    </div>
  );
};
