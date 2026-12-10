import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom';
import {
  BookOpen,
  MessageSquare,
  History,
  GitBranch,
  Clapperboard,
  Compass,
  PanelLeft,
  Lock,
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Play,
  GitCompareArrows,
  X,
} from 'lucide-react';
import { ChapterCastDto, chapterCastService } from '@/services/chapterCast.service';
import {
  scriptLineService,
  SceneDto,
  SceneDetailDto,
  SceneScriptLineSummaryDto,
  CreateScriptLineRequest,
  UpdateScriptLineRequest,
  CreateSceneRequest,
  UpdateSceneRequest,
  NarrationMode,
  ScriptLineKind,
  SCRIPT_WORKING_COPY_CHANGED_EVENT,
  type ScriptWorkingCopyChangedDetail,
} from '@/services/scriptLine.service';
import {
  chapterService,
  ChapterDto,
  CreateChapterRequest,
  ScriptStatus,
  ScriptCommentDto,
  type ScriptCommentResolution,
  ScriptVersionDetailDto,
  ScriptVersionRow,
  type SaveChapterScriptResult,
  type ScriptWorkingCopyDto,
  type ScriptWorkingCopyDraftDto,
} from '@/services/chapter.service';
import {
  aiAgentsService,
  createsScriptVersionOnAccept,
  isBibleStaleAiConflict,
  type AiSuggestionDto,
  type AiSuggestionKind,
  type NextLineKind,
  type NextLineSuggestion,
} from '@/services/aiAgents.service';
import {
  AiAssistPanel,
  type AiScriptDraftContext,
} from '@/shared/features/ai-agents/AiAssistPanel';
import { toAiReadingDirection } from '@/shared/features/ai-agents/aiViewUtils';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { ConsistencyFindingDto, PanelDto } from '@/types/pipeline';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import { generateTempCode, saveTempBibleCode } from '@/shared/utils/tempBibleCodes';
import { ScriptChapterList } from '@/shared/features/script-list';
import { bibleService, BibleEntryDto } from '@/services/bible.service';
import { mapCategoryToTab } from '@/shared/features/series-bible/bibleCategory';
import { seriesService, SeriesDetailDto } from '@/services/series.service';
import { assignmentService } from '@/services/assignment.service';
import {
  buildBibleUrl,
  buildChapterProductionUrl,
  buildRoleChapterReaderUrl,
  buildSeriesPath,
} from '@/app/routePaths';
import { normalizeWorkspaceRole } from '@/types/auth';
import { SuggestionCard } from '@/shared/features/ai-agents/SuggestionCard';
import { ScriptDiffPreview } from '../components/script/flow/ScriptDiffPreview';
import { ScreenplayFlowEditor } from '../components/script/flow/ScreenplayFlowEditor';
import { ScriptReviewSidePanel } from '@/shared/features/script-review/ScriptReviewSidePanel';
import {
  SubmittedScriptPane,
  type ComposerTarget,
  type LineMarks,
} from '@/roles/editor/views/script-review/SubmittedScriptPane';
import { ScriptVersionDiff } from '@/shared/features/script-versions/ScriptVersionDiff';
import { renderRow, type RowLabels } from '@/shared/features/script-versions/versionDiff';
import {
  type ScriptDocSnapshot,
  type ChapterScriptBody,
  type ScriptTreePage,
  isValidGuid,
  docToScriptTree,
} from '../components/script/flow/scriptFlowAdapter';
import { ScriptRightBiblePanel } from '../components/script/ScriptRightBiblePanel';
import { PanelStageModal } from '../components/script/PanelStageModal';
import type { NewEraFormValues } from '../components/script/NewEraForm';
import {
  applyPanelStage,
  labelPanelCast,
  listPanelTargets,
  panelStageKey,
  readPanelCast,
  type PanelStageCast,
} from '../components/script/chapterCastStage';
import { ScriptVersionsDrawer } from '../components/script/versions/ScriptVersionsDrawer';
import { ChapterProvenanceModal } from '@/shared/features/provenance/ChapterProvenanceModal';
import { canViewProvenanceReport } from '@/shared/features/provenance/provenanceRules';
import { ScriptScenesDrawer } from '../components/script/ScriptScenesDrawer';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { parseScenePanelRange, formatSceneSummaryWithPanels } from '../utils/sceneUtils';
import {
  useScriptDrawers,
  isTestEnvironment,
  type LeftDrawer,
  type RightDrawer,
} from '../components/script/useScriptDrawers';
import { useFocusHeaderContext } from '@/app/focusHeaderContext';
import { offlineQueueService } from '@/services/offlineQueue.service';
import { ElementConflictModal } from '@/shared/modals/ElementConflictModal';
import { TypeToConfirmModal } from '@/shared/components/lucian';
import { useTranslation } from '@/lib/i18n';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { Alert, Badge, Button, CountChip, Drawer, Modal, Spinner } from '@/shared/ui';

interface ScriptEditorViewProps {
  onShowToast?: (
    title: string,
    desc: string,
    options?: { tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' },
  ) => void;
  workspaceRole?: string | null;
  currentUserId?: string | null;
}

import { formatChapterOption } from '../utils/chapterFormat';
import { classifyScriptSaveError, isChapterScriptLocked } from '../utils/scriptSaveErrors';

/** D9c: chờ 4 giây (trong khoảng 3–5s) sau lần sửa cuối mới tự lưu bản nháp. */
const SCRIPT_AUTOSAVE_DEBOUNCE_MS = 4000;

function formatAutosaveTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Trả về tên kèm nhãn biến thể hoặc phụ đề để phân biệt các phiên bản nhân vật.
 */
const getBibleEntryNameWithStage = (entry?: BibleEntryDto | null): string => {
  if (!entry) return '';
  const variant = entry.effectiveRevision?.stageName?.trim() || entry.subtitle?.trim();
  return variant ? `${entry.name} (${variant})` : entry.name;
};

function mergeWorkingCopyIntoState(
  chapterId: string,
  workingCopy: ScriptWorkingCopyDto,
  basePages: PageDto[],
  basePanels: PanelDto[],
  baseScenesDetail: SceneDetailDto[],
  fallbackSceneId?: string | null,
): {
  pages: PageDto[];
  panels: PanelDto[];
  scenesDetail: SceneDetailDto[];
} {
  const rows = workingCopy.rows ?? [];
  const pageNumbers = new Set<number>(basePages.map((p) => p.pageNumber));
  for (const r of rows) {
    if (r.type === 'page' && r.page > 0) pageNumbers.add(r.page);
    if (r.page > 0) pageNumbers.add(r.page);
  }

  const pageByNum = new Map<number, PageDto>();
  for (const p of basePages) pageByNum.set(p.pageNumber, p);
  for (const num of Array.from(pageNumbers).sort((a, b) => a - b)) {
    if (!pageByNum.has(num)) {
      pageByNum.set(num, {
        id: `wc-page-${chapterId}-${num}`,
        chapterId,
        pageNumber: num,
        layoutFormat: 'Default',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      });
    }
  }
  const pages = Array.from(pageByNum.values()).sort((a, b) => a.pageNumber - b.pageNumber);

  const panelRowsByKey = new Map<string, (typeof rows)[number]>();
  const neededPanels = new Set<string>();
  for (const r of rows) {
    if (r.type === 'panel' && r.page > 0 && r.panel > 0) {
      const k = `${r.page}.${r.panel}`;
      panelRowsByKey.set(k, r);
      neededPanels.add(k);
    } else if (r.page > 0 && r.panel > 0) {
      neededPanels.add(`${r.page}.${r.panel}`);
    }
  }

  const pageNumById = new Map<string, number>(pages.map((p) => [p.id, p.pageNumber]));
  const panelByKey = new Map<string, PanelDto>();
  for (const pan of basePanels) {
    const pNo = (pan as any).pageNumber ?? pageNumById.get(pan.pageId);
    if (!pNo) continue;
    const k = `${pNo}.${pan.panelNumber}`;
    const pRow = panelRowsByKey.get(k);
    const nextPan: PanelDto = pRow
      ? ({
          ...pan,
          direction: pRow.text || null,
          ...(pRow.castRevisions?.length
            ? {
                castRevisions: pRow.castRevisions.map((c) => ({
                  bibleEntryId: c.entryId,
                  entryId: c.entryId,
                  revisionId: c.revisionId,
                })),
              }
            : {}),
        } as PanelDto)
      : pan;
    (nextPan as any).pageNumber = pNo;
    panelByKey.set(k, nextPan);
  }

  for (const k of neededPanels) {
    if (panelByKey.has(k)) continue;
    const [pStr, panStr] = k.split('.');
    const pNo = Number(pStr);
    const panNo = Number(panStr);
    const pageObj = pageByNum.get(pNo);
    if (!pageObj) continue;
    const pRow = panelRowsByKey.get(k);
    const synth: any = {
      id: `wc-panel-${chapterId}-${pNo}-${panNo}`,
      pageId: pageObj.id,
      pageNumber: pNo,
      panelNumber: panNo,
      direction: pRow?.text || null,
      boundingBox: '{}',
      readingOrder: panNo,
      createdAt: '',
    };
    if (pRow?.castRevisions?.length) {
      synth.castRevisions = pRow.castRevisions.map((c) => ({
        bibleEntryId: c.entryId,
        entryId: c.entryId,
        revisionId: c.revisionId,
      }));
    }
    panelByKey.set(k, synth as PanelDto);
  }

  const panels = Array.from(panelByKey.values());

  const existingById = new Map<string, { line: SceneScriptLineSummaryDto; sceneId: string }>();
  for (const sc of baseScenesDetail) {
    for (const l of sc.scriptLines ?? []) {
      existingById.set(l.id, { line: l, sceneId: sc.id });
    }
  }

  const defaultSceneId = fallbackSceneId || baseScenesDetail[0]?.id || 'wc-scene';
  const linesByScene = new Map<string, SceneScriptLineSummaryDto[]>();
  for (const sc of baseScenesDetail) {
    linesByScene.set(sc.id, []);
  }

  for (const r of rows) {
    if (!r.key.startsWith('line:')) continue;
    const lineId = r.key.slice(5);
    const prev = existingById.get(lineId);
    const isDialogueOrThought = r.type === 'Dialogue' || r.type === 'Thought';
    const matchedPanel =
      r.page > 0 && r.panel > 0 ? panelByKey.get(`${r.page}.${r.panel}`) : undefined;
    const targetScene = prev?.sceneId ?? defaultSceneId;
    const list = linesByScene.get(targetScene) ?? [];
    const lineDto: any = {
      id: lineId,
      lineOrder: list.length + 1,
      kind: r.type,
      speakerLabel: r.label ?? null,
      text: r.text,
      dialogueText: isDialogueOrThought ? r.text : null,
      stageDirection: !isDialogueOrThought ? r.text : null,
      panelId: r.page > 0 && r.panel > 0 ? (matchedPanel?.id ?? prev?.line.panelId ?? null) : null,
      narrationMode: r.narrationMode ?? prev?.line.narrationMode ?? 'Present',
    };
    if (r.refs?.length) {
      lineDto.refs = r.refs.map((ref) => ({
        bibleEntryId: ref.entryId,
        surfaceText: ref.surfaceText,
      }));
    } else if (prev?.line && (prev.line as any).refs) {
      lineDto.refs = (prev.line as any).refs;
    }
    list.push(lineDto);
    linesByScene.set(targetScene, list);
  }

  const scenesDetail: SceneDetailDto[] =
    baseScenesDetail.length > 0
      ? baseScenesDetail.map((sc) => ({
          ...sc,
          scriptLines: linesByScene.get(sc.id) ?? [],
        }))
      : [
          {
            id: defaultSceneId,
            chapterId,
            sceneNumber: 1,
            heading: null,
            summary: null,
            createdAt: '',
            scriptLines: linesByScene.get(defaultSceneId) ?? [],
          },
        ];

  return { pages, panels, scenesDetail };
}

export const ScriptEditorView: React.FC<ScriptEditorViewProps> = ({
  onShowToast,
  workspaceRole,
  currentUserId,
}) => {
  const { t, lang } = useTranslation('production');
  const { t: tReview } = useTranslation('review');
  const { t: tFeatures } = useTranslation('features');
  const confirm = useConfirm();
  const { workspaceId, seriesId } = useParams<{ workspaceId?: string; seriesId?: string }>();
  const navigate = useNavigate();
  const [chapterPages, setChapterPages] = useState<PageDto[]>([]);
  const [chapterPanels, setChapterPanels] = useState<PanelDto[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const from = searchParams.get('from');
  const returnTab = from === 'grid' || from === 'script' ? from : 'work';
  const chapterIdFromUrl = searchParams.get('chapterId');
  const sceneIdFromUrl = searchParams.get('sceneId');
  const tabFromUrl = searchParams.get('tab');

  // Phân quyền Zero-Trust RBAC:
  // - Producer: Có toàn quyền quản lý chương (khởi tạo chương, xoá chương, đóng băng/mở lại) và duyệt kịch bản.
  // - Editor: Duyệt kịch bản, góp ý inline, xem diff và chạy AI Review.
  // - Writer: Soạn thảo kịch bản, chỉnh sửa outline/story arc, nhưng TUYỆT ĐỐI KHÔNG ĐƯỢC tạo chương mới hoặc xoá chương.
  const normRole = workspaceRole ? normalizeWorkspaceRole(workspaceRole) : null;
  const effectiveRole =
    normRole ||
    (typeof window !== 'undefined'
      ? normalizeWorkspaceRole(localStorage.getItem('workspaceRole'))
      : null);
  const isProducer = effectiveRole === 'PRODUCER';
  const isEditorRole = effectiveRole === 'EDITOR';
  const isReviewRole = isEditorRole || isProducer;
  const isArtistReference = effectiveRole === 'ARTIST';
  const canCreateChapter = isProducer;

  // Xác định ID người dùng hiện tại (từ prop, localStorage hoặc JWT)
  const [selfUserId, setSelfUserId] = useState<string | null>(() => {
    if (currentUserId) return currentUserId;
    try {
      const savedUser = localStorage.getItem('user');
      if (savedUser) {
        const u = JSON.parse(savedUser);
        if (u?.id) return u.id;
        if (u?.userId) return u.userId;
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    if (currentUserId) setSelfUserId(currentUserId);
  }, [currentUserId]);

  const effectiveUserId = currentUserId || selfUserId;

  // Dữ liệu kịch bản
  const [chapters, setChapters] = useState<ChapterDto[]>([]);
  const [currentChapter, setCurrentChapter] = useState<ChapterDto | null>(null);
  // D12: Draft ↔ InReview → Frozen. Lưu = commit, Gửi duyệt = push: Editor đọc bản đã gửi,
  // nên khi InReview Writer vẫn sửa và lưu tiếp; chỉ Frozen (và chương đã duyệt/xuất bản) khoá sửa.
  const scriptStatus: ScriptStatus =
    currentChapter?.scriptStatus ?? (currentChapter?.isScriptFrozen ? 'Frozen' : 'Draft');
  const isScriptFrozen = scriptStatus === 'Frozen';
  const isScriptInReview = scriptStatus === 'InReview';
  const isChapterContentLocked =
    currentChapter?.status === 'ChapterApproved' ||
    currentChapter?.status === 'HandedOffAndPublished';
  const isChapterLocked = isScriptFrozen || isChapterContentLocked;

  // Phiên bản mới nhất và bản đang gửi duyệt: khác mã băm = có thay đổi chưa gửi duyệt lại
  const [versionsTick, setVersionsTick] = useState(0);
  const [drawerRefreshTick, setDrawerRefreshTick] = useState(0);
  const [workingCopySyncTick, setWorkingCopySyncTick] = useState(0);
  const flowDirtyRef = useRef(false);
  const [hasFlowDirty, setHasFlowDirty] = useState(false);
  const reloadInFlightRef = useRef<{ chapterId: string; promise: Promise<void> } | null>(null);
  const [hasUnpushedChanges, setHasUnpushedChanges] = useState(false);
  const [expectedRevisionId, setExpectedRevisionId] = useState<string | null>(null);
  const expectedRevisionIdRef = useRef<string | null>(null);
  useEffect(() => {
    expectedRevisionIdRef.current = expectedRevisionId;
  }, [expectedRevisionId]);
  // Chương mà expectedRevisionId đã biết chắc; khác chương hiện tại thì không gửi lưu (tránh 409 do phiên bản rỗng/sai)
  const revisionKnownForRef = useRef<string | null>(null);
  const [versionsLoadError, setVersionsLoadError] = useState<string | null>(null);

  const editorGetPayloadRef = useRef<(() => ChapterScriptBody) | null>(null);

  useEffect(() => {
    const id = currentChapter?.id;
    if (!id) {
      setExpectedRevisionId(null);
      expectedRevisionIdRef.current = null;
      revisionKnownForRef.current = null;
      setVersionsLoadError(null);
      setHasUnpushedChanges(false);
      return;
    }
    if (revisionKnownForRef.current !== id) revisionKnownForRef.current = null;
    let cancelled = false;
    chapterService
      .getScriptVersions(id)
      .then((list) => {
        if (cancelled) return;
        const latestId = list[0]?.id ?? null;
        setExpectedRevisionId(latestId);
        expectedRevisionIdRef.current = latestId;
        revisionKnownForRef.current = id;
        setVersionsLoadError(null);

        const pushedId = currentChapter?.lastSubmittedVersionId;
        if (pushedId) {
          const pushed = list.find((v) => v.id === pushedId);
          setHasUnpushedChanges(
            !!pushed && !!list[0] && list[0].contentHash !== pushed.contentHash,
          );
        } else {
          setHasUnpushedChanges(false);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          revisionKnownForRef.current = null;
          setVersionsLoadError(err?.message ?? '');
          setHasUnpushedChanges(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, currentChapter?.lastSubmittedVersionId, versionsTick]);

  // Hàm lưu của bàn viết, để lưu chữ chưa lưu trước khi gửi duyệt
  const editorSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerEditorSave = useCallback((save: (() => Promise<boolean>) | null) => {
    editorSaveRef.current = save;
  }, []);

  // D12: góp ý theo dòng của Editor / Producer — Writer đọc để tự quyết định có hủy gửi duyệt hay không
  const [scriptComments, setScriptComments] = useState<ScriptCommentDto[]>([]);
  const openScriptComments = scriptComments.filter((c) => !c.resolvedAt && !c.withdrawnAt);
  useEffect(() => {
    const id = currentChapter?.id;
    if (!id) {
      setScriptComments([]);
      return;
    }
    let cancelled = false;
    if (typeof chapterService.getScriptComments === 'function') {
      chapterService
        .getScriptComments(id)
        .then((list) => !cancelled && setScriptComments(list ?? []))
        .catch(() => !cancelled && setScriptComments([]));
    } else {
      setScriptComments([]);
    }
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, currentChapter?.scriptStatus]);

  const [activeCommentLineId, setActiveCommentLineId] = useState<string | null>(null);
  const [commentComposer, setCommentComposer] = useState<ComposerTarget | null>(null);
  const [aiReviewOpen, setAiReviewOpen] = useState(false);
  const [aiReviewSceneId, setAiReviewSceneId] = useState('');
  const [pushedVersion, setPushedVersion] = useState<ScriptVersionDetailDto | null>(null);

  useEffect(() => {
    setCommentComposer(null);
  }, [currentChapter?.id]);

  useEffect(() => {
    if (!currentChapter?.id) {
      setPushedVersion(null);
      return;
    }
    let cancelled = false;
    const loadPushed = async () => {
      let ver: ScriptVersionDetailDto | null = null;
      if (currentChapter.lastSubmittedVersionId) {
        ver = await chapterService
          .getScriptVersion(currentChapter.id, currentChapter.lastSubmittedVersionId)
          .catch(() => null);
      }
      if (!ver && isReviewRole && typeof chapterService.getScriptWorkingCopy === 'function') {
        try {
          const workingCopy = await chapterService.getScriptWorkingCopy(currentChapter.id);
          if (workingCopy && workingCopy.rows && workingCopy.rows.length > 0) {
            ver = {
              version: {
                id: 'working-copy',
                versionNumber: 0,
                message: tReview('scriptReview.pushed.workingCopyDraft'),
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
          // ignore
        }
      }
      if (!cancelled) setPushedVersion(ver);
    };
    void loadPushed();
    return () => {
      cancelled = true;
    };
  }, [
    currentChapter?.id,
    currentChapter?.lastSubmittedVersionId,
    isReviewRole,
    tReview,
    versionsTick,
  ]);

  const hasOpenComments = openScriptComments.length > 0;
  useEffect(() => {
    if (hasOpenComments) {
      setActiveRightDrawer((prev) => prev ?? 'comments');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setActiveRightDrawer là setter useState (ổn định) và khai báo phía dưới; đưa vào deps sẽ lỗi TDZ
  }, [currentChapter?.id, hasOpenComments]);
  const [characters, setCharacters] = useState<BibleEntryDto[]>([]);
  const [allBibleEntries, setAllBibleEntries] = useState<BibleEntryDto[]>([]);
  const [bibleLoaded, setBibleLoaded] = useState(false);
  const [submittingToEditor, setSubmittingToEditor] = useState(false);

  // SCR-11 & BIB-16: canEditScript must not fail open when role is unknown; only Writer edits.
  const canEditScript = effectiveRole === 'WRITER';

  // D9c (SCR-42): tự động lưu bản nháp (debounce) & khôi phục bản nháp khi mở lại trình soạn thảo
  const [pendingDraft, setPendingDraft] = useState<ScriptWorkingCopyDraftDto | null>(null);
  const pendingDraftRef = useRef<ScriptWorkingCopyDraftDto | null>(null);
  const [discardingDraft, setDiscardingDraft] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<{
    kind: 'idle' | 'saving' | 'saved' | 'pending' | 'conflict' | 'error';
    updatedAt?: string | null;
    message?: string;
  }>({ kind: 'idle' });
  const [unsavedDraftSubmitError, setUnsavedDraftSubmitError] = useState<string | null>(null);
  const [scriptLockedReason, setScriptLockedReason] = useState<string | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleAutosaveRef = useRef<(() => void) | null>(null);
  const autosaveGenRef = useRef(0);
  const autosavePausedByConflictRef = useRef(false);
  const manualSaveInFlightRef = useRef(false);
  const submittingToEditorRef = useRef(false);
  const lastAutosavedPagesJsonRef = useRef<string | null>(null);
  const editorLoadDraftRef = useRef<((pages: ScriptTreePage[]) => void) | null>(null);

  const registerEditorLoadDraft = useCallback(
    (loadDraft: ((pages: ScriptTreePage[]) => void) | null) => {
      editorLoadDraftRef.current = loadDraft;
    },
    [],
  );

  const clearAutosaveTimer = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    autosavePausedByConflictRef.current = false;
    lastAutosavedPagesJsonRef.current = null;
    setAutosaveStatus({ kind: 'idle' });
    setPendingDraft(null);
    pendingDraftRef.current = null;
    setUnsavedDraftSubmitError(null);
    setScriptLockedReason(null);
    return () => {
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
    };
  }, [currentChapter?.id, clearAutosaveTimer]);

  useEffect(() => {
    const chapId = currentChapter?.id;
    if (!chapId || !canEditScript || isChapterLocked) {
      setPendingDraft(null);
      pendingDraftRef.current = null;
      return;
    }
    if (typeof chapterService.getScriptWorkingCopyDraft !== 'function') return;
    let cancelled = false;
    Promise.resolve(chapterService.getScriptWorkingCopyDraft(chapId))
      .then((draft) => {
        if (cancelled) return;
        if (draft && Array.isArray(draft.pages)) {
          setPendingDraft(draft);
          pendingDraftRef.current = draft;
        } else {
          setPendingDraft(null);
          pendingDraftRef.current = null;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPendingDraft(null);
          pendingDraftRef.current = null;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, canEditScript, isChapterLocked]);

  // BIB-16: Thực thể chương (Chapter Cast) & Giai đoạn Panel
  const [chapterCast, setChapterCast] = useState<ChapterCastDto | null>(null);
  const [loadingCast, setLoadingCast] = useState(false);

  // TASK-418: Lỗi nhất quán ngay trong màn soạn kịch bản
  const [consistencyFindings, setConsistencyFindings] = useState<ConsistencyFindingDto[]>([]);
  const [loadingFindings, setLoadingFindings] = useState(false);
  const [runningConsistencyCheck, setRunningConsistencyCheck] = useState(false);
  const [consistencyError, setConsistencyError] = useState<string | null>(null);
  const [highlightedFindingLineId, setHighlightedFindingLineId] = useState<string | null>(null);
  const [findingJumpSeq, setFindingJumpSeq] = useState(0);

  const openConsistencyFindings = useMemo(() => {
    const openSet = new Set(OPEN_FINDING_STATUSES);
    const rank = (s: string) => (s === 'Blocking' ? 3 : s === 'Warning' ? 2 : 1);
    return consistencyFindings
      .filter((f) => openSet.has(String(f.status)))
      .sort((a, b) => rank(String(b.severity)) - rank(String(a.severity)));
  }, [consistencyFindings]);

  const mutedConsistencyFindings = useMemo(() => {
    const mutedSet = new Set(['Stale', 'Ignored', 'Rejected']);
    return consistencyFindings.filter((f) => mutedSet.has(String(f.status)));
  }, [consistencyFindings]);

  const blockingFindingsCount = useMemo(
    () => openConsistencyFindings.filter((f) => String(f.severity) === 'Blocking').length,
    [openConsistencyFindings],
  );
  const [isPanelStageModalOpen, setIsPanelStageModalOpen] = useState(false);
  const [cursorPanel, setCursorPanel] = useState<{
    pageNumber: number;
    panelNumber: number;
  } | null>(null);
  const [activePanelJump, setActivePanelJump] = useState<{
    pageNumber?: number | null;
    panelNumber?: number | null;
  } | null>(null);
  const setPanelStageRef = useRef<
    | ((pageNumber: number, panelNumber: number, castRevisions: PanelStageCast[] | null) => void)
    | null
  >(null);
  // Bản theo Panel đã đặt nhưng chưa lưu (key "trang.panel"); bỏ khi nạp lại Panel từ máy chủ.
  const [panelStageOverrides, setPanelStageOverrides] = useState<Record<string, PanelStageCast[]>>(
    {},
  );
  const registerSetPanelStage = useCallback(
    (
      fn:
        | ((
            pageNumber: number,
            panelNumber: number,
            castRevisions: PanelStageCast[] | null,
          ) => void)
        | null,
    ) => {
      setPanelStageRef.current = fn;
    },
    [],
  );

  const [scenes, setScenes] = useState<SceneDto[]>([]);
  const [selectedScene, setSelectedScene] = useState<SceneDetailDto | null>(null);
  const [chapterScenesDetail, setChapterScenesDetail] = useState<SceneDetailDto[]>([]);

  // Trạng thái tải & lỗi
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [loadingScenes, setLoadingScenes] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Trạng thái xoá Phân cảnh & Chương (Lucian #269 Modals)
  const [sceneToDelete, setSceneToDelete] = useState<any>(null);
  const userDeletedSceneRef = useRef(false);
  const [isDeletingScene, setIsDeletingScene] = useState(false);
  const [chapterToDelete, setChapterToDelete] = useState<ChapterDto | null>(null);
  const [isDeletingChapter, setIsDeletingChapter] = useState(false);

  // Điều hướng phân cảnh (collapsible)
  const [isSceneNavOpen, setIsSceneNavOpen] = useState(true);
  // F-19 / DS-04a bước 5: Writer mở báo cáo nguồn gốc (provenance) của chương, chỉ đọc
  const [provenanceOpen, setProvenanceOpen] = useState(false);
  const [sceneSearchQuery, setSceneSearchQuery] = useState('');

  // Modals
  const [sceneModalOpen, setSceneModalOpen] = useState(false);
  const [isEditingScene, setIsEditingScene] = useState(false);
  const [sceneNumberInput, setSceneNumberInput] = useState<number>(1);
  const [sceneHeadingInput, setSceneHeadingInput] = useState<string>('');
  const [fromPanelInput, setFromPanelInput] = useState<number>(1);
  const [toPanelInput, setToPanelInput] = useState<number>(1);
  const [sceneSummaryInput, setSceneSummaryInput] = useState<string>('');
  const [sceneDefaultNarrationMode, setSceneDefaultNarrationMode] =
    useState<NarrationMode>('Present');

  // Series Detail
  const [seriesDetail, setSeriesDetail] = useState<SeriesDetailDto | null>(null);

  // Banner & Modal xung đột phiên bản (BR-11 / 409 CONFLICT)
  const [concurrencyError, setConcurrencyError] = useState<string | null>(null);
  const [deleteBlockedError, setDeleteBlockedError] = useState<string | null>(null);
  const [protectedPageNumbers, setProtectedPageNumbers] = useState<number[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictErrorMsg, setConflictErrorMsg] = useState<string | undefined>(undefined);
  const [conflictEntityId, setConflictEntityId] = useState<string | undefined>(undefined);

  // Lắng nghe sự kiện xung đột từ hàng đợi offline (BR-11 / NFR-09)
  useEffect(() => {
    const handleOfflineConflict = (e: any) => {
      const detail = e.detail;
      if (detail) {
        setConflictEntityId(detail.item?.clientRefId);
        setConflictErrorMsg(detail.message || t('writer.scriptEditor.offlineConflictFallback'));
        setConflictModalOpen(true);
      }
    };
    window.addEventListener('panelforge:offline_conflict', handleOfflineConflict);
    return () => {
      window.removeEventListener('panelforge:offline_conflict', handleOfflineConflict);
    };
  }, [t]);

  // Side Drawers (Left & Right Drawers Hook)
  // Scene outline column is open by default on desktop (≥1280px) per Stitch design
  const {
    activeLeftDrawer,
    activeRightDrawer,
    setActiveLeftDrawer,
    setActiveRightDrawer,
    toggleLeftDrawer,
    toggleRightDrawer,
  } = useScriptDrawers({
    initialLeftDrawer:
      !isTestEnvironment && typeof window !== 'undefined' && window.innerWidth >= 1280
        ? 'scenes'
        : null,
  });
  const [importRequestKey, setImportRequestKey] = useState(0);

  // BIB-16: Nạp danh sách thực thể chương (Chapter Cast)
  const loadChapterCast = useCallback(
    async (chapId?: string) => {
      const id = chapId || currentChapter?.id;
      if (!id) return;
      setLoadingCast(true);
      try {
        const cast = await chapterCastService.getChapterCast(id);
        setChapterCast(cast);
      } catch (err) {
        console.warn('Lỗi nạp thực thể chương (cast):', err);
      } finally {
        setLoadingCast(false);
      }
    },
    [currentChapter?.id],
  );

  const refreshBible = useCallback(async () => {
    if (!seriesId) return;
    try {
      const bibleRes = await bibleService.getSeriesBible(seriesId);
      if (bibleRes && bibleRes.entries) {
        setAllBibleEntries(bibleRes.entries);
        setBibleLoaded(true);
        const charList = bibleRes.entries.filter(
          (e) => String(e.category) === 'Character' || e.category === 0,
        );
        setCharacters(charList);
      }
    } catch (err) {
      console.warn('Lỗi tải lại Series Bible:', err);
    }
  }, [seriesId]);

  const loadConsistencyFindings = useCallback(
    async (chapId?: string) => {
      const id = chapId || currentChapter?.id;
      if (!id || typeof assignmentService.getConsistencyFindings !== 'function') {
        setConsistencyFindings([]);
        return;
      }
      setLoadingFindings(true);
      try {
        const list = await assignmentService.getConsistencyFindings(id);
        setConsistencyFindings(Array.isArray(list) ? list : []);
        setConsistencyError(null);
      } catch (err: any) {
        setConsistencyError(err?.message || t('scriptStudio.consistency.loadError'));
      } finally {
        setLoadingFindings(false);
      }
    },
    [currentChapter?.id, t],
  );

  const handleRunConsistencyCheck = useCallback(async () => {
    const id = currentChapter?.id;
    if (!id || runningConsistencyCheck) return;
    setRunningConsistencyCheck(true);
    setConsistencyError(null);
    try {
      await assignmentService.runConsistencyCheck(id);
      await loadConsistencyFindings(id);
    } catch (err: any) {
      setConsistencyError(err?.message || t('scriptStudio.consistency.recheckError'));
    } finally {
      setRunningConsistencyCheck(false);
    }
  }, [currentChapter?.id, runningConsistencyCheck, loadConsistencyFindings, t]);

  const handleJumpToFinding = useCallback(
    (finding: ConsistencyFindingDto) => {
      if (!finding.scriptLineId) return;
      setActiveCommentLineId(null);
      setHighlightedFindingLineId(finding.scriptLineId);
      setFindingJumpSeq((n) => n + 1);
      setActiveRightDrawer(null);
    },
    [setActiveRightDrawer],
  );

  useEffect(() => {
    if (currentChapter?.id) {
      void loadChapterCast(currentChapter.id);
      void loadConsistencyFindings(currentChapter.id);
      setHighlightedFindingLineId(null);
      setConsistencyError(null);
    } else {
      setChapterCast(null);
      setConsistencyFindings([]);
      setHighlightedFindingLineId(null);
      setConsistencyError(null);
    }
  }, [currentChapter?.id, loadChapterCast, loadConsistencyFindings]);

  const formatScriptWarning = useCallback(
    (rawWarning: string): string => {
      const trimmed = rawWarning.trim();
      const prefixMatch = trimmed.match(/^Series Bible chưa hoàn thành:\s*(.+)$/i);
      if (prefixMatch) {
        const names = prefixMatch[1]
          .split(';')
          .map((part) => part.trim().split(':')[0]?.trim())
          .filter(Boolean);
        if (names.length > 0) {
          const shown = names.slice(0, 3).join(', ');
          return names.length > 3
            ? t('scriptStudio.save.biblePendingSummaryMore', {
                names: shown,
                count: names.length - 3,
              })
            : t('scriptStudio.save.biblePendingSummary', { names: shown });
        }
      }
      return trimmed.length > 110 ? `${trimmed.slice(0, 107).trimEnd()}…` : trimmed;
    },
    [t],
  );

  const notify = useCallback(
    (
      title: string,
      desc: string,
      options?: { tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' },
    ) => {
      if (onShowToast) {
        if (options) onShowToast(title, desc, options);
        else onShowToast(title, desc);
      }
    },
    [onShowToast],
  );

  // Q23 điểm 6: xem trước chương sau kế thừa và cảnh báo chương đã đóng băng, trước khi Writer xác nhận đổi bản.
  const handlePreviewChapterRevision = useCallback(
    async (entryId: string, revisionId: string | null) => {
      if (!currentChapter?.id) return null;
      try {
        return await chapterCastService.previewChapterCastRevision(
          currentChapter.id,
          entryId,
          revisionId,
        );
      } catch (err: any) {
        notify(
          t('production.cast.revisionPreviewFailed', 'Không xem trước được thay đổi bản'),
          err?.response?.data?.error ?? err?.response?.data?.message ?? err?.message ?? '',
        );
        return null;
      }
    },
    [currentChapter?.id, notify, t],
  );

  // Q18/Q23: Writer đổi bản tạo hình của chương hoặc về bản kế thừa (revisionId = null).
  const handleChangeChapterRevision = useCallback(
    async (entryId: string, revisionId: string | null) => {
      if (!currentChapter?.id) return null;
      try {
        const res = await chapterCastService.setChapterCastRevision(
          currentChapter.id,
          entryId,
          revisionId,
        );
        notify(
          revisionId
            ? t('production.cast.revisionChanged', 'Đã đổi bản tạo hình cho chương')
            : t('production.cast.revisionReset', 'Đã đưa về bản kế thừa'),
          '',
        );
        await loadChapterCast(currentChapter.id);
        return res;
      } catch (err: any) {
        notify(
          t('production.cast.revisionChangeFailed', 'Đổi bản tạo hình thất bại'),
          err?.response?.data?.message ?? err?.message ?? '',
        );
        return null;
      }
    },
    [currentChapter?.id, loadChapterCast, notify, t],
  );

  const handleCreateChapterEra = useCallback(
    async (entryId: string, values: NewEraFormValues) => {
      const currentSeriesId = seriesId || currentChapter?.seriesId;
      if (!currentSeriesId || !currentChapter?.id) return;
      await bibleService.createVariant(currentSeriesId, entryId, {
        ...values,
        ...(values.artistNotes ? { description: values.artistNotes } : {}),
        chapterId: currentChapter.id,
        bindTo: 'chapter',
      });
      await loadChapterCast(currentChapter.id);
    },
    [seriesId, currentChapter?.seriesId, currentChapter?.id, loadChapterCast],
  );

  const handleCreatePanelEra = useCallback(
    async (entryId: string, values: NewEraFormValues) => {
      const currentSeriesId = seriesId || currentChapter?.seriesId;
      if (!currentSeriesId || !currentChapter?.id) {
        throw new Error(t('production.cast.newEraCreateFailed', 'Không thể tạo thời kỳ mới.'));
      }
      const revision = await bibleService.createVariant(currentSeriesId, entryId, {
        ...values,
        ...(values.artistNotes ? { description: values.artistNotes } : {}),
        chapterId: currentChapter.id,
        bindTo: 'panel',
      });
      await loadChapterCast(currentChapter.id);
      return revision;
    },
    [seriesId, currentChapter?.seriesId, currentChapter?.id, loadChapterCast, t],
  );

  // Q5 / Q23: chỉ Writer, khi kịch bản chưa Frozen và chương chưa khoá, mới đổi bản chương và giai đoạn Panel.
  const canEditCast =
    (normRole === 'WRITER' || effectiveRole === 'WRITER') && canEditScript && !isChapterLocked;

  useEffect(() => {
    setPanelStageOverrides({});
  }, [chapterPanels]);

  // Nhãn thời kỳ theo Panel: ưu tiên bản vừa đặt chưa lưu (panelStageOverrides), sau đó lấy từ panel.castRevisions hoặc chapterCast.entities[].panelRevisions.
  const serverPanelCastFor = useCallback(
    (panel: PanelDto | undefined, pageNumber: number): PanelStageCast[] => {
      if (!panel) return [];
      const fromPanel = readPanelCast(panel);
      if (fromPanel.length > 0) return labelPanelCast(fromPanel, chapterCast);
      const fromCast: PanelStageCast[] = [];
      for (const ent of chapterCast?.entities ?? []) {
        const match = ent.panelRevisions?.find(
          (pr) =>
            pr.panelId === panel.id ||
            (pageNumber > 0 &&
              pr.pageNumber === pageNumber &&
              pr.panelNumber === panel.panelNumber),
        );
        if (match) {
          fromCast.push({
            bibleEntryId: ent.bibleEntryId,
            revisionId: match.revisionId,
            entryName: ent.name,
            variantLabel: match.variantLabel ?? undefined,
            versionNumber: match.versionNumber,
            status: match.status,
          });
        }
      }
      return fromCast;
    },
    [chapterCast],
  );

  const flowPanels = useMemo(
    () =>
      chapterPanels.map((panel) => {
        const pageNumber =
          (panel as { pageNumber?: number }).pageNumber ??
          chapterPages.find((pg) => pg.id === panel.pageId)?.pageNumber ??
          0;
        const key = pageNumber > 0 ? panelStageKey(pageNumber, panel.panelNumber) : '';
        const cast =
          key && panelStageOverrides[key]
            ? panelStageOverrides[key]
            : serverPanelCastFor(panel, pageNumber);
        return cast.length > 0
          ? ({ ...panel, castRevisions: labelPanelCast(cast, chapterCast) } as PanelDto)
          : panel;
      }),
    [chapterPanels, chapterPages, chapterCast, panelStageOverrides, serverPanelCastFor],
  );

  const panelStageTargets = useMemo(
    () => listPanelTargets(chapterPages, chapterPanels),
    [chapterPages, chapterPanels],
  );

  const currentPanelStages = useCallback(
    (key: string): PanelStageCast[] => {
      if (panelStageOverrides[key]) return panelStageOverrides[key];
      const target = panelStageTargets.find((p) => p.key === key);
      if (!target) return [];
      const pageIds = new Set(
        chapterPages.filter((pg) => pg.pageNumber === target.pageNumber).map((pg) => pg.id),
      );
      const panel = chapterPanels.find(
        (p) =>
          p.panelNumber === target.panelNumber &&
          ((p as { pageNumber?: number }).pageNumber === target.pageNumber ||
            pageIds.has(p.pageId)),
      );
      return serverPanelCastFor(panel, target.pageNumber);
    },
    [panelStageOverrides, panelStageTargets, chapterPages, chapterPanels, serverPanelCastFor],
  );

  const handleApplyPanelStage = useCallback(
    (keys: string[], entryId: string, revisionId: string | null, createdStage?: PanelStageCast) => {
      const setStage = setPanelStageRef.current;
      if (!setStage) return;
      const next: Record<string, PanelStageCast[]> = {};
      for (const key of keys) {
        const target = panelStageTargets.find((p) => p.key === key);
        if (!target) continue;
        const updated = labelPanelCast(
          applyPanelStage(
            currentPanelStages(key),
            revisionId
              ? (createdStage ?? { bibleEntryId: entryId, revisionId })
              : { bibleEntryId: entryId, revisionId: null },
          ),
          chapterCast,
        );
        setStage(target.pageNumber, target.panelNumber, updated);
        next[panelStageKey(target.pageNumber, target.panelNumber)] = updated;
      }
      setPanelStageOverrides((prev) => ({ ...prev, ...next }));
    },
    [panelStageTargets, currentPanelStages, chapterCast],
  );

  // 1. Tải danh sách Chapters, Series Bible và Series Details
  useEffect(() => {
    if (!seriesId) return;
    let isMounted = true;
    setLoadingChapters(true);
    setLoadError(null);
    setBibleLoaded(false);

    Promise.all([
      chapterService.getChaptersBySeries(seriesId, 1, 50),
      bibleService.getSeriesBible(seriesId).catch(() => null),
      seriesService.getSeriesById(seriesId).catch(() => null),
    ])
      .then(([chapRes, bibleRes, seriesRes]) => {
        if (!isMounted) return;
        const chapterList = Array.isArray(chapRes) ? chapRes : chapRes?.items || [];
        setChapters(chapterList);

        if (seriesRes) {
          setSeriesDetail(seriesRes);
        }

        if (bibleRes && bibleRes.entries) {
          setAllBibleEntries(bibleRes.entries);
          setBibleLoaded(true);
          const charList = bibleRes.entries.filter(
            (entry) => mapCategoryToTab(entry.category) === 'characters',
          );
          setCharacters(charList);
        }

        if (chapterList.length > 0) {
          const matched = chapterList.find((c) =>
            chapterIdFromUrl ? c.id.toLowerCase() === chapterIdFromUrl.toLowerCase() : false,
          );
          if (matched) {
            setCurrentChapter(matched);
          } else {
            // Không có chapterId trong URL -> Hiển thị màn hình chọn chương để Writer/Producer chọn
            setCurrentChapter(null);
          }
        } else {
          // Chưa có chương nào -> Hiển thị màn hình chọn chương (Producer tạo hoặc Writer chờ)
          setCurrentChapter(null);
        }
      })
      .catch((err) => {
        console.error('Lỗi nạp thông tin chương và Bible:', err);
        if (isMounted)
          setLoadError(err.message || t('writer.scriptEditor.loadChapterErrorFallback'));
      })
      .finally(() => {
        if (isMounted) setLoadingChapters(false);
      });

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t chỉ dùng cho thông báo lỗi; thêm vào sẽ tải lại chương và reset chương đang mở khi đổi ngôn ngữ
  }, [seriesId, chapterIdFromUrl]);

  // Đảm bảo lấy đúng chương khi URL query chapterId thay đổi
  useEffect(() => {
    if (!chapters || chapters.length === 0) return;
    if (!chapterIdFromUrl) {
      if (currentChapter !== null) {
        setCurrentChapter(null);
      }
      return;
    }
    if (!currentChapter || currentChapter.id.toLowerCase() !== chapterIdFromUrl.toLowerCase()) {
      const found = chapters.find((c) => c.id.toLowerCase() === chapterIdFromUrl.toLowerCase());
      if (found) {
        setCurrentChapter(found);
      } else {
        setCurrentChapter(null);
      }
    }
  }, [chapterIdFromUrl, chapters, currentChapter]);

  // 2. Nạp chi tiết Chapter (cập nhật versionVector)
  const refreshChapterDetail = useCallback(async (chapId: string) => {
    try {
      const detail = await chapterService.getChapterById(chapId);
      setCurrentChapter((prev) => (prev ? { ...prev, ...detail } : detail));
    } catch (err) {
      console.error('Lỗi refresh chi tiết chương:', err);
    }
  }, []);

  /**
   * BE trả khoá kịch bản (Gate 1) cùng mã 409 với xung đột phiên bản; message chính là lý do khoá.
   * Tải lại chương để phân biệt: đã khoá thì màn chuyển sang chỉ đọc và hiện lý do, không mời tải lại phiên bản.
   */
  const handleLockedSaveConflict = useCallback(
    async (err: any, chapId: string): Promise<boolean> => {
      let locked = err?.code === 'SCRIPT_FROZEN';
      try {
        const detail = await chapterService.getChapterById(chapId);
        if (isChapterScriptLocked(detail)) {
          locked = true;
          setCurrentChapter((prev) => (prev ? { ...prev, ...detail } : detail));
        }
      } catch (refreshErr) {
        console.error('Lỗi tải lại chương sau 409 khi lưu kịch bản:', refreshErr);
      }
      if (!locked) return false;
      const reason = err?.message || t('scriptStudio.save.lockedFallback');
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      autosavePausedByConflictRef.current = true;
      setAutosaveStatus({ kind: 'idle' });
      setConcurrencyError(null);
      setScriptLockedReason(reason);
      notify(t('scriptStudio.save.lockedTitle'), reason);
      return true;
    },
    [clearAutosaveTimer, notify, t],
  );

  const ensureRevisionKnown = useCallback(
    (chapId: string): boolean => {
      if (revisionKnownForRef.current === chapId) return true;
      notify(t('scriptStudio.gn.saveFailed'), t('scriptStudio.save.versionsUnknown'));
      return false;
    },
    [notify, t],
  );

  // 3. Tải chi tiết Scene kèm danh sách dòng kịch bản
  const loadSceneDetail = useCallback(
    async (sceneId: string) => {
      setLoadingDetail(true);
      try {
        const detail = await scriptLineService.getSceneById(sceneId);
        setSelectedScene(detail);
        setChapterScenesDetail((prev) => {
          const idx = prev.findIndex((s) => s.id === detail.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = detail;
            return next;
          }
          return [...prev, detail];
        });
      } catch (err: any) {
        console.error('Lỗi nạp chi tiết phân cảnh:', err);
        notify(
          t('writer.scriptEditor.loadSceneErrorTitle'),
          err.message || t('writer.scriptEditor.loadSceneErrorFallback'),
        );
      } finally {
        setLoadingDetail(false);
      }
    },
    [notify, t],
  );

  // 4. Tải danh sách Scenes khi currentChapter thay đổi
  // V2.5: Đồng bộ kịch bản từ Screenplay Flow Editor (TipTap) lên Backend khi bấm Lưu (Explicit Commit)
  const fetchPagesAndPanels = useCallback(
    async (chapId: string): Promise<{ pages: PageDto[]; panels: PanelDto[] }> => {
      try {
        const pages = await pageService.getPagesByChapter(chapId);
        if (!pages || pages.length === 0) {
          return { pages: [], panels: [] };
        }
        const panelsByPages = await Promise.all(
          pages.map((page) => panelService.getPanelsByPage(page.id).catch(() => [])),
        );
        const allPanels: PanelDto[] = [];
        panelsByPages.forEach((list, idx) => {
          list.forEach((p) => {
            (p as any).pageNumber = pages[idx].pageNumber;
            allPanels.push(p);
          });
        });
        return { pages, panels: allPanels };
      } catch {
        return { pages: [], panels: [] };
      }
    },
    [],
  );

  const fetchScenesAndDetails = useCallback(
    async (chapId: string): Promise<{ scenes: SceneDto[]; details: SceneDetailDto[] }> => {
      try {
        const freshScenes = await scriptLineService.getScenesByChapter(chapId);
        freshScenes.sort((a, b) => a.sceneNumber - b.sceneNumber);
        const details = (
          await Promise.all(
            freshScenes.map((s) => scriptLineService.getSceneById(s.id).catch(() => null)),
          )
        ).filter((d): d is SceneDetailDto => d !== null);
        details.sort((a, b) => a.sceneNumber - b.sceneNumber);
        return { scenes: freshScenes, details };
      } catch {
        return { scenes: [], details: [] };
      }
    },
    [],
  );

  const loadPagesAndPanels = useCallback(
    async (chapId: string): Promise<PanelDto[]> => {
      const res = await fetchPagesAndPanels(chapId);
      setChapterPages(res.pages);
      setChapterPanels(res.panels);
      return res.panels;
    },
    [fetchPagesAndPanels],
  );

  const buildFallbackScriptTree = useCallback((): ChapterScriptBody => {
    const linesByPanel = new Map<string, any[]>();
    for (const sc of chapterScenesDetail) {
      for (const line of sc.scriptLines ?? []) {
        if (line.panelId) {
          const list = linesByPanel.get(line.panelId) ?? [];
          list.push(line);
          linesByPanel.set(line.panelId, list);
        }
      }
    }

    const pages: ScriptTreePage[] = chapterPages
      .slice()
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map((p) => {
        const panels = chapterPanels
          .filter((panel) => panel.pageId === p.id)
          .sort((a, b) => a.panelNumber - b.panelNumber)
          .map((panel) => {
            const pLines = (linesByPanel.get(panel.id) ?? []).map((l) => ({
              id: isValidGuid(l.id) ? l.id : null,
              kind: l.kind ?? ScriptLineKind.Action,
              speakerLabel: l.speakerLabel ?? null,
              text: l.text ?? l.dialogueText ?? l.stageDirection ?? '',
              refs: (l as any).refs ?? null,
            }));
            const rawCast = (panel as any).castRevisions as
              Array<{ entryId?: string; bibleEntryId?: string; revisionId: string }> | undefined;
            const castRevisions =
              rawCast && rawCast.length > 0
                ? rawCast
                    .map((c) => ({
                      entryId: c.entryId || c.bibleEntryId || '',
                      revisionId: c.revisionId,
                    }))
                    .filter((c) => !!c.entryId && !!c.revisionId)
                : null;
            return {
              id: isValidGuid(panel.id) ? panel.id : null,
              number: panel.panelNumber,
              direction: panel.direction ?? null,
              ...(castRevisions && castRevisions.length > 0 ? { castRevisions } : {}),
              lines: pLines,
            };
          });
        return {
          id: isValidGuid(p.id) ? p.id : null,
          number: p.pageNumber,
          panels,
        };
      });

    return {
      expectedRevisionId: expectedRevisionIdRef.current,
      pages,
    };
  }, [chapterPages, chapterPanels, chapterScenesDetail]);

  /**
   * SCR-14: Lưu toàn bộ kịch bản của chương trong một request duy nhất (PUT /api/chapters/{id}/script).
   */
  const handleSaveScript = useCallback(
    async (snapshotOrBody: ScriptDocSnapshot | ChapterScriptBody) => {
      if (!currentChapter) return;
      const chapterId = currentChapter.id;
      if (!ensureRevisionKnown(chapterId)) return false;

      const body: ChapterScriptBody =
        'pages' in snapshotOrBody && !('lines' in snapshotOrBody)
          ? (snapshotOrBody as ChapterScriptBody)
          : ((snapshotOrBody as ScriptDocSnapshot).tree ??
            (editorGetPayloadRef.current
              ? editorGetPayloadRef.current()
              : buildFallbackScriptTree()));
      body.expectedRevisionId = expectedRevisionIdRef.current;

      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      manualSaveInFlightRef.current = true;

      try {
        const res = await chapterService.saveChapterScript(chapterId, body);
        setConcurrencyError(null);
        setDeleteBlockedError(null);
        autosavePausedByConflictRef.current = false;
        lastAutosavedPagesJsonRef.current = null;
        setAutosaveStatus({ kind: 'idle' });
        setPendingDraft(null);
        pendingDraftRef.current = null;
        setUnsavedDraftSubmitError(null);
        setExpectedRevisionId(res.revisionId);
        expectedRevisionIdRef.current = res.revisionId;
        revisionKnownForRef.current = chapterId;

        if (res.warnings && res.warnings.length > 0) {
          res.warnings.forEach((warning) => {
            notify(
              t('scriptStudio.save.lostRefsWarning', 'Cảnh báo kịch bản'),
              formatScriptWarning(warning),
            );
          });
        }

        setVersionsTick((n) => n + 1);

        // Nạp lại dữ liệu sau khi lưu đồng thời bằng Promise.all (tránh desync state giữa panels và scenes)
        try {
          const [freshPagesAndPanels, freshScenesAndDetails] = await Promise.all([
            fetchPagesAndPanels(chapterId),
            fetchScenesAndDetails(chapterId),
            loadChapterCast(chapterId),
          ]);
          setHasFlowDirty(false);
          setChapterPages(freshPagesAndPanels.pages);
          setChapterPanels(freshPagesAndPanels.panels);
          setScenes(freshScenesAndDetails.scenes);
          setChapterScenesDetail(freshScenesAndDetails.details);
          if (selectedScene) {
            setSelectedScene(
              freshScenesAndDetails.details.find((d) => d.id === selectedScene.id) ??
                freshScenesAndDetails.details[0] ??
                null,
            );
          }
          if (seriesId) {
            const freshBible = await bibleService.getSeriesBible(seriesId);
            setAllBibleEntries(freshBible.entries);
            setBibleLoaded(true);
            setCharacters(
              freshBible.entries.filter(
                (entry) => mapCategoryToTab(entry.category) === 'characters',
              ),
            );
          }
          void loadConsistencyFindings(chapterId);
        } catch (refreshErr) {
          console.error('Lỗi làm mới kịch bản sau khi lưu:', refreshErr);
        }
        return true;
      } catch (err: any) {
        // 409 do xóa trang/khung đang có bản vẽ hoặc công đoạn sản xuất: hiện banner + toast rõ ràng, giữ nguyên bản nháp.
        if (
          err?.code === 'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE' ||
          err?.message?.startsWith('Không thể xoá') ||
          err?.message?.startsWith('Không thể xóa')
        ) {
          const blockedPageIds: string[] = Array.isArray(err?.details?.blockedPageIds)
            ? err.details.blockedPageIds
            : [];
          const blockedNums = blockedPageIds
            .map((id) => chapterPages.find((p) => p.id === id)?.pageNumber)
            .filter((n): n is number => typeof n === 'number')
            .sort((a, b) => a - b);
          const detailMsg =
            blockedNums.length > 0
              ? `Trang ${blockedNums.join(', ')} đã có bản vẽ hoặc công đoạn đang thực hiện nên không thể xóa.`
              : err.message;
          setDeleteBlockedError(detailMsg);
          notify(
            t('scriptStudio.save.deleteBlocked', 'Không xóa được trang đang sản xuất'),
            detailMsg,
          );
          return false;
        }
        if (
          err?.status === 409 ||
          err?.code === 'CONFLICT' ||
          err?.message?.includes('409') ||
          err?.message?.includes('phiên bản khác')
        ) {
          if (await handleLockedSaveConflict(err, chapterId)) return false;
          const conflictMsg = t('scriptStudio.save.conflict');
          setConcurrencyError(conflictMsg);
          notify(conflictMsg, '');
          return false;
        }
        notify(t('scriptStudio.gn.saveFailed', 'Chưa lưu được kịch bản'), err?.message ?? '');
        throw err;
      } finally {
        manualSaveInFlightRef.current = false;
      }
    },
    [
      chapterPages,
      clearAutosaveTimer,
      ensureRevisionKnown,
      handleLockedSaveConflict,
      fetchPagesAndPanels,
      fetchScenesAndDetails,
      currentChapter,
      buildFallbackScriptTree,
      selectedScene,
      seriesId,
      loadChapterCast,
      loadConsistencyFindings,
      notify,
      t,
    ],
  );

  const triggerManualSave = useCallback(() => {
    if (!canEditScript || isChapterLocked) return;
    if (editorSaveRef.current) {
      void editorSaveRef.current();
    } else {
      void handleSaveScript(
        editorGetPayloadRef.current ? editorGetPayloadRef.current() : buildFallbackScriptTree(),
      );
    }
  }, [canEditScript, isChapterLocked, handleSaveScript, buildFallbackScriptTree]);

  // D9c: lên lịch tự lưu bản nháp 4s sau lần sửa cuối (không chạy khi không đổi gì hoặc đang tạm dừng vì 409)
  const scheduleAutosave = useCallback(() => {
    const chapId = currentChapter?.id;
    if (
      !chapId ||
      !canEditScript ||
      isChapterLocked ||
      autosavePausedByConflictRef.current ||
      pendingDraftRef.current !== null ||
      manualSaveInFlightRef.current ||
      submittingToEditorRef.current ||
      typeof chapterService.saveScriptWorkingCopy !== 'function'
    ) {
      return;
    }
    clearAutosaveTimer();
    const gen = autosaveGenRef.current;
    autosaveTimerRef.current = setTimeout(async () => {
      autosaveTimerRef.current = null;
      if (
        gen !== autosaveGenRef.current ||
        !flowDirtyRef.current ||
        autosavePausedByConflictRef.current ||
        pendingDraftRef.current !== null ||
        manualSaveInFlightRef.current ||
        submittingToEditorRef.current
      ) {
        return;
      }
      if (revisionKnownForRef.current !== chapId) return;
      const readPagesJson = () =>
        JSON.stringify(
          (editorGetPayloadRef.current ? editorGetPayloadRef.current() : buildFallbackScriptTree())
            .pages ?? [],
        );
      const serialized = readPagesJson();
      if (serialized === lastAutosavedPagesJsonRef.current) return;
      const pages = JSON.parse(serialized);

      setAutosaveStatus((prev) => ({ kind: 'saving', updatedAt: prev.updatedAt }));
      try {
        const res = await chapterService.saveScriptWorkingCopy(chapId, {
          baseVersionId: expectedRevisionIdRef.current,
          pages,
        });
        if (gen !== autosaveGenRef.current) return;
        lastAutosavedPagesJsonRef.current = serialized;
        if (readPagesJson() !== serialized) {
          setAutosaveStatus({ kind: 'pending', updatedAt: res.updatedAt });
          if (!autosaveTimerRef.current) scheduleAutosaveRef.current?.();
          return;
        }
        setAutosaveStatus({ kind: 'saved', updatedAt: res.updatedAt });
      } catch (err: any) {
        if (gen !== autosaveGenRef.current) return;
        const kind = classifyScriptSaveError(err);
        if (kind === 'conflict' || err?.message?.includes('409')) {
          autosavePausedByConflictRef.current = true;
          clearAutosaveTimer();
          if (await handleLockedSaveConflict(err, chapId)) return;
          setAutosaveStatus({ kind: 'conflict' });
          setConcurrencyError(err?.message || t('scriptStudio.autosave.conflictFallback'));
          return;
        }
        if (kind === 'forbidden') {
          autosavePausedByConflictRef.current = true;
          clearAutosaveTimer();
        }
        const message =
          kind === 'forbidden'
            ? t('scriptStudio.autosave.errorForbidden')
            : kind === 'validation'
              ? t('scriptStudio.autosave.errorValidation')
              : t('scriptStudio.autosave.errorServer');
        setAutosaveStatus((prev) => ({ kind: 'error', updatedAt: prev.updatedAt, message }));
        notify(
          t('scriptStudio.autosave.failedTitle'),
          err?.message ? `${message} ${err.message}` : message,
        );
      }
    }, SCRIPT_AUTOSAVE_DEBOUNCE_MS);
  }, [
    currentChapter?.id,
    canEditScript,
    isChapterLocked,
    clearAutosaveTimer,
    buildFallbackScriptTree,
    handleLockedSaveConflict,
    notify,
    t,
  ]);
  scheduleAutosaveRef.current = scheduleAutosave;

  const handleRestorePendingDraft = useCallback(() => {
    const draft = pendingDraftRef.current;
    if (!draft || !editorLoadDraftRef.current) return;
    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    autosavePausedByConflictRef.current = false;
    editorLoadDraftRef.current(draft.pages);
    lastAutosavedPagesJsonRef.current = JSON.stringify(draft.pages ?? []);
    setPendingDraft(null);
    pendingDraftRef.current = null;
    setAutosaveStatus({ kind: 'saved', updatedAt: draft.updatedAt });
    notify(
      t('scriptStudio.autosave.restoredTitle', 'Đã khôi phục bản nháp'),
      t(
        'scriptStudio.autosave.restoredDesc',
        'Bấm Lưu (Ctrl+S) để lưu thành phiên bản chính thức.',
      ),
    );
  }, [clearAutosaveTimer, notify, t]);

  const handleDiscardPendingDraft = useCallback(async () => {
    if (!currentChapter?.id) return;
    setDiscardingDraft(true);
    try {
      await chapterService.discardScriptWorkingCopy(currentChapter.id);
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      autosavePausedByConflictRef.current = false;
      lastAutosavedPagesJsonRef.current = null;
      setPendingDraft(null);
      pendingDraftRef.current = null;
      setAutosaveStatus({ kind: 'idle' });
      setUnsavedDraftSubmitError(null);
      notify(t('scriptStudio.autosave.discardedTitle', 'Đã bỏ bản nháp tự lưu'), '');
    } catch (err: any) {
      notify(
        t('scriptStudio.autosave.discardFailedTitle', 'Không bỏ được bản nháp'),
        err?.message ?? '',
      );
    } finally {
      setDiscardingDraft(false);
    }
  }, [currentChapter?.id, clearAutosaveTimer, notify, t]);

  useEffect(() => {
    const handleSaveKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        triggerManualSave();
      }
    };
    window.addEventListener('keydown', handleSaveKeyDown);
    return () => window.removeEventListener('keydown', handleSaveKeyDown);
  }, [triggerManualSave]);

  // Xử lý Xoá Phân Cảnh (Delete Scene - Lucian #269 TypeToConfirmModal)
  const handleConfirmDeleteScene = async () => {
    if (!sceneToDelete || !currentChapter) return;
    setIsDeletingScene(true);
    try {
      userDeletedSceneRef.current = true;
      await scriptLineService.deleteScene(sceneToDelete.id);
      notify(
        t('writer.scriptEditor.sceneDeletedTitle'),
        t('writer.scriptEditor.sceneDeletedDesc', { number: sceneToDelete.sceneNumber }),
      );
      if (selectedScene?.id === sceneToDelete.id) {
        setSelectedScene(null);
      }
      setSceneToDelete(null);
      await loadScenes();
    } catch (err: any) {
      notify(
        t('writer.scriptEditor.sceneDeleteErrorTitle'),
        err?.message || t('writer.scriptEditor.systemErrorFallback'),
      );
    } finally {
      setIsDeletingScene(false);
    }
  };

  // Xử lý Xoá Chương (Delete Chapter - Lucian #269 TypeToConfirmModal)
  const handleConfirmDeleteChapter = async () => {
    if (!chapterToDelete) return;
    setIsDeletingChapter(true);
    try {
      await chapterService.deleteChapter(chapterToDelete.id);
      notify(
        t('writer.scriptEditor.chapterDeletedTitle'),
        t('writer.scriptEditor.chapterDeletedDesc', { number: chapterToDelete.chapterNumber }),
      );
      setChapterToDelete(null);
      if (seriesId) {
        const chapRes = await chapterService.getChaptersBySeries(seriesId, 1, 50);
        const remainingChapters = Array.isArray(chapRes) ? chapRes : chapRes?.items || [];
        setChapters(remainingChapters);
        if (remainingChapters.length > 0) {
          handleSelectChapter(remainingChapters[0].id);
        } else {
          setCurrentChapter(null);
          setScenes([]);
          setSelectedScene(null);
        }
      }
    } catch (err: any) {
      notify(
        t('writer.scriptEditor.chapterDeleteErrorTitle'),
        err.message || t('writer.scriptEditor.systemErrorFallback'),
      );
    } finally {
      setIsDeletingChapter(false);
    }
  };

  const handleCreateStubEntity = useCallback(
    async (name: string) => {
      if (!seriesId) return;
      try {
        const created = await bibleService.createBibleEntry(seriesId, {
          name,
          code: name.toUpperCase().replace(/\s+/g, '_').slice(0, 15),
          category: 'Character',
          description: t('writer.scriptEditor.stubAutoDesc'),
          priority: 'Standard',
          variantLabel: t('writer.scriptEditor.defaultVariantLabel'),
        });
        setAllBibleEntries((prev) => [...prev, created]);
        setCharacters((prev) => [...prev, created]);
        notify(
          t('writer.scriptEditor.stubCreatedTitle'),
          t('writer.scriptEditor.stubCreatedDesc', { name }),
        );
      } catch (err: any) {
        console.error('Lỗi tự sinh Stub Entity:', err);
      }
    },
    [seriesId, notify, t],
  );

  const handleOpenInBible = useCallback(
    (codeOrId: string) => {
      if (workspaceId && seriesId) {
        navigate(buildBibleUrl(workspaceId, seriesId, { search: codeOrId }));
      }
    },
    [workspaceId, seriesId, navigate],
  );

  const handleOpenInArtistDesk = useCallback(
    (pageNumber?: number) => {
      if (workspaceId && seriesId && currentChapter?.id) {
        navigate(
          `/workspaces/${workspaceId}/series/${seriesId}/artist/desk?chapterId=${currentChapter.id}${pageNumber ? `&page=${pageNumber}` : ''}`,
        );
      }
    },
    [workspaceId, seriesId, currentChapter, navigate],
  );

  const handleCreateInBible = useCallback(
    (tempCode: string) => {
      if (workspaceId && seriesId) {
        navigate(buildBibleUrl(workspaceId, seriesId, { search: tempCode }));
      }
    },
    [workspaceId, seriesId, navigate],
  );

  const loadScenes = useCallback(async () => {
    if (!currentChapter?.id) {
      setScenes([]);
      setSelectedScene(null);
      setChapterScenesDetail([]);
      setChapterPages([]);
      setChapterPanels([]);
      return;
    }
    setLoadingScenes(true);
    try {
      const [freshPagesAndPanels, freshScenesAndDetails] = await Promise.all([
        fetchPagesAndPanels(currentChapter.id),
        fetchScenesAndDetails(currentChapter.id),
      ]);
      setChapterPages(freshPagesAndPanels.pages);
      setChapterPanels(freshPagesAndPanels.panels);
      setScenes(freshScenesAndDetails.scenes);
      setChapterScenesDetail(freshScenesAndDetails.details);

      if (freshScenesAndDetails.details.length > 0) {
        setSelectedScene((prev) => {
          if (prev && freshScenesAndDetails.details.some((s) => s.id === prev.id)) {
            return freshScenesAndDetails.details.find((s) => s.id === prev.id) || prev;
          }
          const matched = sceneIdFromUrl
            ? freshScenesAndDetails.details.find((s) => s.id === sceneIdFromUrl)
            : null;
          return matched || freshScenesAndDetails.details[0] || null;
        });
      } else if (canEditScript && !isChapterLocked && !userDeletedSceneRef.current) {
        // Tự động khởi tạo phân cảnh đầu tiên để Writer vào thẳng trình soạn thảo
        try {
          const defaultScene = await scriptLineService.createScene(currentChapter.id, {
            sceneNumber: 1,
            heading: t('writer.scriptEditor.defaultSceneHeading'),
            summary: null,
            defaultNarrationMode: 'Present',
          });
          if (defaultScene?.id) {
            setScenes([defaultScene]);
            const detail = await scriptLineService.getSceneById(defaultScene.id).catch(() => null);
            setChapterScenesDetail(detail ? [detail] : [defaultScene as any]);
            setSelectedScene(detail || (defaultScene as any));
          }
        } catch (createErr) {
          console.error('Không thể tự động tạo cảnh đầu:', createErr);
          setSelectedScene(null);
          setChapterScenesDetail([]);
        }
      } else {
        setSelectedScene(null);
        setChapterScenesDetail([]);
      }
    } catch (err: any) {
      console.error('Lỗi tải kịch bản và cấu trúc khung:', err);
      notify(
        t('writer.scriptEditor.loadScriptErrorTitle'),
        err?.message || t('writer.scriptEditor.loadScenesErrorFallback'),
      );
    } finally {
      setLoadingScenes(false);
    }
  }, [
    currentChapter?.id,
    sceneIdFromUrl,
    notify,
    canEditScript,
    isChapterLocked,
    fetchPagesAndPanels,
    fetchScenesAndDetails,
    t,
  ]);

  useEffect(() => {
    loadScenes();
  }, [loadScenes]);

  // Chọn Scene từ danh sách
  const handleSelectScene = (scene: SceneDto) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('sceneId', scene.id);
      return p;
    });

    const detail = chapterScenesDetail.find((s) => s.id === scene.id);
    if (detail) {
      setSelectedScene(detail);
    } else {
      loadSceneDetail(scene.id);
    }

    setTimeout(() => {
      const sceneHeadings = Array.from(
        document.querySelectorAll('.script-block[data-block-type="scene_heading"]'),
      );
      const targetEl =
        sceneHeadings.find((el) => el.getAttribute('data-scene-id') === scene.id) ||
        sceneHeadings.find(
          (el) =>
            el.textContent?.includes(`CẢNH ${scene.sceneNumber}`) ||
            el.textContent?.includes(`SCENE ${scene.sceneNumber}`),
        );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  // Chọn Chapter từ dropdown hoặc danh sách chọn chương
  const handleSelectChapter = async (chapId: string) => {
    if (chapId === '__all__' || !chapId) {
      handleBackToChapterSelection();
      return;
    }

    const matched = chapters.find((c) => c.id.toLowerCase() === chapId.toLowerCase());
    if (matched) {
      userDeletedSceneRef.current = false;
      setCurrentChapter(matched);
      setSearchParams((prev) => {
        const p = new URLSearchParams(prev);
        p.set('chapterId', chapId);
        p.delete('sceneId');
        return p;
      });
    }
  };

  // Quay lại màn hình chọn chương
  const handleBackToChapterSelection = () => {
    setCurrentChapter(null);
    setSelectedScene(null);
    setScenes([]);
    setChapterScenesDetail([]);
    if (workspaceId && seriesId) {
      navigate(`/workspaces/${workspaceId}/series/${seriesId}/script`);
      return;
    }
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.delete('chapterId');
      p.delete('sceneId');
      return p;
    });
  };

  // Producer tạo chương mới (Chỉ Producer mới có quyền tạo chương)
  const handleCreateNewChapter = async (data: CreateChapterRequest) => {
    if (!seriesId) return;
    if (!canCreateChapter) {
      notify(
        t('writer.scriptEditor.permissionDeniedTitle'),
        t('writer.scriptEditor.onlyProducerCanCreateChapter'),
      );
      return;
    }
    const created = await chapterService.createChapter(seriesId, data);
    setChapters((prev) => [...prev, created]);
    setCurrentChapter(created);
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('chapterId', created.id);
      p.delete('sceneId');
      return p;
    });
  };

  // Nút "Xem dòng" an toàn, không làm mất dữ liệu nhập và báo rõ nếu dòng không tồn tại
  const handleScrollToLine = async (scriptLineId?: string | null) => {
    if (!scriptLineId) {
      notify(t('writer.scriptEditor.noticeTitle'), t('writer.scriptEditor.issueNoLineAttached'));
      return;
    }

    // 1. Kiểm tra xem dòng đã có sẵn trên DOM của Scene hiện tại chưa
    const element = document.getElementById(`script-line-${scriptLineId}`);

    // 2. Nếu chưa có trên DOM, tìm kiếm xuyên suốt các phân cảnh trong chương
    if (!element && currentChapter?.id && scenes.length > 0) {
      let targetSceneFound = false;
      for (const sc of scenes) {
        if (sc.id === selectedScene?.id) continue;
        try {
          const detail = await scriptLineService.getSceneById(sc.id);
          if (detail.scriptLines?.some((l) => l.id === scriptLineId)) {
            targetSceneFound = true;
            setSelectedScene(detail);
            setSearchParams((prev) => {
              const next = new URLSearchParams(prev);
              next.set('sceneId', sc.id);
              return next;
            });
            setTimeout(() => {
              const target = document.getElementById(`script-line-${scriptLineId}`);
              if (target) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            }, 300);
            break;
          }
        } catch {
          // Bỏ qua lỗi nạp detail của cảnh khác
        }
      }

      if (!targetSceneFound) {
        notify(
          t('writer.scriptEditor.lineNotFoundTitle'),
          t('writer.scriptEditor.lineNotFoundDesc'),
        );
        return;
      }
    } else if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      notify(t('writer.scriptEditor.lineNotFoundTitle'), t('writer.scriptEditor.lineNotFoundDesc'));
      return;
    }
  };

  // --- CRUD SCENE (Note phân cảnh, không ảnh hưởng logic hay luồng) ---
  const handleOpenCreateScene = () => {
    setIsEditingScene(false);
    setSceneNumberInput(scenes.length + 1);
    setSceneHeadingInput('');
    setFromPanelInput(1);
    setToPanelInput(chapterPanels.length > 0 ? chapterPanels.length : 1);
    setSceneSummaryInput('');
    setSceneDefaultNarrationMode('Present');
    setSceneModalOpen(true);
  };

  const handleOpenEditScene = () => {
    if (!selectedScene) return;
    setIsEditingScene(true);
    setSceneNumberInput(selectedScene.sceneNumber);
    setSceneHeadingInput(selectedScene.heading || '');
    const rangeInfo = parseScenePanelRange(selectedScene.summary);
    setFromPanelInput(rangeInfo.fromPanel || 1);
    setToPanelInput(rangeInfo.toPanel || (chapterPanels.length > 0 ? chapterPanels.length : 1));
    setSceneSummaryInput(rangeInfo.cleanSummary);
    setSceneDefaultNarrationMode(selectedScene.defaultNarrationMode || 'Present');
    setSceneModalOpen(true);
  };

  const handleSubmitScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentChapter?.id) return;
    setSubmitting(true);
    try {
      const formattedSummary = formatSceneSummaryWithPanels(
        fromPanelInput,
        toPanelInput,
        sceneSummaryInput,
      );

      if (isEditingScene && selectedScene) {
        const req: UpdateSceneRequest = {
          heading: sceneHeadingInput.trim() || null,
          summary: formattedSummary,
          defaultNarrationMode: sceneDefaultNarrationMode,
          expectedVersion: selectedScene.version,
        };
        const updated = await scriptLineService.updateScene(selectedScene.id, req);
        notify(
          t('writer.scriptEditor.successTitle'),
          t('writer.scriptEditor.sceneUpdatedDesc', { number: updated.sceneNumber }),
        );
        setScenes((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setSelectedScene((prev) => (prev ? { ...prev, ...updated } : null));
        setChapterScenesDetail((prev) =>
          prev.map((s) =>
            s.id === updated.id
              ? {
                  ...s,
                  heading: updated.heading,
                  summary: updated.summary,
                  version: updated.version,
                }
              : s,
          ),
        );
      } else {
        const req: CreateSceneRequest = {
          sceneNumber: sceneNumberInput,
          heading: sceneHeadingInput.trim() || null,
          summary: formattedSummary,
          defaultNarrationMode: sceneDefaultNarrationMode,
        };
        const created = await scriptLineService.createScene(currentChapter.id, req);
        notify(
          t('writer.scriptEditor.successTitle'),
          t('writer.scriptEditor.sceneCreatedDesc', { number: created.sceneNumber }),
        );
        setScenes((prev) => [...prev, created]);
        handleSelectScene(created);
      }
      setSceneModalOpen(false);
    } catch (err: any) {
      if (err?.code === 'CONFLICT' && isEditingScene && selectedScene) {
        // BR-11: người khác vừa sửa phân cảnh → nạp lại bản mới (kèm version mới), giữ form mở; KHÔNG tự gửi lại.
        // Người dùng xem bản mới rồi quyết định lưu lại nội dung của mình hay không.
        setConflictEntityId(selectedScene.id);
        setConflictErrorMsg(err.message || t('writer.scriptEditor.sceneConflictFallback'));
        setConflictModalOpen(true);
        notify(
          t('writer.scriptEditor.sceneConflictTitle'),
          t('writer.scriptEditor.sceneConflictDesc', { message: err.message }),
        );
        await loadSceneDetail(selectedScene.id);
      } else if (err?.status === 403) {
        notify(t('writer.scriptEditor.noPermission403Title'), err.message);
      } else {
        notify(t('writer.scriptEditor.sceneActionErrorTitle'), err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // D12 — áp trạng thái chương máy chủ trả về rồi nạp lại chi tiết
  const applyChapterUpdate = async (updated: ChapterDto | null | undefined) => {
    if (updated) setCurrentChapter((prev) => (prev ? { ...prev, ...updated } : prev));
    if (currentChapter?.id) await refreshChapterDetail(currentChapter.id);
  };

  /**
   * SCR-14: Writer gửi duyệt kịch bản qua POST /api/chapters/{id}/script/submit.
   * Gửi cùng payload cây kịch bản, lưu và chuyển trạng thái InReview trong cùng một transaction.
   */
  const handleSubmitScript = async () => {
    if (!currentChapter?.id) return;

    // Cho phép nộp kịch bản trước khi hoàn thành series bible (submitGate ghi nhận cảnh báo nếu có, không chặn)
    if (chapterCast?.submitGate && !chapterCast.submitGate.canSubmit) {
      console.warn(
        'Series Bible chưa hoàn thành trước khi nộp kịch bản:',
        chapterCast.submitGate.blockers.map((b) => `${b.entryName}: ${b.reason}`).join('; '),
      );
    }

    const n = currentChapter.chapterNumber;
    const confirmed = await confirm({
      title: isScriptInReview
        ? t('scriptStudio.lifecycle.resubmitConfirmTitle', { n })
        : t('scriptStudio.lifecycle.submitConfirmTitle', { n }),
      description: t('scriptStudio.lifecycle.submitConfirmBody'),
      confirmText: t('scriptStudio.submit.writer'),
      cancelText: t('scriptStudio.lifecycle.cancel'),
      variant: 'info',
    });
    if (!confirmed) return;
    if (!ensureRevisionKnown(currentChapter.id)) return;

    const body: ChapterScriptBody = editorGetPayloadRef.current
      ? editorGetPayloadRef.current()
      : buildFallbackScriptTree();
    body.expectedRevisionId = expectedRevisionIdRef.current;

    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    submittingToEditorRef.current = true;
    setUnsavedDraftSubmitError(null);
    setSubmittingToEditor(true);
    try {
      const res = await chapterService.submitChapterScript(currentChapter.id, body);
      autosavePausedByConflictRef.current = false;
      lastAutosavedPagesJsonRef.current = null;
      setAutosaveStatus({ kind: 'idle' });
      setPendingDraft(null);
      pendingDraftRef.current = null;
      setUnsavedDraftSubmitError(null);
      setExpectedRevisionId(res.revisionId);
      expectedRevisionIdRef.current = res.revisionId;

      if (res.warnings && res.warnings.length > 0) {
        res.warnings.forEach((warning) => {
          notify(
            t('scriptStudio.save.lostRefsWarning', 'Cảnh báo kịch bản'),
            formatScriptWarning(warning),
          );
        });
      }

      notify(
        t('scriptStudio.lifecycle.submitted'),
        t('scriptStudio.lifecycle.submittedBody', { n }),
      );
      await applyChapterUpdate(res.chapter);
      setVersionsTick((v) => v + 1);

      try {
        const [freshPagesAndPanels, freshScenesAndDetails] = await Promise.all([
          fetchPagesAndPanels(currentChapter.id),
          fetchScenesAndDetails(currentChapter.id),
        ]);
        setChapterPages(freshPagesAndPanels.pages);
        setChapterPanels(freshPagesAndPanels.panels);
        setScenes(freshScenesAndDetails.scenes);
        setChapterScenesDetail(freshScenesAndDetails.details);
        if (selectedScene) {
          setSelectedScene(
            freshScenesAndDetails.details.find((d) => d.id === selectedScene.id) ??
              freshScenesAndDetails.details[0] ??
              null,
          );
        }
        void loadChapterCast(currentChapter.id);
      } catch (refreshErr) {
        console.error('Lỗi làm mới kịch bản sau khi submit:', refreshErr);
      }
    } catch (err: any) {
      if (
        err?.code === 'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE' ||
        err?.message?.startsWith('Không thể xoá') ||
        err?.message?.startsWith('Không thể xóa')
      ) {
        const msg =
          err?.message ||
          'Không thể xóa trang đã có bản vẽ hoặc công đoạn đang thực hiện trong giai đoạn sản xuất.';
        setDeleteBlockedError(msg);
        notify(t('scriptStudio.save.deleteBlocked', 'Không xóa được trang đang sản xuất'), msg);
        return;
      }
      if (err?.code === 'UNSAVED_SCRIPT_DRAFT') {
        const msg = t(
          'scriptStudio.autosave.unsavedDraftSubmitError',
          'Còn bản nháp tự lưu chưa lưu thành phiên bản. Hãy bấm Lưu (Ctrl+S) trước rồi gửi duyệt lại.',
        );
        setUnsavedDraftSubmitError(msg);
        notify(
          t(
            'scriptStudio.autosave.unsavedDraftSubmitTitle',
            'Cần lưu bản nháp trước khi gửi duyệt',
          ),
          msg,
        );
        return;
      }
      if (
        err?.status === 409 ||
        err?.code === 'CONFLICT' ||
        err?.message?.includes('409') ||
        err?.message?.includes('phiên bản khác')
      ) {
        if (await handleLockedSaveConflict(err, currentChapter.id)) return;
        const conflictMsg = t('scriptStudio.save.conflict');
        setConcurrencyError(conflictMsg);
        notify(conflictMsg, '');
        return;
      }
      notify(t('scriptStudio.lifecycle.submitFailed'), err?.message ?? '');
    } finally {
      submittingToEditorRef.current = false;
      setSubmittingToEditor(false);
    }
  };

  const [isRecalling, setIsRecalling] = useState(false);

  const handleRecallScript = useCallback(async () => {
    if (!currentChapter?.id || isRecalling) return;
    try {
      setIsRecalling(true);
      await chapterService.recallScript(currentChapter.id);
      notify(
        t('scriptStudio.recall.successTitle', 'Đã rút kịch bản về bản thảo'),
        t('scriptStudio.recall.successDesc', 'Kịch bản đã chuyển về trạng thái Bản thảo.'),
      );
      const updated = await chapterService.getChapterById(currentChapter.id);
      if (updated) {
        setCurrentChapter(updated);
      }
    } catch (err: any) {
      notify(t('scriptStudio.recall.errorTitle', 'Không thể rút kịch bản'), err?.message ?? '', {
        tone: 'danger',
      });
    } finally {
      setIsRecalling(false);
    }
  }, [currentChapter?.id, isRecalling, notify, t]);

  const handleCloseComment = useCallback(
    async (commentId: string, resolution: ScriptCommentResolution, reply?: string) => {
      if (!currentChapter?.id) return;
      try {
        const updated = await chapterService.closeScriptComment(currentChapter.id, commentId, {
          resolution,
          reply: reply?.trim() || undefined,
        });
        setScriptComments((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      } catch (err: any) {
        notify(
          t('scriptStudio.comments.resolveFailed', 'Không thể đóng góp ý'),
          err?.message ?? '',
        );
      }
    },
    [currentChapter?.id, notify, t],
  );

  const handleWithdrawComment = useCallback(
    async (commentId: string) => {
      if (!currentChapter?.id) return;
      try {
        const updated = await chapterService.withdrawScriptComment(currentChapter.id, commentId);
        setScriptComments((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      } catch (err: any) {
        notify(
          t('scriptStudio.comments.withdrawFailed', 'Không thể rút góp ý'),
          err?.message ?? '',
        );
      }
    },
    [currentChapter?.id, notify, t],
  );

  const handleResolveComment = useCallback(
    async (commentId: string) => {
      await handleCloseComment(commentId, 'Fixed');
    },
    [handleCloseComment],
  );

  // Review mode (Editor / Producer): đọc bản đã nộp, góp ý inline, xem diff và AI Review
  const canReviewComment = isReviewRole && isScriptInReview && !!pushedVersion;
  const reviewLabels: RowLabels = useMemo(
    () => ({
      page: (n) => t('scriptStudio.versions.rowPage', { n }),
      panel: (n) => t('scriptStudio.gn.panel', { n }),
      caption: t('scriptStudio.gn.caption'),
      sfx: t('scriptStudio.gn.sfx'),
      thought: t('scriptStudio.versions.rowThought'),
    }),
    [t],
  );
  const renderSubmittedRow = useCallback(
    (row: ScriptVersionRow) => renderRow(row, reviewLabels),
    [reviewLabels],
  );
  const submittedRows = useMemo(() => pushedVersion?.rows ?? [], [pushedVersion]);
  const reviewMarks = useMemo(() => {
    const map = new Map<string, LineMarks>();
    const at = (lineId: string) => {
      let m = map.get(lineId);
      if (!m) {
        m = { comments: 0, findings: [] };
        map.set(lineId, m);
      }
      return m;
    };
    scriptComments
      .filter((c) => c.scriptLineId && !c.resolvedAt && !c.withdrawnAt)
      .forEach((c) => at(c.scriptLineId as string).comments++);
    return map;
  }, [scriptComments]);

  const handleSaveReviewComment = useCallback(
    async (text: string) => {
      if (!currentChapter?.id || !commentComposer) return;
      try {
        const saved = await chapterService.addScriptComment(currentChapter.id, {
          sceneId: null,
          scriptLineId: commentComposer.scriptLineId,
          quotedText: commentComposer.quotedText,
          body: text,
        });
        setScriptComments((list) => [...list, saved]);
        setCommentComposer(null);
        setActiveRightDrawer('comments');
      } catch (err: any) {
        notify(
          tReview('scriptReview.comments.saveFailed'),
          err?.message ?? tReview('scriptReview.errors.generic'),
        );
      }
    },
    [commentComposer, currentChapter?.id, notify, setActiveRightDrawer, tReview],
  );

  const handleStartProduction = useCallback(() => {
    if (!workspaceId || !seriesId || !currentChapter?.id) return;
    navigate(
      buildChapterProductionUrl(workspaceId, seriesId, {
        chapterId: currentChapter.id,
        tab: 'pre',
      }),
    );
  }, [currentChapter?.id, navigate, seriesId, workspaceId]);

  useEffect(() => {
    if (!tabFromUrl) return;
    if (tabFromUrl === 'comments') {
      setActiveRightDrawer('comments');
    } else if (tabFromUrl === 'changes' && isReviewRole) {
      setActiveRightDrawer('changes');
    } else if (tabFromUrl === 'entities' || tabFromUrl === 'checks') {
      setActiveRightDrawer('bible');
    }
  }, [isReviewRole, setActiveRightDrawer, tabFromUrl]);

  useEffect(() => {
    if (!isReviewRole) return;
    if (scenes.length === 0) {
      setAiReviewSceneId('');
      return;
    }
    const preferred = selectedScene?.id;
    setAiReviewSceneId((prev) =>
      scenes.some((s) => s.id === prev)
        ? prev
        : preferred && scenes.some((s) => s.id === preferred)
          ? preferred
          : scenes[0].id,
    );
  }, [isReviewRole, scenes, selectedScene?.id]);

  const reloadScriptWorkingCopy = useCallback(
    (
      chapId: string,
      options?: { forceEditorSync?: boolean; targetSceneId?: string | null },
    ): Promise<void> => {
      if (!chapId) return Promise.resolve();
      if (reloadInFlightRef.current?.chapterId === chapId) {
        return reloadInFlightRef.current.promise;
      }

      const shouldSync = options?.forceEditorSync ?? !flowDirtyRef.current;
      const run = (async () => {
        const [workingCopy, versions] = await Promise.all([
          typeof chapterService.getScriptWorkingCopy === 'function'
            ? Promise.resolve(chapterService.getScriptWorkingCopy(chapId)).catch(() => null)
            : Promise.resolve(null),
          Promise.resolve(chapterService.getScriptVersions(chapId)).catch(() => null),
          refreshChapterDetail(chapId),
        ]);

        if (shouldSync && versions) {
          const latestId = versions[0]?.id ?? null;
          setExpectedRevisionId(latestId);
          expectedRevisionIdRef.current = latestId;
          const pushedId = currentChapter?.lastSubmittedVersionId;
          if (pushedId) {
            const pushed = versions.find((v) => v.id === pushedId);
            setHasUnpushedChanges(
              !!pushed && !!versions[0] && versions[0].contentHash !== pushed.contentHash,
            );
          } else {
            setHasUnpushedChanges(false);
          }
        }
        setDrawerRefreshTick((n) => n + 1);

        if (!shouldSync) return;

        setConcurrencyError(null);
        clearAutosaveTimer();
        autosaveGenRef.current += 1;
        autosavePausedByConflictRef.current = false;
        lastAutosavedPagesJsonRef.current = null;
        setAutosaveStatus({ kind: 'idle' });
        setUnsavedDraftSubmitError(null);

        let loadedPages: PageDto[] = [];
        let loadedPanels: PanelDto[] = [];
        try {
          const pList = (await pageService.getPagesByChapter(chapId)) || [];
          loadedPages = pList;
          if (pList.length > 0) {
            const panelsByPages = await Promise.all(
              pList.map((page) => panelService.getPanelsByPage(page.id).catch(() => [])),
            );
            panelsByPages.forEach((list, idx) => {
              list.forEach((p) => {
                (p as any).pageNumber = pList[idx].pageNumber;
                loadedPanels.push(p);
              });
            });
          }
        } catch {
          loadedPages = [];
          loadedPanels = [];
        }

        let loadedScenesDetail: SceneDetailDto[] = [];
        try {
          const freshScenes = await scriptLineService.getScenesByChapter(chapId);
          freshScenes.sort((a, b) => a.sceneNumber - b.sceneNumber);
          setScenes(freshScenes);
          loadedScenesDetail = (
            await Promise.all(
              freshScenes.map((s) => scriptLineService.getSceneById(s.id).catch(() => null)),
            )
          ).filter((d): d is SceneDetailDto => d !== null);
          loadedScenesDetail.sort((a, b) => a.sceneNumber - b.sceneNumber);
        } catch {
          loadedScenesDetail = [];
        }

        if (workingCopy && Array.isArray(workingCopy.rows)) {
          const applied = mergeWorkingCopyIntoState(
            chapId,
            workingCopy,
            loadedPages,
            loadedPanels,
            loadedScenesDetail,
            options?.targetSceneId ?? selectedScene?.id,
          );
          setChapterPages(applied.pages);
          setChapterPanels(applied.panels);
          setChapterScenesDetail(applied.scenesDetail);
          setSelectedScene((prev) => {
            const targetId = options?.targetSceneId ?? prev?.id;
            return (
              (targetId ? applied.scenesDetail.find((s) => s.id === targetId) : undefined) ??
              applied.scenesDetail[0] ??
              prev
            );
          });
        } else {
          setChapterPages(loadedPages);
          setChapterPanels(loadedPanels);
          setChapterScenesDetail(loadedScenesDetail);
          setSelectedScene((prev) => {
            const targetId = options?.targetSceneId ?? prev?.id;
            return (
              (targetId ? loadedScenesDetail.find((s) => s.id === targetId) : undefined) ??
              loadedScenesDetail[0] ??
              prev
            );
          });
        }

        flowDirtyRef.current = false;
        setWorkingCopySyncTick((n) => n + 1);
        void loadChapterCast(chapId);
        void loadConsistencyFindings(chapId);

        if (currentChapter?.status === 'InProduction' && assignmentService?.getTaskGrid) {
          void assignmentService
            .getTaskGrid(chapId)
            .then((grid) => {
              const startedIds = new Set(
                (grid?.tasks ?? [])
                  .filter(
                    (tk) =>
                      tk.pageId &&
                      tk.status !== 'Unassigned' &&
                      tk.status !== 'Assigned' &&
                      tk.status !== 'Cancelled',
                  )
                  .map((tk) => tk.pageId!),
              );
              const nums = loadedPages
                .filter((pg) => startedIds.has(pg.id))
                .map((pg) => pg.pageNumber)
                .sort((a, b) => a - b);
              setProtectedPageNumbers(nums);
            })
            .catch(() => setProtectedPageNumbers([]));
        } else {
          setProtectedPageNumbers([]);
        }
      })().finally(() => {
        if (reloadInFlightRef.current?.chapterId === chapId) {
          reloadInFlightRef.current = null;
        }
      });

      reloadInFlightRef.current = { chapterId: chapId, promise: run };
      return run;
    },
    [
      clearAutosaveTimer,
      currentChapter?.status,
      currentChapter?.lastSubmittedVersionId,
      refreshChapterDetail,
      selectedScene?.id,
      loadChapterCast,
      loadConsistencyFindings,
    ],
  );

  // Khôi phục / chấp nhận AI vừa tạo ScriptVersion mới. Đang có chữ chưa lưu thì KHÔNG đè (quy tắc 9): giữ nguyên editor
  // và expectedRevisionId cũ, hiện banner 409 để người dùng tự bấm "Tải lại bản mới nhất" (có hỏi xác nhận).
  const reloadAfterExternalChange = useCallback(
    async (chapId: string, targetSceneId?: string | null) => {
      const dirty = flowDirtyRef.current;
      // Báo trước khi tải: dù tải lại lỗi, người dùng vẫn biết bản trên server đã đổi
      if (dirty) {
        setConcurrencyError(t('scriptStudio.save.conflict'));
      }
      await reloadScriptWorkingCopy(chapId, { forceEditorSync: !dirty, targetSceneId });
    },
    [reloadScriptWorkingCopy, t],
  );

  useEffect(() => {
    const chapId = currentChapter?.id;
    if (!chapId) return;
    const onWorkingCopyChanged = (e: Event) => {
      const detail = (e as CustomEvent<ScriptWorkingCopyChangedDetail>).detail;
      if (!detail || detail.chapterId !== chapId) return;
      void reloadAfterExternalChange(chapId, detail.sceneId ?? selectedScene?.id);
    };
    window.addEventListener(SCRIPT_WORKING_COPY_CHANGED_EVENT, onWorkingCopyChanged);
    return () => {
      window.removeEventListener(SCRIPT_WORKING_COPY_CHANGED_EVENT, onWorkingCopyChanged);
    };
  }, [currentChapter?.id, selectedScene?.id, reloadAfterExternalChange]);

  const handleScriptRestored = useCallback(
    async (res: SaveChapterScriptResult, fromVersionNumber: number) => {
      if (!currentChapter?.id) return;
      await reloadAfterExternalChange(currentChapter.id, selectedScene?.id);
      const warningSuffix =
        res.warnings && res.warnings.length > 0 ? ` (${res.warnings.join(' · ')})` : '';
      notify(
        t('scriptStudio.versions.restoredToastTitle'),
        `${t('scriptStudio.versions.restoredToastBody', {
          from: fromVersionNumber,
          to: res.versionNumber,
        })}${warningSuffix}`,
      );
    },
    [currentChapter?.id, selectedScene?.id, reloadAfterExternalChange, notify, t],
  );

  const handleReloadLatestWorkingCopy = useCallback(async () => {
    if (!currentChapter?.id) return;
    if (flowDirtyRef.current) {
      const accepted = await confirm({
        title: t('scriptStudio.save.reloadConfirmTitle'),
        description: t('scriptStudio.save.reloadConfirmBody'),
        confirmText: t('scriptStudio.save.reloadConfirmBtn'),
        cancelText: t('scriptStudio.save.keepEditingBtn'),
        variant: 'warning',
      });
      if (!accepted) return;
    }
    await reloadScriptWorkingCopy(currentChapter.id, {
      forceEditorSync: true,
      targetSceneId: selectedScene?.id,
    });
  }, [currentChapter?.id, selectedScene?.id, confirm, reloadScriptWorkingCopy, t]);

  const handleAiReload = async (acceptedKind?: AiSuggestionKind) => {
    if (!currentChapter?.id) return;
    if (createsScriptVersionOnAccept(acceptedKind)) {
      await reloadAfterExternalChange(currentChapter.id, selectedScene?.id);
      return;
    }
    await reloadScriptWorkingCopy(currentChapter.id, {
      forceEditorSync: !flowDirtyRef.current,
      targetSceneId: selectedScene?.id,
    });
  };

  // Copilot viết lại 1 dòng thoại (writer.rewrite) hoặc gợi ý dòng tiếp theo (writer.next_line)
  const [rewritingLineId, setRewritingLineId] = useState<string | null>(null);
  const [runningNextLineKind, setRunningNextLineKind] = useState<NextLineKind | null>(null);
  const [decidingLineId, setDecidingLineId] = useState<string | null>(null);
  const [activeCopilotLineId, setActiveCopilotLineId] = useState<string | null>(null);
  const [lineCopilotSuggestions, setLineCopilotSuggestions] = useState<
    Record<string, AiSuggestionDto>
  >({});
  const [lineCopilotErrors, setLineCopilotErrors] = useState<Record<string, string>>({});
  const [lineCopilotRerunable, setLineCopilotRerunable] = useState<Record<string, boolean>>({});
  const [aiScriptPreview, setAiScriptPreview] = useState<AiSuggestionDto | null>(null);

  useEffect(() => {
    setLineCopilotSuggestions({});
    setLineCopilotErrors({});
    setLineCopilotRerunable({});
    setActiveCopilotLineId(null);
    setRunningNextLineKind(null);
  }, [currentChapter?.id]);

  const handleRewriteLineById = async (lineId: string, revisionOfSuggestionId?: string) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    if (!effectiveSeriesId || !lineId) return;
    setRewritingLineId(lineId);
    setActiveCopilotLineId(lineId);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[lineId]) return prev;
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    try {
      const sug = await aiAgentsService.runCopilot(effectiveSeriesId, {
        task: 'writer.rewrite',
        lineId,
        ...(revisionOfSuggestionId ? { revisionOfSuggestionId } : {}),
      });
      setLineCopilotSuggestions((prev) => ({ ...prev, [lineId]: sug }));
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiCopilotFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [lineId]: msg }));
      notify(t('writer.scriptEditor.aiCopilotErrorTitle'), msg);
      if (err?.status === 409) {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setRewritingLineId((cur) => (cur === lineId ? null : cur));
    }
  };

  const handleRunNextLine = async ({
    sceneId,
    kind,
    afterLineId,
    speaker,
    revisionOfSuggestionId,
  }: {
    sceneId: string;
    kind: NextLineKind;
    afterLineId: string | null;
    speaker?: string | null;
    revisionOfSuggestionId?: string;
  }) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    if (!effectiveSeriesId || !sceneId) return;
    const slotKey = afterLineId || `scene-end:${sceneId}`;
    setRunningNextLineKind(kind);
    setActiveCopilotLineId(slotKey);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[slotKey]) return prev;
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    try {
      const sug = await aiAgentsService.runNextLine(effectiveSeriesId, {
        sceneId,
        kind,
        afterLineId,
        ...(speaker ? { speaker } : {}),
        ...(revisionOfSuggestionId ? { revisionOfSuggestionId } : {}),
      });
      setLineCopilotSuggestions((prev) => ({ ...prev, [slotKey]: sug }));
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiCopilotFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [slotKey]: msg }));
      notify(t('writer.scriptEditor.aiCopilotErrorTitle'), msg);
      if (err?.status === 409) {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setRunningNextLineKind(null);
    }
  };

  const handleDecideLineCopilot = async (
    lineId: string,
    suggestion: AiSuggestionDto,
    decision: 'accept' | 'reject' | 'request-changes',
    reason?: string,
  ) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    if (!effectiveSeriesId || !currentChapter) return;
    setDecidingLineId(lineId);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[lineId]) return prev;
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    try {
      const res = await aiAgentsService.review(effectiveSeriesId, suggestion.id, decision, {
        ...(reason ? { reason } : {}),
        chapterVersion: currentChapter.versionVector,
      });
      if (decision === 'accept') {
        setCurrentChapter((prev) => (prev ? { ...prev, versionVector: res.chapterVersion } : prev));
        setLineCopilotSuggestions((prev) => {
          const next = { ...prev };
          delete next[lineId];
          return next;
        });
        await handleAiReload(suggestion.kind);
      } else {
        setLineCopilotSuggestions((prev) => ({
          ...prev,
          [lineId]: {
            ...suggestion,
            status: res.status,
            canDecide: false,
            canAccept: false,
          },
        }));
        // "Yêu cầu sửa": chạy lại AI với lý do của người duyệt (BE ghép lý do vào đầu vào, BR-02)
        if (decision === 'request-changes') {
          if (suggestion.kind === 'LineRewrite') {
            await handleRewriteLineById(lineId, suggestion.id);
          } else if (suggestion.kind === 'ScriptLineInsert') {
            const p = suggestion.payload as unknown as NextLineSuggestion;
            await handleRunNextLine({
              sceneId: p.sceneId,
              kind: p.kind as NextLineKind,
              afterLineId: p.afterLineId ?? null,
              speaker: p.speaker ?? null,
              revisionOfSuggestionId: suggestion.id,
            });
          }
        }
      }
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiDecisionFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [lineId]: msg }));
      if (decision === 'accept' && isBibleStaleAiConflict(err)) {
        setLineCopilotRerunable((prev) => ({ ...prev, [lineId]: true }));
      }
      notify(t('writer.scriptEditor.aiDecisionErrorTitle'), msg);
      if (err?.status === 409 || err?.code === 'CONFLICT') {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setDecidingLineId((cur) => (cur === lineId ? null : cur));
    }
  };

  const handleRerunLineCopilot = async (slotKey: string) => {
    const sug = lineCopilotSuggestions[slotKey];
    if (!sug) return;
    setConcurrencyError(null);
    if (sug.kind === 'LineRewrite') {
      await handleRewriteLineById(slotKey);
    } else if (sug.kind === 'ScriptLineInsert') {
      const p = sug.payload as unknown as NextLineSuggestion;
      await handleRunNextLine({
        sceneId: p.sceneId,
        kind: p.kind as NextLineKind,
        afterLineId: p.afterLineId ?? null,
        speaker: p.speaker ?? null,
      });
    }
  };

  const currentSceneDto = useMemo(
    () => scenes.find((s) => s.id === selectedScene?.id),
    [scenes, selectedScene?.id],
  );
  const sceneHasPanels = useMemo(() => {
    if (!selectedScene) return false;
    return (
      (selectedScene.scriptLines && selectedScene.scriptLines.some((l) => !!l.panelId)) ||
      (currentSceneDto?.pagesCount ?? 0) > 0
    );
  }, [selectedScene, currentSceneDto]);

  const previewScenes =
    chapterScenesDetail.length > 0 ? chapterScenesDetail : selectedScene ? [selectedScene] : [];
  const pendingLineRewrite = activeCopilotLineId
    ? lineCopilotSuggestions[activeCopilotLineId]
    : null;
  const scriptPreviewSuggestion =
    aiScriptPreview ?? (pendingLineRewrite?.status === 'Pending' ? pendingLineRewrite : null);
  const scriptPreviewScene = previewScenes.find((s) =>
    scriptPreviewSuggestion?.sceneId
      ? s.id === scriptPreviewSuggestion.sceneId
      : s.scriptLines?.some((l) => l.id === activeCopilotLineId),
  );

  const aiReadingDirection = toAiReadingDirection(seriesDetail?.readingDirection);
  const aiNameById = Object.fromEntries(
    allBibleEntries.map((e) => [e.id, getBibleEntryNameWithStage(e)]),
  );
  const scriptAiContext = useMemo<AiScriptDraftContext | undefined>(() => {
    if (!selectedScene) return undefined;
    const parsedSummary = parseScenePanelRange(selectedScene.summary);
    const sceneLines = Array.isArray(selectedScene.scriptLines) ? selectedScene.scriptLines : null;
    return {
      sceneTitle:
        selectedScene.heading || t('scriptStudio.scenes.scene', { n: selectedScene.sceneNumber }),
      sceneSummary: parsedSummary.cleanSummary || selectedScene.summary?.trim() || null,
      onOpenScenes: () => setActiveLeftDrawer('scenes'),
      hasStoryArc: seriesDetail ? Boolean(seriesDetail.storyArc?.trim()) : undefined,
      hasChapterOutline: currentChapter ? Boolean(currentChapter.outline?.trim()) : undefined,
      chapterOutline: currentChapter?.outline?.trim() || '',
      bibleEntryCount: allBibleEntries.filter((e) => e.isActive !== false).length,
      sceneLineCount: sceneLines ? sceneLines.length : undefined,
      linkedPanelLineCount: sceneLines
        ? sceneLines.filter((l) => l.panelId != null && l.panelId !== '').length
        : undefined,
      bibleCharacters: characters
        .filter((c) => c.isActive !== false)
        .map((c) => ({ id: c.id, name: getBibleEntryNameWithStage(c) })),
      onOpenBible: () => setActiveRightDrawer('bible'),
      onOpenStoryboard: () => setActiveRightDrawer('ai-storyboard'),
    };
  }, [
    selectedScene,
    t,
    setActiveLeftDrawer,
    seriesDetail,
    currentChapter,
    allBibleEntries,
    characters,
    setActiveRightDrawer,
  ]);

  // Lọc danh sách phân cảnh
  const filteredScenes = scenes
    .filter((s): s is SceneDto => Boolean(s && s.id))
    .filter((s) => {
      if (!sceneSearchQuery.trim()) return true;
      const q = sceneSearchQuery.toLowerCase();
      return (
        (s.heading && s.heading.toLowerCase().includes(q)) ||
        (s.summary && s.summary.toLowerCase().includes(q)) ||
        String(s.sceneNumber).includes(q)
      );
    });

  // Đưa Bộ truyện / Chương, các công đoạn kịch bản và nút Gửi duyệt lên header chung (giống Bàn vẽ).
  // Handler đi qua ref vì chúng được tạo lại mỗi lần render; đưa trực tiếp vào deps sẽ gây vòng lặp setHeaderConfig.
  const focusHeader = useFocusHeaderContext();
  const isWriterRole = normRole === 'WRITER' || effectiveRole === 'WRITER';
  // D12 / F#20: Writer gửi duyệt (Draft) / gửi lại khi đã sửa sau lần gửi (InReview).
  // Producer Start Production nằm ở ScriptReviewView và SeriesChaptersModal; màn Writer header giữ trạng thái read-only.
  const scriptAction: 'submit' | 'resubmit' | null =
    !currentChapter || isChapterContentLocked
      ? null
      : isWriterRole && scriptStatus === 'Draft'
        ? 'submit'
        : isWriterRole && isScriptInReview
          ? 'resubmit'
          : null;
  // Cho phép nộp kịch bản trước khi hoàn thành series bible (submitGate không chặn nộp kịch bản)
  const isSubmitBlocked = false;
  const isStartBlocked = !isScriptFrozen && chapterCast?.gate?.canStart === false;

  // Gửi lại chỉ khi đã lưu thay đổi sau lần gửi duyệt gần nhất
  const canSubmitScript =
    scriptAction !== null && (scriptAction !== 'resubmit' || hasUnpushedChanges);
  const scriptStageIndex = isScriptFrozen ? 2 : isScriptInReview ? 1 : 0;

  const submitScriptRef = React.useRef<() => void>(() => {});
  const selectChapterRef = React.useRef(handleSelectChapter);
  useEffect(() => {
    submitScriptRef.current = () => {
      if (scriptAction === 'submit' || scriptAction === 'resubmit') void handleSubmitScript();
    };
    selectChapterRef.current = handleSelectChapter;
  });

  const headerChapters = useMemo(
    () =>
      chapters.map((c) => ({
        id: c.id,
        chapterNumber: c.chapterNumber,
        title: c.title,
      })),
    [chapters],
  );

  const scriptDueDate = formatWorkDeadline(currentChapter?.targetReleaseDate, lang);
  const chapterMeta = [
    t(`writer.scriptEditor.status.${scriptStatus}`),
    scriptDueDate ? t('dueDate', { date: scriptDueDate }) : t('writer.scriptEditor.noDueDate'),
  ].join(' · ');

  useEffect(() => {
    if (!focusHeader?.isInsideFocusLayout || !currentChapter) return;
    const chapterPath =
      workspaceId && seriesId && (isWriterRole || isReviewRole)
        ? buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: currentChapter.id,
            tab: isReviewRole ? 'script' : returnTab,
          })
        : undefined;
    focusHeader.setHeaderConfig({
      seriesTitle: seriesDetail?.title,
      seriesPath:
        chapterPath ??
        (workspaceId && seriesId ? buildSeriesPath(workspaceId, seriesId, 'script') : undefined),
      chapterPath,
      chapters: headerChapters,
      currentChapterId: currentChapter.id,
      chapterMeta,
      showScriptSuffix: false,
      onSelectChapter: (id: string) => selectChapterRef.current(id),
      stages: [],
      isStageFlowCompleted: isScriptFrozen,
      isSubmittingStage: submittingToEditor,
      onSubmitStage: canSubmitScript ? () => submitScriptRef.current() : undefined,
      submitButtonLabel:
        scriptAction === 'resubmit'
          ? t('scriptStudio.submit.resubmit', 'Gửi lại kịch bản')
          : t('scriptStudio.submit.writer', 'Gửi duyệt kịch bản'),
      showWithdrawButton: isWriterRole && isScriptInReview && !isScriptFrozen,
      onWithdrawStage:
        isWriterRole && isScriptInReview && !isScriptFrozen
          ? () => void handleRecallScript()
          : undefined,
      withdrawButtonLabel: t('scriptStudio.recall.button', 'Rút về bản thảo'),
      isWithdrawingStage: isRecalling,
      readerUrl:
        workspaceId && seriesId && currentChapter.id
          ? buildRoleChapterReaderUrl('writer', workspaceId, seriesId, currentChapter.id)
          : undefined,
    });
  }, [
    focusHeader,
    currentChapter,
    returnTab,
    seriesDetail?.title,
    workspaceId,
    seriesId,
    headerChapters,
    chapterMeta,
    isScriptFrozen,
    submittingToEditor,
    canSubmitScript,
    scriptAction,
    isWriterRole,
    isScriptInReview,
    isRecalling,
    handleRecallScript,
    t,
  ]);

  useEffect(() => {
    return () => {
      focusHeader?.setHeaderConfig(null);
    };
  }, [focusHeader]);

  // Nếu chưa chọn Chapter (hoặc vừa vào trang chưa có query chapterId): Hiển thị màn hình Chọn Chương
  if (!currentChapter) {
    return (
      <div className='w-full flex-1 flex flex-col min-h-0 overflow-y-auto bg-studio-paper-warm text-studio-ink custom-scrollbar'>
        <ScriptChapterList
          chapters={chapters}
          seriesDetail={seriesDetail}
          canCreateChapter={canCreateChapter}
          loadingChapters={loadingChapters}
          onSelectChapter={(chap) => handleSelectChapter(chap.id)}
          onCreateChapter={canCreateChapter ? handleCreateNewChapter : undefined}
          onShowToast={notify}
          presentationMode={isArtistReference ? 'reference' : 'editor'}
        />
      </div>
    );
  }

  // Con trỏ sang cảnh khác: cập nhật cảnh đang làm việc (cho AI, Lịch sử) mà không đổi URL hay cuộn trang
  const handleCaretSceneChange = (sceneId: string) => {
    if (selectedScene?.id === sceneId) return;
    const detail = chapterScenesDetail.find((sc) => sc.id === sceneId);
    if (detail) setSelectedScene(detail);
  };

  return (
    <div className='flex-1 flex flex-col bg-studio-paper h-[calc(100dvh-64px)] overflow-hidden text-studio-ink'>
      <h1 className='sr-only'>
        {isArtistReference
          ? t('writer.scriptEditor.referenceSrHeading')
          : t('writer.scriptEditor.srHeading')}
      </h1>

      {deleteBlockedError && (
        <Alert
          tone='danger'
          data-testid='delete-blocked-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setDeleteBlockedError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          {deleteBlockedError}
        </Alert>
      )}

      {scriptLockedReason && (
        <Alert
          tone='danger'
          announce
          data-testid='script-locked-reason-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setScriptLockedReason(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-bold'>{t('scriptStudio.save.lockedTitle')}</span>
          <span className='ml-2'>{scriptLockedReason}</span>
        </Alert>
      )}

      {versionsLoadError !== null && canEditScript && (
        <Alert
          tone='danger'
          data-testid='script-versions-load-error-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              data-testid='script-versions-retry-btn'
              onClick={() => setVersionsTick((n) => n + 1)}
            >
              {t('scriptStudio.save.versionsRetry')}
            </Button>
          }
        >
          {t('scriptStudio.save.versionsLoadFailed')} {versionsLoadError}
        </Alert>
      )}

      {concurrencyError && (
        <Alert
          tone='warning'
          data-testid='concurrency-error-banner'
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setConcurrencyError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => void handleReloadLatestWorkingCopy()}
            >
              {t('scriptStudio.gn.reloadLatest', 'Tải lại bản mới nhất')}
            </Button>
          }
        >
          {concurrencyError}
        </Alert>
      )}

      {unsavedDraftSubmitError && (
        <Alert
          tone='warning'
          data-testid='unsaved-draft-submit-banner'
          dismissLabel={t('common.close', 'Đóng')}
          onDismiss={() => setUnsavedDraftSubmitError(null)}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            canEditScript && !isChapterLocked ? (
              <Button
                size='sm'
                variant='primary'
                data-testid='save-before-submit-btn'
                onClick={triggerManualSave}
              >
                {t('scriptStudio.autosave.saveNowBtn', 'Lưu ngay (Ctrl+S)')}
              </Button>
            ) : undefined
          }
        >
          {unsavedDraftSubmitError}
        </Alert>
      )}

      {pendingDraft && canEditScript && !isChapterLocked && (
        <Alert
          tone={pendingDraft.isBaseOutdated ? 'warning' : 'info'}
          announce={!pendingDraft.isBaseOutdated}
          data-testid='script-draft-recovery-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
          title={
            <>
              {t(
                'scriptStudio.autosave.draftBannerTitle',
                'Có bản nháp tự lưu chưa được lưu thành phiên bản',
              )}
              <span className='ml-2 font-normal opacity-80'>
                {t('scriptStudio.autosave.draftBannerMeta', {
                  time: formatAutosaveTime(pendingDraft.updatedAt),
                  count: pendingDraft.lineCount,
                  defaultValue: `Tự lưu lúc ${formatAutosaveTime(pendingDraft.updatedAt)} · ${pendingDraft.lineCount} dòng`,
                })}
              </span>
            </>
          }
          action={
            <div className='flex items-center gap-2'>
              <Button
                size='sm'
                variant='primary'
                data-testid='restore-script-draft-btn'
                disabled={
                  discardingDraft ||
                  (loadingScenes && chapterScenesDetail.length === 0 && !selectedScene)
                }
                onClick={handleRestorePendingDraft}
              >
                {t('scriptStudio.autosave.restoreDraftBtn', 'Khôi phục bản nháp')}
              </Button>
              <Button
                size='sm'
                variant='secondary'
                data-testid='discard-script-draft-btn'
                disabled={discardingDraft}
                onClick={() => void handleDiscardPendingDraft()}
              >
                {discardingDraft
                  ? t('scriptStudio.autosave.discardingDraftBtn', 'Đang bỏ...')
                  : t('scriptStudio.autosave.discardDraftBtn', 'Bỏ')}
              </Button>
            </div>
          }
        >
          {pendingDraft.isBaseOutdated && (
            <p data-testid='script-draft-outdated-warning' className='font-medium'>
              {t(
                'scriptStudio.autosave.draftOutdatedWarning',
                'Cảnh báo: Bản nháp này được dựng trên phiên bản kịch bản cũ hơn bản mới nhất hiện tại.',
              )}
            </p>
          )}
        </Alert>
      )}

      {/* Toolbar row full-width: Chuẩn Stitch Writer Studio (Phân cảnh toggle + Series Bible / Góp ý / Version + Ctrl+S + Lưu) */}
      <div className='w-full bg-studio-paper border-b border-studio-line-soft px-4 py-2 flex items-center justify-between text-[13px] select-none shrink-0 z-30 shadow-[0_1px_2px_rgba(0,0,0,0.02)]'>
        {/* Left: Phân cảnh toggle */}
        <div className='flex items-center gap-2 shrink-0'>
          <button
            type='button'
            id='btn-toggle-scene-drawer'
            data-testid='rail-scenes-btn'
            onClick={() => toggleLeftDrawer('scenes')}
            title={t('collaboration.writerStudio.sceneOutline', 'Phân cảnh')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border transition-colors shadow-2xs mr-1 cursor-pointer text-xs font-semibold ${
              activeLeftDrawer === 'scenes'
                ? 'border-primary/40 bg-studio-accent-soft text-primary'
                : 'border-studio-line-soft/80 hover:border-primary/40 bg-studio-paper-pure text-studio-ink'
            }`}
          >
            <Clapperboard className='w-4 h-4 text-studio-accent-hover' />
            <span>{t('collaboration.writerStudio.sceneOutline', 'Phân cảnh')}</span>
            <CountChip className='font-mono'>{filteredScenes.length}</CountChip>
          </button>
        </div>

        {/* Center space */}
        <div className='flex-1 flex items-center justify-center' />

        {/* Right: Drawer tabs (Series Bible, Góp ý, Version, Thay đổi, AI Review) + Producer Start Production */}
        <div className='flex items-center gap-2 shrink-0 text-studio-ink-muted text-xs'>
          {isProducer && isScriptInReview && currentChapter.status !== 'InProduction' && (
            <div className='flex items-center gap-2 mr-1'>
              {openScriptComments.length > 0 && (
                <span
                  data-testid='open-comments-warning'
                  className='inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800'
                >
                  <AlertTriangle className='h-3.5 w-3.5 text-amber-600' aria-hidden='true' />
                  {tReview('scriptReview.lifecycle.openCommentsWarning', {
                    count: openScriptComments.length,
                  })}
                </span>
              )}
              <button
                type='button'
                data-testid='producer-start-production-btn'
                onClick={handleStartProduction}
                className='inline-flex items-center gap-1.5 rounded-lg bg-studio-accent-hover px-3.5 py-1.5 text-xs font-semibold text-studio-accent-ink hover:bg-studio-accent-dark shadow-xs cursor-pointer'
              >
                <Play className='h-3.5 w-3.5' aria-hidden='true' />
                {tReview('scriptReview.lifecycle.startProduction')}
              </button>
            </div>
          )}

          {isReviewRole && scenes.length > 0 && (
            <button
              type='button'
              data-testid='editor-ai-review-open'
              disabled={!aiReviewSceneId || !currentChapter}
              onClick={() => setAiReviewOpen(true)}
              className='inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer'
            >
              <Sparkles className='h-3.5 w-3.5' aria-hidden='true' />
              {tFeatures('aiAgents.editorReview.button')}
            </button>
          )}

          <div
            className='flex items-center gap-1 bg-studio-paper-warm p-0.5 rounded-lg border border-studio-line-soft/80 shadow-2xs mr-1 select-none'
            id='toolbar-drawer-tabs'
          >
            <button
              type='button'
              id='right-tab-btn-bible'
              data-testid='rail-characters-btn'
              onClick={() => toggleRightDrawer('bible')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeRightDrawer === 'bible'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <BookOpen className='w-3.5 h-3.5' />
              <span>Series Bible</span>
            </button>

            <button
              type='button'
              id='right-tab-btn-feedback'
              data-testid='rail-comments-btn'
              onClick={() => toggleRightDrawer('comments')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                activeRightDrawer === 'comments'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <MessageSquare className='w-3.5 h-3.5' />
              <span>
                {tReview('scriptReview.comments.tab', { count: openScriptComments.length })}
              </span>
            </button>

            {isReviewRole && (
              <button
                type='button'
                id='right-tab-btn-changes'
                data-testid='right-tab-btn-changes'
                onClick={() => toggleRightDrawer('changes')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                  activeRightDrawer === 'changes'
                    ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                    : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
                }`}
              >
                <GitCompareArrows className='w-3.5 h-3.5' />
                <span>{tReview('scriptReview.tabs.versions')}</span>
              </button>
            )}

            <button
              type='button'
              id='right-tab-btn-history'
              data-testid='open-script-history-btn'
              onClick={() => toggleRightDrawer('versions')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer ${
                activeRightDrawer === 'versions'
                  ? 'bg-studio-accent-hover text-studio-accent-ink shadow-xs font-semibold'
                  : 'text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              }`}
            >
              <History className='w-3.5 h-3.5' />
              <span>{t('scriptStudio.versions.title')}</span>
            </button>

            {canViewProvenanceReport(effectiveRole) && currentChapter?.id && seriesId && (
              <button
                type='button'
                data-testid='open-script-provenance-btn'
                onClick={() => setProvenanceOpen(true)}
                className='inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-all cursor-pointer text-studio-ink-muted hover:bg-studio-track/60 font-medium'
              >
                <GitBranch className='w-3.5 h-3.5' />
                <span>{tFeatures('productionWorkspace.taskEditor.historyProvenance')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {isArtistReference && (
        <Alert
          tone='neutral'
          announce
          data-testid='artist-script-reference-banner'
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-semibold'>{t('writer.scriptEditor.referenceReadOnlyBanner')}</span>
        </Alert>
      )}

      {/* Kịch bản đã chốt (Gate 1): giải thích vì sao editor chỉ đọc */}
      {isScriptFrozen && !isArtistReference && (
        <Alert
          tone='neutral'
          announce
          data-testid='script-frozen-banner'
          icon={<Lock className='size-4' aria-hidden='true' />}
          className='shrink-0 rounded-none border-x-0 border-t-0'
        >
          <span className='font-bold'>{t('writer.statusDrawer.frozenBadge')}</span>
          <span className='ml-2'>{t('writer.statusDrawer.frozenHandoffDesc')}</span>{' '}
          <span className='text-studio-ink-muted'>
            {t('writer.statusDrawer.frozenReadOnlyDesc')}
          </span>
        </Alert>
      )}

      {/* Bảo vệ trang đang sản xuất: hiển thị các trang đã có công đoạn đang vẽ để Writer không xóa nhầm */}
      {currentChapter?.status === 'InProduction' &&
        !isScriptFrozen &&
        protectedPageNumbers.length > 0 && (
          <div
            data-testid='production-protected-pages-bar'
            title={t('scriptStudio.protectedPagesTitle')}
            className='shrink-0 border-b border-amber-200 bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900 flex items-center gap-2'
          >
            <Lock className='w-3.5 h-3.5 text-amber-600 shrink-0' aria-hidden='true' />
            <span>
              Trang đã có bản vẽ (được khóa xóa):{' '}
              <strong>{protectedPageNumbers.map((n) => `Trang ${n}`).join(', ')}</strong>
            </span>
          </div>
        )}

      {/* Gate 1 bị chặn: còn biến thể Bible chưa khoá Canon (F#24) */}
      {isStartBlocked && (chapterCast?.gate?.blockers?.length ?? 0) > 0 && (
        <Alert
          tone='danger'
          announce
          data-testid='start-blocked-banner'
          icon={<AlertTriangle className='size-4' aria-hidden='true' />}
          className='shrink-0 rounded-none border-x-0 border-t-0'
          action={
            workspaceId && seriesId ? (
              <Link
                to={`/workspaces/${workspaceId}/series/${seriesId}/bible`}
                className='font-semibold text-rose-700 hover:text-rose-900 underline'
              >
                {t('writer.statusDrawer.openBibleForCanon')}
              </Link>
            ) : undefined
          }
        >
          <strong>{t('scriptStudio.cast.startBlockedBanner', 'Chưa thể bắt đầu sản xuất')}:</strong>{' '}
          {t('writer.statusDrawer.startBlockedCount', {
            count: chapterCast?.gate?.blockers?.length ?? 0,
          })}
        </Alert>
      )}

      {/* 3. Bàn viết: ngăn kéo phân cảnh (trái) | editor surface (giữa) | drawers (phải) */}
      <div className='flex-1 flex overflow-hidden relative'>
        {activeLeftDrawer === 'scenes' && (
          <ScriptScenesDrawer
            scenes={filteredScenes}
            sceneDetails={chapterScenesDetail}
            selectedSceneId={selectedScene?.id}
            canEdit={canEditScript && !isChapterLocked}
            onSelect={handleSelectScene}
            onAdd={handleOpenCreateScene}
            onRenameSelected={handleOpenEditScene}
            onDelete={(s) => setSceneToDelete(s)}
            onClose={() => setActiveLeftDrawer(null)}
            onDeleteChapter={
              isProducer && currentChapter && !isChapterLocked
                ? () => setChapterToDelete(currentChapter)
                : undefined
            }
          />
        )}

        {activeLeftDrawer !== 'scenes' && (
          <button
            type='button'
            id='scene-collapsed-tab'
            data-testid='scene-collapsed-tab'
            onClick={() => toggleLeftDrawer('scenes')}
            title={t('scriptStudio.scenes.openListTitle')}
            className='w-11 bg-studio-paper border-r border-studio-line-soft flex flex-col items-center py-3 gap-3 shrink-0 cursor-pointer hover:bg-studio-hover transition-colors select-none'
          >
            <span className='w-7 h-7 rounded flex items-center justify-center text-studio-accent-hover bg-studio-accent-hover/10 border border-studio-accent-hover/20 hover:bg-studio-accent-hover hover:text-white transition-colors'>
              <PanelLeft className='w-4 h-4' />
            </span>
            <CountChip className='font-mono'>{filteredScenes.length}</CountChip>
            <div className='flex items-center gap-1.5 text-xs font-semibold tracking-wider text-studio-ink uppercase py-3 [writing-mode:vertical-rl] rotate-180 flex-1 flex justify-center'>
              <Clapperboard className='w-3.5 h-3.5 text-studio-accent-hover rotate-90' />
              <span>{t('scriptStudio.scenes.title', 'Phân cảnh')}</span>
            </div>
          </button>
        )}

        <div className='flex-1 flex flex-col overflow-hidden min-w-0 bg-studio-paper-warm'>
          {isReviewRole && pushedVersion ? (
            <main className='min-h-0 min-w-0 flex-1 overflow-y-auto'>
              <div className='mx-auto mt-4 max-w-4xl px-4 sm:px-6'>
                <div className='rounded-lg border border-amber-200 bg-amber-50 px-4 py-2'>
                  <p className='text-xs leading-normal text-amber-900'>
                    {scriptStatus === 'Draft'
                      ? tReview('scriptReview.lifecycle.draftNotice')
                      : scriptStatus === 'Frozen'
                        ? tReview('scriptReview.lifecycle.frozenNotice')
                        : tReview('scriptReview.lifecycle.inReviewNotice')}
                  </p>
                </div>
              </div>
              <SubmittedScriptPane
                rows={submittedRows}
                renderText={renderSubmittedRow}
                marks={reviewMarks}
                comments={scriptComments}
                canComment={canReviewComment}
                activeLineId={activeCommentLineId}
                onSelectLine={setActiveCommentLineId}
                composer={commentComposer}
                onStartComment={setCommentComposer}
                onSaveComment={handleSaveReviewComment}
                onCancelComment={() => setCommentComposer(null)}
                writerName={
                  pushedVersion?.version?.authorName ||
                  currentChapter?.createdBy ||
                  tReview('scriptReview.manuscript.defaultWriter', 'Writer')
                }
                cast={chapterCast}
                bibleEntries={allBibleEntries}
              />
            </main>
          ) : (loadingScenes || loadingChapters || loadingDetail) &&
            chapterScenesDetail.length === 0 &&
            !selectedScene ? (
            <div className='flex-1 flex flex-col items-center justify-center text-center p-12 text-studio-ink-subtle'>
              <Spinner size='lg' tone='brand' className='mx-auto mb-3 flex w-fit' />
              <p className='font-serif text-base text-studio-ink'>
                {t('writer.scriptEditor.loadingScript')}
              </p>
            </div>
          ) : (
            <ScreenplayFlowEditor
              key={currentChapter?.id || 'flow-editor'}
              chapterId={currentChapter?.id}
              scenes={
                chapterScenesDetail.length > 0
                  ? chapterScenesDetail
                  : selectedScene
                    ? [selectedScene]
                    : []
              }
              pages={chapterPages}
              panels={flowPanels}
              canEditScript={canEditScript}
              registerSetPanelStage={canEditCast ? registerSetPanelStage : undefined}
              isChapterLocked={isChapterLocked}
              comments={openScriptComments}
              canResolveComment={isWriterRole}
              onResolveComment={handleResolveComment}
              isCommentsSidePanelOpen={activeRightDrawer === 'comments'}
              onToggleCommentsSidePanel={() => toggleRightDrawer('comments')}
              activeLineId={activeCommentLineId}
              activePanel={activePanelJump}
              onCursorPanelChange={setCursorPanel}
              allBibleEntries={allBibleEntries}
              onRewriteLineId={
                canEditScript && !isChapterLocked ? handleRewriteLineById : undefined
              }
              rewritingLineId={rewritingLineId}
              diffPreview={
                scriptPreviewSuggestion && scriptPreviewScene ? (
                  <ScriptDiffPreview
                    suggestion={scriptPreviewSuggestion}
                    scene={scriptPreviewScene}
                    nameById={aiNameById}
                  />
                ) : undefined
              }
              flowAiSlot={
                activeCopilotLineId &&
                (lineCopilotErrors[activeCopilotLineId] ||
                  (canEditScript &&
                    !isChapterLocked &&
                    lineCopilotSuggestions[activeCopilotLineId])) ? (
                  <div className='space-y-2'>
                    {lineCopilotErrors[activeCopilotLineId] && (
                      <div
                        role='alert'
                        data-testid='copilot-ai-error'
                        className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800'
                      >
                        <span className='min-w-0 flex-1'>
                          {lineCopilotErrors[activeCopilotLineId]}
                        </span>
                        {lineCopilotRerunable[activeCopilotLineId] &&
                          canEditScript &&
                          !isChapterLocked &&
                          lineCopilotSuggestions[activeCopilotLineId] && (
                            <button
                              type='button'
                              data-testid='copilot-rerun-ai-btn'
                              disabled={
                                rewritingLineId === activeCopilotLineId ||
                                runningNextLineKind !== null ||
                                decidingLineId === activeCopilotLineId
                              }
                              onClick={() => void handleRerunLineCopilot(activeCopilotLineId)}
                              className='shrink-0 inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50'
                            >
                              <Sparkles className='h-3 w-3' aria-hidden='true' />
                              {t('features.aiAgents.assist.rerunAi', 'Chạy lại AI')}
                            </button>
                          )}
                      </div>
                    )}
                    {canEditScript &&
                      !isChapterLocked &&
                      lineCopilotSuggestions[activeCopilotLineId] && (
                        <SuggestionCard
                          suggestion={lineCopilotSuggestions[activeCopilotLineId]}
                          seriesId={seriesId || currentChapter?.seriesId}
                          busy={decidingLineId === activeCopilotLineId}
                          nameById={aiNameById}
                          onDecide={(decision, reason) =>
                            void handleDecideLineCopilot(
                              activeCopilotLineId,
                              lineCopilotSuggestions[activeCopilotLineId],
                              decision,
                              reason,
                            )
                          }
                        />
                      )}
                  </div>
                ) : undefined
              }
              onSave={handleSaveScript}
              syncRevision={workingCopySyncTick}
              onDirtyChange={(dirty) => {
                flowDirtyRef.current = dirty;
                setHasFlowDirty(dirty);
              }}
              onContentChange={scheduleAutosave}
              autosaveStatusNode={
                canEditScript && !isChapterLocked && autosaveStatus.kind !== 'idle' ? (
                  <span
                    data-testid='script-autosave-status'
                    title={autosaveStatus.kind === 'error' ? autosaveStatus.message : undefined}
                    className={`text-xs font-medium ${
                      autosaveStatus.kind === 'error'
                        ? 'text-rose-700'
                        : autosaveStatus.kind === 'conflict'
                          ? 'text-amber-700'
                          : autosaveStatus.kind === 'saving' || autosaveStatus.kind === 'pending'
                            ? 'text-studio-ink-muted'
                            : 'text-emerald-700'
                    }`}
                  >
                    {autosaveStatus.kind === 'saving'
                      ? t('scriptStudio.autosave.saving', 'Đang tự lưu nháp...')
                      : autosaveStatus.kind === 'pending'
                        ? t('scriptStudio.autosave.pending')
                        : autosaveStatus.kind === 'error'
                          ? autosaveStatus.message
                          : autosaveStatus.kind === 'conflict'
                            ? t('scriptStudio.autosave.pausedConflict', 'Đã tạm dừng tự lưu')
                            : t('scriptStudio.autosave.savedAt', {
                                time: formatAutosaveTime(autosaveStatus.updatedAt),
                                defaultValue: `Đã tự lưu lúc ${formatAutosaveTime(autosaveStatus.updatedAt)}`,
                              })}
                  </span>
                ) : null
              }
              registerSave={registerEditorSave}
              registerGetPayload={(fn) => {
                editorGetPayloadRef.current = fn;
              }}
              registerLoadDraft={registerEditorLoadDraft}
              onShowToast={onShowToast}
              manuscriptTitle={formatChapterOption(
                currentChapter.chapterNumber,
                currentChapter.title,
              )}
              selectedSceneId={selectedScene?.id}
              selectedSceneHeading={selectedScene?.heading}
              onCaretSceneChange={handleCaretSceneChange}
              onRunNextLine={canEditScript && !isChapterLocked ? handleRunNextLine : undefined}
              runningNextLineKind={runningNextLineKind}
              onOpenAiPromptModal={
                canEditScript && !isChapterLocked
                  ? () => setActiveRightDrawer('ai-draft')
                  : undefined
              }
              onOpenAiDraft={
                canEditScript && !isChapterLocked
                  ? () => setActiveRightDrawer('ai-draft')
                  : undefined
              }
              onOpenAiStoryboard={
                canEditScript && !isChapterLocked
                  ? () => setActiveRightDrawer('ai-storyboard')
                  : undefined
              }
              sceneCount={filteredScenes.length}
              onToggleSceneOutline={() => toggleLeftDrawer('scenes')}
              isSceneOutlineOpen={activeLeftDrawer === 'scenes'}
              activeRightDrawer={activeRightDrawer}
              onToggleRightDrawer={toggleRightDrawer}
              openFindingsCount={openConsistencyFindings.length}
              blockingFindingsCount={blockingFindingsCount}
              findings={consistencyFindings}
              highlightedFindingLineId={highlightedFindingLineId}
              findingJumpSeq={findingJumpSeq}
              onOpenConsistencyDrawer={() => toggleRightDrawer('consistency')}
            />
          )}
        </div>

        {/* Right Drawers: Series Bible, Góp ý, Version */}
        {activeRightDrawer === 'bible' && (
          <aside
            id='script-right-drawer'
            className='w-80 border-l border-studio-line-soft/80 flex flex-col shrink-0 h-full z-20'
          >
            <ScriptRightBiblePanel
              characters={characters}
              chapterCast={chapterCast}
              allBibleEntries={allBibleEntries}
              seriesId={seriesId || currentChapter?.seriesId}
              workspaceId={workspaceId}
              onClose={() => setActiveRightDrawer(null)}
              canEditCast={canEditCast}
              onChangeChapterRevision={handleChangeChapterRevision}
              onPreviewChapterRevision={handlePreviewChapterRevision}
              onOpenPanelStage={() => setIsPanelStageModalOpen(true)}
              onCreateChapterEra={handleCreateChapterEra}
              panelTargets={panelStageTargets}
              activePanel={cursorPanel}
              currentPanelStages={currentPanelStages}
              onChangePanelRevision={(panelKey, entryId, revId) =>
                handleApplyPanelStage([panelKey], entryId, revId)
              }
              onCreatePanelEra={async (panelKey, entryId, values) => {
                const revision = await handleCreatePanelEra(entryId, values);
                const entityName =
                  chapterCast?.entities?.find((e) => e.bibleEntryId === entryId)?.name ?? '';
                handleApplyPanelStage([panelKey], entryId, revision.id, {
                  bibleEntryId: entryId,
                  revisionId: revision.id,
                  entryName: entityName,
                  variantLabel: revision.stageName ?? values.stageName,
                  versionNumber: revision.versionNumber,
                  status: revision.reviewStatus ?? 'Draft',
                });
              }}
              hasUnsavedChanges={hasFlowDirty || Object.keys(panelStageOverrides).length > 0}
              onSaveChanges={triggerManualSave}
            />
          </aside>
        )}

        {canEditCast && (
          <PanelStageModal
            isOpen={isPanelStageModalOpen}
            onClose={() => setIsPanelStageModalOpen(false)}
            targets={panelStageTargets}
            entities={chapterCast?.entities?.filter((e) => !e.isCrowd) ?? []}
            currentStages={currentPanelStages}
            onApply={handleApplyPanelStage}
            onCreateEra={handleCreatePanelEra}
          />
        )}

        {activeRightDrawer === 'comments' && (
          <ScriptReviewSidePanel
            chapter={currentChapter}
            comments={scriptComments}
            pushedVersion={pushedVersion}
            activeLineId={activeCommentLineId}
            currentUserId={effectiveUserId || undefined}
            isWriter={isWriterRole}
            canResolve={isWriterRole}
            onResolveComment={handleResolveComment}
            onCloseComment={handleCloseComment}
            onWithdrawComment={handleWithdrawComment}
            onSelectComment={(c) => {
              if (c.scriptLineId) {
                setActiveCommentLineId(c.scriptLineId);
                handleScrollToLine(c.scriptLineId);
              }
            }}
            onClose={() => setActiveRightDrawer(null)}
          />
        )}

        {activeRightDrawer === 'changes' && currentChapter?.id && (
          <aside
            id='script-right-drawer'
            className='w-96 border-l border-studio-line-soft/80 bg-studio-raised flex flex-col shrink-0 h-full z-20 overflow-y-auto'
          >
            <div className='flex items-center justify-between px-4 py-3 border-b border-studio-line-soft shrink-0'>
              <span className='text-xs font-bold text-studio-ink'>
                {tReview('scriptReview.tabs.versions')}
              </span>
              <button
                type='button'
                onClick={() => setActiveRightDrawer(null)}
                aria-label={t('writer.scriptEditor.close')}
                className='p-1 rounded hover:bg-studio-hover text-studio-ink-subtle cursor-pointer'
              >
                <X className='w-4 h-4' />
              </button>
            </div>
            {pushedVersion ? (
              <>
                <p className='border-b border-studio-line-soft px-3 py-2 text-xs text-studio-ink-subtle'>
                  {currentChapter.previousSubmittedVersionId
                    ? tReview('scriptReview.pushed.sincePrevious')
                    : tReview('scriptReview.pushed.firstSubmitVsSaved')}
                </p>
                <ScriptVersionDiff
                  key={`${currentChapter.previousSubmittedVersionId ?? 'prev'}>${pushedVersion.version.id}`}
                  chapterId={currentChapter.id}
                  defaultFromId={currentChapter.previousSubmittedVersionId ?? null}
                  defaultToId={pushedVersion.version.id}
                />
              </>
            ) : (
              <p className='p-4 text-xs text-studio-ink-subtle'>
                {tReview('scriptReview.pushed.none')}
              </p>
            )}
          </aside>
        )}

        {activeRightDrawer === 'versions' && currentChapter?.id && (
          <ScriptVersionsDrawer
            chapterId={currentChapter.id}
            expectedRevisionId={expectedRevisionId}
            canRestore={canEditScript && !isChapterLocked}
            pushedVersionId={currentChapter.lastSubmittedVersionId}
            refreshKey={versionsTick + drawerRefreshTick}
            onRestored={handleScriptRestored}
            onConflict={async (msg) => {
              setConcurrencyError(msg);
              notify(msg, '');
              await reloadScriptWorkingCopy(currentChapter.id, {
                forceEditorSync: !flowDirtyRef.current,
                targetSceneId: selectedScene?.id,
              });
            }}
            onClose={() => setActiveRightDrawer(null)}
          />
        )}
      </div>

      {/* TASK-418: Drawer Nhất quán (dùng shared/ui/Drawer) — Writer chỉ xem & kiểm lại, không triage */}
      <Drawer
        isOpen={activeRightDrawer === 'consistency'}
        onClose={() => setActiveRightDrawer(null)}
        placement='right'
        size='md'
        closeLabel={t('scriptStudio.consistency.closeDrawer')}
        data-testid='script-consistency-drawer'
        title={
          <span className='inline-flex items-center gap-2'>
            <ShieldAlert
              className={`w-4 h-4 ${
                blockingFindingsCount > 0
                  ? 'text-rose-600'
                  : openConsistencyFindings.length > 0
                    ? 'text-amber-600'
                    : 'text-stone-600'
              }`}
              aria-hidden='true'
            />
            <span>{t('scriptStudio.consistency.drawerTitle')}</span>
            {openConsistencyFindings.length > 0 && (
              <CountChip className='font-mono'>{openConsistencyFindings.length}</CountChip>
            )}
          </span>
        }
      >
        <div className='p-4 space-y-4'>
          <div className='flex items-center justify-between gap-2 pb-3 border-b border-stone-200'>
            <p className='text-xs text-stone-600'>
              {openConsistencyFindings.length > 0
                ? t('scriptStudio.consistency.summaryOpen', {
                    open: openConsistencyFindings.length,
                    blocking: blockingFindingsCount,
                  })
                : t('scriptStudio.consistency.summaryClean')}
            </p>
            {!isArtistReference && currentChapter?.id && (
              <button
                type='button'
                data-testid='consistency-recheck-btn'
                disabled={runningConsistencyCheck || loadingFindings}
                onClick={() => void handleRunConsistencyCheck()}
                className='inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-50 cursor-pointer shrink-0'
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 ${runningConsistencyCheck ? 'animate-spin' : ''}`}
                  aria-hidden='true'
                />
                <span>
                  {runningConsistencyCheck
                    ? t('scriptStudio.consistency.rechecking')
                    : t('scriptStudio.consistency.recheckBtn')}
                </span>
              </button>
            )}
          </div>

          {consistencyError && (
            <div
              role='alert'
              data-testid='consistency-drawer-error'
              className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-start gap-2'
            >
              <AlertTriangle className='w-4 h-4 shrink-0 mt-0.5 text-rose-600' aria-hidden='true' />
              <span>{consistencyError}</span>
            </div>
          )}

          {openConsistencyFindings.length === 0 ? (
            <div className='rounded-xl border border-dashed border-studio-line-soft bg-studio-paper p-6 text-center text-xs text-studio-ink-muted'>
              {t('scriptStudio.consistency.emptyOpen')}
            </div>
          ) : (
            <ul className='space-y-2.5' data-testid='consistency-open-findings-list'>
              {openConsistencyFindings.map((f) => {
                const severity = String(f.severity);
                const isBlocking = severity === 'Blocking';
                const isWarning = severity === 'Warning';
                const hasLine = Boolean(f.scriptLineId);
                return (
                  <li
                    key={f.id}
                    data-testid={`consistency-finding-item-${f.id}`}
                    data-severity={severity}
                    className={`rounded-xl border border-l-4 bg-studio-paper-pure p-3 space-y-1.5 transition-colors ${
                      isBlocking
                        ? 'border-rose-200 border-l-rose-500 dark:border-rose-800/60'
                        : isWarning
                          ? 'border-amber-200 border-l-amber-500 dark:border-amber-800/60'
                          : 'border-studio-line-soft border-l-stone-400'
                    }`}
                  >
                    <div className='flex items-center justify-between gap-2'>
                      <span className='font-mono text-xs text-studio-ink-subtle'>{f.ruleCode}</span>
                      <Badge
                        size='sm'
                        tone={isBlocking ? 'danger' : isWarning ? 'warning' : 'neutral'}
                      >
                        {tReview(`scriptReview.severity.${severity}`, severity)}
                      </Badge>
                    </div>
                    <p className='text-xs font-medium leading-relaxed text-studio-ink'>
                      {f.message}
                    </p>
                    {f.evidence && (
                      <p className='border-l-2 border-studio-line-soft pl-2 text-xs italic text-studio-ink-muted'>
                        {f.evidence}
                      </p>
                    )}
                    {String(f.status) !== 'Open' && (
                      <p className='text-xs text-studio-ink-subtle'>
                        {tReview(
                          `scriptReview.findingStatus.${String(f.status)}`,
                          String(f.status),
                        )}
                        {f.triageNote ? ` · ${f.triageNote}` : ''}
                      </p>
                    )}
                    {hasLine ? (
                      <button
                        type='button'
                        data-testid={`consistency-finding-jump-${f.id}`}
                        onClick={() => handleJumpToFinding(f)}
                        className='inline-flex items-center gap-1 text-xs font-semibold text-studio-accent-text hover:underline cursor-pointer'
                      >
                        <span>{t('scriptStudio.consistency.jumpToLine')} →</span>
                      </button>
                    ) : (
                      <p className='text-xs text-studio-ink-subtle'>
                        {t('scriptStudio.consistency.noLineAttached')}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {mutedConsistencyFindings.length > 0 && (
            <div
              className='pt-3 border-t border-studio-line-soft space-y-2'
              data-testid='consistency-muted-findings-section'
            >
              <h3 className='text-xs font-semibold text-studio-ink-subtle'>
                {t('scriptStudio.consistency.mutedSectionTitle', {
                  count: mutedConsistencyFindings.length,
                })}
              </h3>
              <ul className='space-y-2'>
                {mutedConsistencyFindings.map((f) => {
                  const statusStr = String(f.status);
                  return (
                    <li
                      key={f.id}
                      data-testid={`consistency-muted-item-${f.id}`}
                      className='rounded-lg border border-studio-line-soft bg-studio-paper-warm p-2.5 opacity-60 space-y-1'
                    >
                      <div className='flex items-center justify-between gap-2'>
                        <span className='font-mono text-xs text-studio-ink-subtle'>
                          {f.ruleCode}
                        </span>
                        <Badge tone='neutral' size='sm'>
                          {statusStr === 'Stale'
                            ? t('scriptStudio.consistency.staleLabel')
                            : tReview(`scriptReview.findingStatus.${statusStr}`, statusStr)}
                        </Badge>
                      </div>
                      <p className='text-xs text-studio-ink-muted'>{f.message}</p>
                      {f.evidence && (
                        <p className='border-l-2 border-studio-line pl-2 text-xs italic text-studio-ink-subtle'>
                          {f.evidence}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </Drawer>

      {activeRightDrawer === 'ai-draft' &&
        (seriesId || currentChapter?.seriesId) &&
        currentChapter?.id &&
        selectedScene?.id && (
          <AiAssistPanel
            key={selectedScene.id}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            sceneId={selectedScene.id}
            workflowType='Script'
            suggestionKind='Script'
            title={t('writer.scriptEditor.aiDraftTitle')}
            briefLabel={t('writer.scriptEditor.aiDraftBriefLabel')}
            briefPlaceholder={t('writer.scriptEditor.aiDraftBriefPlaceholder')}
            runLabel={t('writer.scriptEditor.aiDraftRunLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            scriptContext={scriptAiContext}
            onClose={() => setActiveRightDrawer(null)}
            onReload={handleAiReload}
            onScriptPreview={setAiScriptPreview}
          />
        )}

      {activeRightDrawer === 'ai-storyboard' &&
        (seriesId || currentChapter?.seriesId) &&
        currentChapter?.id &&
        selectedScene?.id && (
          <AiAssistPanel
            key={`storyboard-${selectedScene.id}`}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            sceneId={selectedScene.id}
            workflowType='Storyboard'
            suggestionKind='Layout'
            title={t('writer.scriptEditor.aiStoryboardTitle')}
            briefLabel={t('writer.scriptEditor.aiStoryboardBriefLabel')}
            briefPlaceholder={t('writer.scriptEditor.aiStoryboardBriefPlaceholder')}
            runLabel={t('writer.scriptEditor.aiStoryboardRunLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            hasPanels={sceneHasPanels}
            onClose={() => setActiveRightDrawer(null)}
            onReload={handleAiReload}
          />
        )}

      {aiReviewOpen &&
        isReviewRole &&
        currentChapter?.id &&
        (seriesId || currentChapter?.seriesId) &&
        aiReviewSceneId && (
          <AiAssistPanel
            key={`editor-${aiReviewSceneId}`}
            seriesId={(seriesId || currentChapter.seriesId)!}
            chapterId={currentChapter.id}
            sceneId={aiReviewSceneId}
            workflowType='Editor'
            title={tFeatures('aiAgents.editorReview.title')}
            briefLabel={tFeatures('aiAgents.editorReview.briefLabel')}
            briefPlaceholder={tFeatures('aiAgents.editorReview.briefPlaceholder')}
            runLabel={tFeatures('aiAgents.editorReview.runLabel')}
            readingDirection={aiReadingDirection}
            chapterVersion={currentChapter.versionVector}
            nameById={aiNameById}
            onClose={() => setAiReviewOpen(false)}
            onReload={handleAiReload}
          />
        )}

      {/* MODAL: Tạo / Sửa Phân cảnh (Ghi chú phân đoạn từ panel đến panel) */}
      <Modal
        isOpen={sceneModalOpen}
        onClose={() => setSceneModalOpen(false)}
        size='sm'
        closeLabel={t('writer.scriptEditor.close')}
        title={
          isEditingScene
            ? t('writer.scriptEditor.editSceneModalTitle')
            : t('writer.scriptEditor.createSceneModalTitle')
        }
      >
        <form onSubmit={handleSubmitScene} className='space-y-4'>
          <div>
            <label className='block text-xs font-semibold text-studio-ink mb-1'>
              {t('writer.scriptEditor.sceneHeadingLabel')}
            </label>
            <input
              type='text'
              placeholder={t('writer.scriptEditor.sceneHeadingPlaceholder')}
              value={sceneHeadingInput}
              onChange={(e) => setSceneHeadingInput(e.target.value)}
              className='w-full px-3 py-2 text-xs border border-studio-line rounded-xl outline-none focus:border-studio-accent bg-studio-paper-card text-studio-ink'
              required
            />
          </div>

          {/* Phạm vi panel: Từ panel nào đến panel nào */}
          <div className='grid grid-cols-2 gap-3'>
            <div>
              <label className='block text-xs font-semibold text-studio-ink mb-1'>
                {t('writer.scriptEditor.fromPanelLabel')}
              </label>
              <input
                type='number'
                min={1}
                value={fromPanelInput}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10) || 1;
                  setFromPanelInput(val);
                  if (toPanelInput < val) {
                    setToPanelInput(val);
                  }
                }}
                className='w-full px-3 py-2 text-xs border border-studio-line rounded-xl outline-none focus:border-studio-accent bg-studio-paper-card text-studio-ink'
                required
              />
            </div>
            <div>
              <label className='block text-xs font-semibold text-studio-ink mb-1'>
                {t('writer.scriptEditor.toPanelLabel')}
              </label>
              <input
                type='number'
                min={fromPanelInput || 1}
                value={toPanelInput}
                onChange={(e) =>
                  setToPanelInput(parseInt(e.target.value, 10) || fromPanelInput || 1)
                }
                className='w-full px-3 py-2 text-xs border border-studio-line rounded-xl outline-none focus:border-studio-accent bg-studio-paper-card text-studio-ink'
                required
              />
            </div>
          </div>

          <div>
            <label className='block text-xs font-semibold text-studio-ink mb-1'>
              {t('writer.scriptEditor.sceneNoteLabel')}
            </label>
            <textarea
              rows={3}
              placeholder={t('writer.scriptEditor.sceneNotePlaceholder')}
              value={sceneSummaryInput}
              onChange={(e) => setSceneSummaryInput(e.target.value)}
              className='w-full px-3 py-2 text-xs border border-studio-line rounded-xl outline-none focus:border-studio-accent bg-studio-paper-card text-studio-ink resize-none'
            />
          </div>

          <div>
            <label className='block text-xs font-semibold text-studio-ink mb-1 flex items-center gap-1.5'>
              <Compass className='w-3.5 h-3.5 text-studio-accent-text' />
              <span>{t('writer.scriptEditor.defaultNarrationModeLabel')}</span>
            </label>
            <select
              data-testid='scene-default-narration-mode-select'
              value={sceneDefaultNarrationMode}
              onChange={(e) => setSceneDefaultNarrationMode(e.target.value as NarrationMode)}
              className='w-full px-3 py-2 text-xs border border-studio-line rounded-xl outline-none focus:border-studio-accent bg-studio-paper-card text-studio-ink cursor-pointer'
            >
              <option value='Present'>{t('writer.scriptEditor.narrationPresent')}</option>
              <option value='Flashback'>{t('writer.scriptEditor.narrationFlashback')}</option>
              <option value='Dream'>{t('writer.scriptEditor.narrationDream')}</option>
              <option value='Imagination'>{t('writer.scriptEditor.narrationImagination')}</option>
              <option value='Lie'>{t('writer.scriptEditor.narrationLie')}</option>
              <option value='Rumor'>{t('writer.scriptEditor.narrationRumor')}</option>
              <option value='UnreliableNarrator'>
                {t('writer.scriptEditor.narrationUnreliable')}
              </option>
            </select>
          </div>

          <div className='flex justify-end gap-2 pt-2 border-t border-studio-line'>
            <button
              type='button'
              onClick={() => setSceneModalOpen(false)}
              className='px-4 py-2 text-xs font-semibold text-studio-ink-muted hover:bg-studio-paper rounded-xl cursor-pointer'
            >
              {t('writer.scriptEditor.cancel')}
            </button>
            <button
              type='submit'
              disabled={submitting}
              className='px-4 py-2 text-xs font-semibold text-studio-accent-ink bg-studio-accent hover:bg-studio-accent-hover rounded-xl shadow-xs disabled:opacity-50 cursor-pointer'
            >
              {submitting
                ? t('writer.scriptEditor.saving')
                : isEditingScene
                  ? t('writer.scriptEditor.updateSceneBtn')
                  : t('writer.scriptEditor.createSceneBtn')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Concurrency Conflict Modal (BR-11 / NFR-09) */}
      <ElementConflictModal
        isOpen={conflictModalOpen}
        title={t('writer.scriptEditor.conflictModalTitle')}
        entityType={t('writer.scriptEditor.conflictEntityType')}
        elementId={conflictEntityId}
        errorMessage={conflictErrorMsg}
        onReload={async () => {
          if (currentChapter?.id) await refreshChapterDetail(currentChapter.id);
          if (selectedScene?.id) await loadSceneDetail(selectedScene.id);
          setConcurrencyError(null);
        }}
        onClose={() => setConflictModalOpen(false)}
      />

      {/* Lucian #269: Type-to-Confirm Modal Xoá Chương (Destructive Chapter Delete) */}
      {chapterToDelete && (
        <TypeToConfirmModal
          isOpen={Boolean(chapterToDelete)}
          targetName={t('writer.scriptEditor.deleteChapterTarget', {
            number: chapterToDelete.chapterNumber,
          })}
          title={t('writer.scriptEditor.deleteChapterTitle', {
            number: chapterToDelete.chapterNumber,
          })}
          description={t('writer.scriptEditor.deleteChapterDesc', {
            number: chapterToDelete.chapterNumber,
          })}
          confirmButtonText={
            isDeletingChapter
              ? t('writer.scriptEditor.deleting')
              : t('writer.scriptEditor.deleteChapterBtn')
          }
          cancelButtonText={t('writer.scriptEditor.cancel')}
          isDeleting={isDeletingChapter}
          onConfirm={handleConfirmDeleteChapter}
          onCancel={() => setChapterToDelete(null)}
        />
      )}

      {/* Modal Xoá Phân Cảnh (Note phân cảnh, không ảnh hưởng logic kịch bản) */}
      {sceneToDelete && (
        <Modal
          isOpen={Boolean(sceneToDelete)}
          onClose={() => setSceneToDelete(null)}
          title={t('writer.scriptEditor.deleteSceneTitle', { number: sceneToDelete.sceneNumber })}
          size='sm'
          closeLabel={t('writer.scriptEditor.close')}
        >
          <div className='space-y-3 text-xs text-studio-ink-muted'>
            <p>
              {t('writer.scriptEditor.deleteSceneConfirmPrefix')}{' '}
              <strong>
                {sceneToDelete.heading ||
                  t('scriptStudio.scenes.scene', { n: sceneToDelete.sceneNumber })}
              </strong>
              ?
            </p>
            <div className='flex justify-end gap-2 pt-2 border-t border-studio-line-soft'>
              <button
                type='button'
                onClick={() => setSceneToDelete(null)}
                className='px-3.5 py-2 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover rounded-xl cursor-pointer'
              >
                {t('writer.scriptEditor.cancel')}
              </button>
              <button
                type='button'
                data-testid='confirm-delete-scene-btn'
                disabled={isDeletingScene}
                onClick={handleConfirmDeleteScene}
                className='px-3.5 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-2xs disabled:opacity-50 cursor-pointer'
              >
                {isDeletingScene
                  ? t('writer.scriptEditor.deleting')
                  : t('writer.scriptEditor.deleteSceneBtn')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {provenanceOpen && currentChapter?.id && seriesId && (
        <ChapterProvenanceModal
          seriesId={seriesId}
          chapterId={currentChapter.id}
          chapterNumber={currentChapter.chapterNumber}
          chapterTitle={currentChapter.title}
          viewerRole='Writer'
          onClose={() => setProvenanceOpen(false)}
        />
      )}
    </div>
  );
};

export default ScriptEditorView;
