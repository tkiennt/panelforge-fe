// src/roles/writer/components/script/flow/ScreenplayFlowEditor.tsx
/**
 * Bàn viết kịch bản Graphic Novel kiểu WriterSolo.
 * Gõ liền mạch bằng bàn phím: Enter / Tab / Shift+Tab theo `grammar/scriptGrammar.ts`, Ctrl+1..8 đổi loại dòng,
 * Ctrl+S lưu. Kịch bản là chữ thuần, không liên kết Series Bible.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Extension, type JSONContent } from '@tiptap/core';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  AlertTriangle,
  ArrowRight,
  Clapperboard,
  FileDown,
  FileText,
  MessageSquare,
  Plus,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Spinner } from '@/shared/ui/Spinner';
import { Badge, CountChip, IconButton } from '@/shared/ui';
import type { ChapterScriptLineDto, NarrationMode } from '@/services/scriptLine.service';
import type { NextLineKind } from '@/services/aiAgents.service';
import { PageDto } from '@/services/page.service';
import { ConsistencyFindingDto, PanelDto } from '@/types/pipeline';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import { ScriptCommentDto } from '@/services/chapter.service';
import { MAX_CHAPTER_PAGES } from '@/shared/features/script-list/scriptListModel';
import { BibleCategory, BibleEntryDto } from '@/services/bible.service';
import { GN_ELEMENTS, GnElement, completeCharacterName } from './grammar/scriptGrammar';
import { ScriptFindBar } from './ScriptFindBar';
import { createScriptFindPlugin } from './scriptFind';
import { MAX_PANELS_PER_PAGE } from './scriptStats';
import { ScriptActionMenu } from './ScriptActionMenu';
import { readScriptOutline, type ScriptOutlinePage } from './scriptOutline';
import {
  BibleRefMark,
  BibleSpeakerRef,
  GN_LINE,
  GnLabels,
  ScriptDocument,
  ScriptLineBlockNode,
  ScriptTypingBehavior,
  activeElement,
  applyBibleRefToLine,
  activeNarrationMode,
  chooseElement,
  getElementMenu,
  setLineElement,
  setLineNarrationMode,
} from './nodes/ScriptLineBlockNode';
import {
  ScriptDocSnapshot,
  docToScript,
  scriptToDoc,
  scriptTreeToDoc,
  docToScriptTree,
  ChapterScriptBody,
  ScriptTreePage,
  panelCastUpdate,
  type PanelCastRevision,
} from './scriptFlowAdapter';
import { BibleRefFloatingMenu } from './BibleRefFloatingMenu';
import { mapCategoryToTab } from '@/shared/features/series-bible/bibleCategory';
import { ScriptImportModal } from './converter';
import { applyImportToDoc, type ScriptImportMode } from './converter/importIntoDoc';

export type LinkNewEntry = (
  scriptLineId: string,
  surfaceText: string,
  category: BibleCategory,
) => boolean;

interface ScreenplayFlowEditorProps {
  chapterId?: string;
  scriptLines: ChapterScriptLineDto[];
  pages: PageDto[];
  panels: PanelDto[];
  canEditScript: boolean;
  isChapterLocked: boolean;
  onSave: (snapshot: ScriptDocSnapshot) => Promise<boolean | void>;
  onShowToast?: (title: string, description?: string) => void;
  /** Tăng giá trị để buộc đồng bộ nội dung mới từ máy chủ (sau khôi phục / duyệt AI / tải lại thủ công). */
  syncRevision?: number;
  /** The last reload failed, so the script props are older than the text on screen: do not load them. */
  holdServerSync?: boolean;
  /** Báo trạng thái có thay đổi chưa lưu lên màn cha để giữ thay đổi khi xung đột 409. */
  onDirtyChange?: (dirty: boolean) => void;
  /** D9c: gọi mỗi khi nội dung người dùng chỉnh sửa (để cha đặt lịch tự lưu nháp debounce). */
  onContentChange?: () => void;
  /** D9c: trạng thái tự lưu nháp hiển thị cạnh huy hiệu 'Chưa lưu'. */
  autosaveStatusNode?: React.ReactNode;
  /** D9c: đưa hàm nạp cây bản nháp tự lưu vào editor mà không phát lại onContentChange. */
  registerLoadDraft?: (loadDraft: ((pages: ScriptTreePage[]) => void) | null) => void;
  /** Nút chuyển chế độ xem của màn cha, đặt ở đầu thanh công cụ. */
  dockLeading?: React.ReactNode;
  manuscriptTitle?: string;
  /**
   * Đưa hàm lưu lên màn cha (vd lưu trước khi gửi duyệt). Hàm trả true khi đã lưu xong hoặc không có gì để lưu,
   * false khi lưu thất bại. Gọi lại với null khi bàn viết unmount.
   */
  registerSave?: (save: (() => Promise<boolean>) | null) => void;
  registerGetPayload?: (getPayload: (() => ChapterScriptBody) | null) => void;
  /** MIG-11: chế độ Theo khung gắn mục Bible mới vào một dòng đã lưu qua chính bàn viết này (một trình soạn). */
  registerLinkNewEntry?: (link: LinkNewEntry | null) => void;
  /** Cây trang và khung đổi (kể cả chữ chưa lưu), để màn cha vẽ cột Cấu trúc trang. */
  onOutlineChange?: (pages: ScriptOutlinePage[]) => void;
  registerAddPage?: (addPage: (() => void) | null) => void;
  comments?: ScriptCommentDto[];
  canResolveComment?: boolean;
  onResolveComment?: (commentId: string) => Promise<void>;
  onToggleCommentsSidePanel?: () => void;
  isCommentsSidePanelOpen?: boolean;
  activeLineId?: string | null;
  activePanel?: { pageNumber?: number | null; panelNumber?: number | null } | null;
  allBibleEntries?: BibleEntryDto[];
  /** Đã tải xong Series Bible: khi chưa xong thì chưa biết tên nào là mới. */
  bibleLoaded?: boolean;
  onRewriteLineId?: (lineId: string) => void;
  rewritingLineId?: string | null;
  flowAiSlot?: React.ReactNode;
  /** Bản xem thay đổi của đề xuất AI; khi có thì thay trang viết và khoá sửa. */
  diffPreview?: React.ReactNode;
  activeRightDrawer?: string | null;
  onToggleRightDrawer?: (drawer: any) => void;
  openFindingsCount?: number;
  blockingFindingsCount?: number;
  findings?: ConsistencyFindingDto[];
  highlightedFindingLineId?: string | null;
  findingJumpSeq?: number;
  onOpenConsistencyDrawer?: () => void;
  onOpenAiDraft?: () => void;
  onOpenAiStoryboard?: () => void;
  onCursorPanelChange?: (panel: { pageNumber: number; panelNumber: number } | null) => void;
  onRunNextLine?: (params: { kind: NextLineKind; afterLineId: string | null }) => void;
  runningNextLineKind?: NextLineKind | null;
  registerSetPanelStage?: (
    fn:
      | ((
          pageNumber: number,
          panelNumber: number,
          castRevisions:
            | {
                bibleEntryId: string;
                revisionId: string;
                entryName?: string;
                variantLabel?: string;
                versionNumber?: number;
              }[]
            | null,
        ) => void)
      | null,
  ) => void;
}

function countPages(doc: {
  forEach: (fn: (node: { attrs: Record<string, unknown> }) => void) => void;
}) {
  let pages = 0;
  doc.forEach((node) => {
    if (node.attrs.el === 'page') pages += 1;
  });
  return pages;
}

const SHEET_CSS = `
.gn-sheet .ProseMirror { outline: none; font-family: var(--font-mono);
  font-size: 14px; line-height: 1.75rem; color: var(--studio-ink); caret-color: var(--studio-legacy-tangerine-hover); min-height: auto; }
.gn-sheet .gn-line { position: relative; clear: both; min-height: 1.75rem; white-space: pre-wrap; word-break: break-word; }
.gn-sheet .gn-comment-highlight { background-color: var(--studio-status-warning-line); border-radius: 2px; padding: 1px 2px; color: var(--studio-legacy-ink); }
.gn-sheet .gn-finding-line-active { background-color: var(--studio-status-warning-soft); border-radius: 4px; box-shadow: 0 0 0 2px var(--studio-legacy-status-amber); }
.gn-sheet .gn-finding-line-active[data-finding-severity='Blocking'] { background-color: var(--studio-status-danger-soft); box-shadow: 0 0 0 2px var(--studio-status-danger); }
.gn-sheet .gn-finding-gutter { position: absolute; left: -1.55rem; top: 0.25rem; width: 1.15rem; height: 1.15rem; border-radius: 9999px; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; line-height: 1; cursor: pointer; user-select: none; font-family: ui-sans-serif, system-ui, sans-serif; }
.gn-sheet .gn-finding-gutter-blocking { background: var(--studio-status-danger-soft); color: var(--studio-status-danger); border: 1px solid var(--studio-status-danger-line); }
.gn-sheet .gn-finding-gutter-warning { background: var(--studio-status-warning-soft); color: var(--studio-status-warning); border: 1px solid var(--studio-status-warning-line); }
.gn-sheet .gn-finding-gutter-info { background: var(--studio-paper); color: var(--studio-legacy-landing-ink-muted); border: 1px solid var(--studio-legacy-hairline-strong); }
.gn-sheet .gn-page { margin-top: 3.5rem; padding-top: 1rem; border-top: 2px solid var(--studio-line-strong);
  font-weight: 800; font-size: 16px; letter-spacing: .05em; color: var(--studio-ink); }
.gn-sheet .gn-page:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.gn-sheet .gn-page::before { content: attr(data-label); font-weight: 800; color: var(--studio-ink); }
.gn-sheet .gn-panel { margin-top: 1.5rem; padding-top: 1rem; border-top: 1px dashed var(--studio-legacy-hairline);
  font-weight: 800; font-size: 14px; letter-spacing: .03em; color: var(--studio-ink); text-transform: uppercase; }
.gn-sheet .gn-panel:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.gn-sheet .gn-panel::before { content: attr(data-label) "\\00a0\\00a0"; font-weight: 800; color: var(--studio-ink); }
.gn-sheet .gn-action { margin-top: .5rem; color: var(--studio-ink); }
.gn-sheet .gn-action.is-empty::before { content: attr(data-placeholder); color: var(--studio-legacy-muted-soft); pointer-events: none; font-style: italic; float: left; height: 0; }
.gn-sheet .gn-character { float: left; clear: both; width: 10rem; margin-top: .5rem; text-transform: uppercase; font-weight: 700; color: var(--studio-ink); }
.gn-sheet .gn-char-era { font-weight: 500; font-size: 0.78em; text-transform: none; color: var(--studio-status-warning); letter-spacing: 0; user-select: none; }
.gn-sheet .gn-character.gn-char-tone-approved_artwork { color: var(--studio-status-success) !important; }
.gn-sheet .gn-character.gn-char-tone-defined_no_artwork { color: var(--studio-status-warning) !important; }
.gn-sheet .gn-character.gn-char-tone-undefined_no_artwork { color: var(--studio-legacy-tangerine-burnt) !important; }
.gn-sheet .gn-character.gn-char-tone-crowd { color: var(--studio-ink-subtle) !important; }
.gn-sheet .gn-dialogue { clear: none; margin-left: 11rem; color: var(--studio-ink); }
.gn-sheet .gn-parens { clear: none; margin-left: 14rem; font-style: italic; color: var(--studio-legacy-landing-ink-muted); }
.gn-sheet .gn-parens::before { content: '('; }
.gn-sheet .gn-parens::after { content: ')'; }
.gn-sheet .gn-character + .gn-dialogue, .gn-sheet .gn-character + .gn-parens { margin-top: .5rem; }
.gn-sheet .gn-caption, .gn-sheet .gn-sfx { display: grid; grid-template-columns: 11rem 1fr; margin-top: .5rem; }
.gn-sheet .gn-caption::before, .gn-sheet .gn-sfx::before { content: attr(data-label); grid-column: 1; }
.gn-sheet .gn-sfx { font-weight: 700; color: var(--studio-accent-text); }
.gn-sheet .gn-sfx::before { color: var(--studio-legacy-tangerine-hover); font-weight: 800; }
.gn-sheet .gn-diff .ProseMirror { min-height: 0; }
.gn-sheet .gn-diff .gn-character { float: none; width: auto; }
.gn-sheet .gn-diff .gn-dialogue { margin-left: 4rem; }
.gn-sheet .gn-diff .gn-parens { margin-left: 2rem; }
.gn-sheet .gn-diff [data-diff='added'] { background: var(--studio-status-success-soft); box-shadow: inset 3px 0 var(--studio-status-success); }
.gn-sheet .gn-diff [data-diff='removed'] { background: var(--studio-status-danger-soft); box-shadow: inset 3px 0 var(--studio-status-danger); text-decoration: line-through; color: var(--studio-status-danger); }
[data-kit='v3'] .gn-sheet .ProseMirror { font-family: var(--font-sans); font-size: 15px; color: var(--studio-ink); }
[data-kit='v3'] .gn-sheet :is(.gn-character, .gn-dialogue) { color: var(--studio-ink); }
[data-kit='v3'] .gn-sheet .gn-page { margin-top: 2.5rem; padding-top: 1.5rem; border-top: 1px solid var(--studio-line); font-size: 13px; }
[data-kit='v3'] .gn-sheet .gn-page:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
[data-kit='v3'] .gn-sheet .gn-page::before { color: var(--studio-ink-muted); font-weight: 700; }
[data-kit='v3'] .gn-sheet .gn-panel { margin-top: 1rem; padding-top: 1rem; border-top: 0; font-size: 13px; }
[data-kit='v3'] .gn-sheet .gn-panel, [data-kit='v3'] .gn-sheet .gn-panel::before { color: var(--studio-ink); }
[data-kit='v3'] .gn-sheet .gn-action { font-style: italic; color: var(--studio-ink-muted); }
[data-kit='v3'] .gn-sheet .gn-character.gn-char-tone-approved_artwork { color: var(--studio-ink) !important; }
[data-kit='v3'] .gn-sheet .gn-character.gn-char-tone-defined_no_artwork { color: var(--studio-status-warning) !important; }
[data-kit='v3'] .gn-sheet .gn-character.gn-char-tone-undefined_no_artwork { color: var(--studio-accent-text) !important; }
[data-kit='v3'] .gn-sheet .gn-character { width: auto; margin-right: .4rem; }
[data-kit='v3'] .gn-sheet :is(.gn-dialogue, .gn-parens) { margin-left: 0; }
[data-kit='v3'] .gn-sheet :is(.gn-caption, .gn-sfx) { grid-template-columns: 7rem 1fr; }
.gn-sheet .gn-filtered { display: none; }
.gn-sheet .gn-find { background: var(--studio-status-warning-line); border-radius: 2px; }
.gn-sheet .gn-find-current { background: var(--studio-accent-soft); outline: 2px solid var(--studio-accent); }
.gn-sheet .gn-page[data-too-many-panels]::before { color: var(--studio-status-warning) !important; }
.gn-sheet .gn-new-draft { margin-left: .5rem; padding: 0 .45rem; border-radius: 9999px; background: var(--studio-status-warning-soft); color: var(--studio-status-warning); font-family: var(--font-sans); font-size: 12px; font-weight: 600; text-transform: none; white-space: nowrap; user-select: none; }
.gn-sheet .gn-ghost { color: var(--studio-legacy-muted-soft); pointer-events: none; user-select: none; }
.gn-sheet .gn-line[data-narration-mode] { background-color: var(--studio-status-info-soft); border-radius: 4px; box-shadow: inset 3px 0 var(--studio-status-info); padding-left: 0.4rem; }
.gn-sheet .gn-narration-badge { display: inline-flex; align-items: center; margin-left: 0.5rem; padding: 0 0.45rem; border-radius: 9999px; background: var(--studio-status-info-soft); color: var(--studio-status-info); border: 1px solid var(--studio-status-info-line); font-family: ui-sans-serif, system-ui, sans-serif; font-size: 12px; font-weight: 600; line-height: 1.4; vertical-align: middle; user-select: none; }
`;

/** Cùng luật khớp tên với ChapterCastService của BE: chỉ so tên nhân vật, không so bí danh. */
const normalizeSpeaker = (name: string) =>
  name.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase();

/** Khớp SpeakerResolver.NonCharacterSpeakers: các nhãn này không tạo nhân vật. */
const NON_CHARACTER_SPEAKERS = new Set([
  'narration',
  'narrator',
  'caption',
  'sfx',
  'n/a',
  'lời dẫn',
  'dẫn truyện',
  'dẫn chuyện',
  'người dẫn truyện',
  'người dẫn chuyện',
  'thuyết minh',
  'chú thích',
]);

const NARRATION_MODE_OPTIONS: ReadonlyArray<{ value: NarrationMode; labelKey: string }> = [
  { value: 'Present', labelKey: 'writer.scriptEditor.lineNarrationPresent' },
  { value: 'Flashback', labelKey: 'writer.scriptEditor.lineNarrationFlashback' },
  { value: 'Dream', labelKey: 'writer.scriptEditor.lineNarrationDream' },
  { value: 'Imagination', labelKey: 'writer.scriptEditor.lineNarrationImagination' },
  { value: 'Lie', labelKey: 'writer.scriptEditor.lineNarrationLie' },
  { value: 'Rumor', labelKey: 'writer.scriptEditor.lineNarrationRumor' },
  { value: 'UnreliableNarrator', labelKey: 'writer.scriptEditor.lineNarrationUnreliable' },
];

export const ScreenplayFlowEditor: React.FC<ScreenplayFlowEditorProps> = ({
  chapterId,
  scriptLines,
  pages,
  panels,
  canEditScript,
  isChapterLocked,
  onSave,
  onShowToast,
  syncRevision,
  holdServerSync = false,
  onDirtyChange,
  onContentChange,
  autosaveStatusNode,
  registerLoadDraft,
  dockLeading,
  manuscriptTitle,
  registerSave,
  registerGetPayload,
  registerLinkNewEntry,
  onOutlineChange,
  registerAddPage,
  comments,
  canResolveComment,
  onResolveComment,
  onToggleCommentsSidePanel,
  isCommentsSidePanelOpen,
  activeLineId,
  activePanel,
  allBibleEntries,
  bibleLoaded = false,
  onRewriteLineId,
  rewritingLineId,
  flowAiSlot,
  diffPreview,
  activeRightDrawer,
  onToggleRightDrawer,
  openFindingsCount,
  blockingFindingsCount = 0,
  findings,
  highlightedFindingLineId,
  findingJumpSeq = 0,
  onOpenConsistencyDrawer,
  onOpenAiDraft,
  onOpenAiStoryboard,
  onCursorPanelChange,
  onRunNextLine,
  runningNextLineKind,
  registerSetPanelStage,
}) => {
  const { t } = useTranslation('production');
  const isReadOnly = !canEditScript || isChapterLocked || Boolean(diffPreview);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [active, setActive] = useState<GnElement | null>(null);
  const [narrationState, setNarrationState] = useState<{
    mode: NarrationMode;
    canEdit: boolean;
  }>({ mode: 'Present', canEdit: false });
  const [showAiPopover, setShowAiPopover] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showFind, setShowFind] = useState(false);
  /** Menu chọn loại dòng (Enter trên dòng trống): vị trí neo theo con trỏ + mục đang chọn. */
  const [menu, setMenu] = useState<{ index: number; top: number; left: number } | null>(null);
  const [cursorAnchor, setCursorAnchor] = useState<{
    afterLineId: string | null;
    rewriteLineId: string | null;
  }>({ afterLineId: null, rewriteLineId: null });
  const dirtyRef = useRef(false);
  const loadingRef = useRef(false);
  const savingRef = useRef(false);
  const editSeqRef = useRef(0);
  const resaveAfterSaveRef = useRef(false);
  const handleSaveRef = useRef<((force?: boolean) => Promise<boolean>) | null>(null);
  const onCursorPanelChangeRef = useRef(onCursorPanelChange);
  onCursorPanelChangeRef.current = onCursorPanelChange;
  const lastCursorPanelKeyRef = useRef<string | null>(null);
  const onOutlineChangeRef = useRef(onOutlineChange);
  onOutlineChangeRef.current = onOutlineChange;
  const lastOutlineRef = useRef<string | null>(null);
  const reportOutline = (doc: Parameters<typeof readScriptOutline>[0]) => {
    if (!onOutlineChangeRef.current) return;
    const outline = readScriptOutline(doc);
    const key = JSON.stringify(outline);
    if (key === lastOutlineRef.current) return;
    lastOutlineRef.current = key;
    onOutlineChangeRef.current(outline);
  };

  const savedLineIds = useMemo(
    () =>
      new Set(
        [...scriptLines]
          .sort((a, b) => a.lineOrder - b.lineOrder)
          .map((l) => l.id)
          .filter((id) => id && !id.startsWith('wc-')),
      ),
    [scriptLines],
  );

  const savedLineIdsRef = useRef(savedLineIds);
  savedLineIdsRef.current = savedLineIds;
  const onContentChangeRef = useRef(onContentChange);
  onContentChangeRef.current = onContentChange;
  const [pageCount, setPageCount] = useState(0);
  const atPageLimit = pageCount >= MAX_CHAPTER_PAGES;
  const notifyPageLimitRef = useRef<() => void>(() => {});
  notifyPageLimitRef.current = () =>
    onShowToast?.(t('scriptStudio.gn.pageLimitTitle'), t('scriptStudio.gn.pageLimitReached'));

  const firstSavedLineId = useMemo(() => {
    const first = savedLineIds.values().next();
    return first.done ? null : first.value;
  }, [savedLineIds]);

  const bibleSpeakers = useMemo<BibleSpeakerRef[]>(() => {
    return (allBibleEntries || [])
      .filter((entry) => mapCategoryToTab(entry.category) === 'characters')
      .map((e) => ({ name: e.name }));
  }, [allBibleEntries]);

  const knownSpeakers = useMemo(
    () => new Set(bibleSpeakers.map((s) => normalizeSpeaker(s.name))),
    [bibleSpeakers],
  );

  const commentsRef = useRef<ScriptCommentDto[]>([]);
  commentsRef.current = comments || [];

  const findingsRef = useRef<ConsistencyFindingDto[]>([]);
  findingsRef.current = findings || [];
  const highlightedFindingLineIdRef = useRef<string | null>(null);
  highlightedFindingLineIdRef.current = highlightedFindingLineId ?? null;
  const openConsistencyRef = useRef<(() => void) | undefined>(undefined);
  openConsistencyRef.current =
    onOpenConsistencyDrawer ??
    (onToggleRightDrawer ? () => onToggleRightDrawer('consistency') : undefined);

  const findingsPlugin = useMemo(() => {
    const openStatuses = new Set(OPEN_FINDING_STATUSES);
    const severityRank = (s: string) => (s === 'Blocking' ? 3 : s === 'Warning' ? 2 : 1);
    return new Plugin({
      key: new PluginKey('consistencyFindingIndicators'),
      props: {
        decorations(state) {
          const list = findingsRef.current;
          const highlightedId = highlightedFindingLineIdRef.current;
          const openWithLine = list.filter(
            (f) => f.scriptLineId && openStatuses.has(String(f.status)),
          );
          if (openWithLine.length === 0 && !highlightedId) return null;

          const byLine = new Map<string, ConsistencyFindingDto[]>();
          for (const f of openWithLine) {
            if (!f.scriptLineId) continue;
            const arr = byLine.get(f.scriptLineId) ?? [];
            arr.push(f);
            byLine.set(f.scriptLineId, arr);
          }

          const decos: Decoration[] = [];
          state.doc.forEach((node, offset) => {
            const refId = node.attrs.refId as string | null;
            if (!refId) return;
            const matches = byLine.get(refId) ?? [];
            const isHighlighted = highlightedId === refId;
            if (matches.length === 0 && !isHighlighted) return;

            const sorted = [...matches].sort(
              (a, b) => severityRank(String(b.severity)) - severityRank(String(a.severity)),
            );
            const topSeverity = sorted[0] ? String(sorted[0].severity) : 'Warning';

            const nodeAttrs: Record<string, string> = {
              'data-finding-line-id': refId,
              'data-finding-severity': topSeverity,
            };
            if (isHighlighted) {
              nodeAttrs.class = 'gn-finding-line-active';
              nodeAttrs['data-finding-active'] = 'true';
            }
            decos.push(Decoration.node(offset, offset + node.nodeSize, nodeAttrs));

            if (matches.length > 0) {
              const severityTone =
                topSeverity === 'Blocking'
                  ? 'blocking'
                  : topSeverity === 'Warning'
                    ? 'warning'
                    : 'info';
              const summaryText = sorted.map((m) => m.message).join(' · ');
              decos.push(
                Decoration.widget(
                  offset + 1,
                  () => {
                    const badge = document.createElement('span');
                    badge.className = `gn-finding-gutter gn-finding-gutter-${severityTone}`;
                    badge.setAttribute('data-testid', `line-finding-gutter-${refId}`);
                    badge.setAttribute('data-finding-severity', topSeverity);
                    badge.setAttribute('role', 'button');
                    badge.setAttribute('tabindex', '0');
                    badge.setAttribute('contenteditable', 'false');
                    badge.setAttribute('title', summaryText);
                    badge.setAttribute('aria-label', summaryText);
                    badge.textContent = topSeverity === 'Blocking' ? '!' : '▲';
                    badge.addEventListener('mousedown', (ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      openConsistencyRef.current?.();
                    });
                    return badge;
                  },
                  {
                    side: -1,
                    key: `finding-gutter-${refId}-${topSeverity}-${matches.length}`,
                  },
                ),
              );
            }
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    });
  }, []);

  const commentsPlugin = useMemo(() => {
    return new Plugin({
      key: new PluginKey('commentHighlights'),
      props: {
        decorations(state) {
          const currentList = commentsRef.current;
          if (!currentList || currentList.length === 0) return null;
          const open = currentList.filter((c) => !c.resolvedAt && c.scriptLineId);
          if (open.length === 0) return null;

          const byLine = new Map<string, ScriptCommentDto[]>();
          for (const c of open) {
            if (!c.scriptLineId) continue;
            const arr = byLine.get(c.scriptLineId) ?? [];
            arr.push(c);
            byLine.set(c.scriptLineId, arr);
          }

          const decos: Decoration[] = [];
          state.doc.forEach((node, offset) => {
            const refId = node.attrs.refId as string | null;
            if (!refId) return;
            const matches = byLine.get(refId);
            if (!matches || matches.length === 0) return;

            const text = node.textContent;
            for (const c of matches) {
              const quote = c.quotedText?.trim();
              if (quote && text.includes(quote)) {
                const startIdx = text.indexOf(quote);
                const from = offset + 1 + startIdx;
                const to = from + quote.length;
                decos.push(Decoration.inline(from, to, { class: 'gn-comment-highlight' }));
              } else if (node.content.size > 0) {
                decos.push(
                  Decoration.inline(offset + 1, offset + 1 + node.content.size, {
                    class: 'gn-comment-highlight',
                  }),
                );
              }
            }
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    });
  }, []);

  // Một object cố định đưa vào extension; nội dung cập nhật theo ngôn ngữ hiện tại ở mỗi lần render,
  // nên nhãn PAGE/PANEL đổi theo ngôn ngữ mà không phải tạo lại editor.
  const labelsRef = useRef<GnLabels>({
    page: () => '',
    panel: () => '',
    caption: '',
    sfx: '',
    acceptHint: '',
  });
  Object.assign(labelsRef.current, {
    page: (n: number, k: number, words: number) =>
      [
        t('scriptStudio.gn.page', { n, k }),
        t('scriptStudio.gn.dialogueWords', { count: words }),
        k > MAX_PANELS_PER_PAGE && t('scriptStudio.gn.tooManyPanels', { max: MAX_PANELS_PER_PAGE }),
      ]
        .filter(Boolean)
        .join(' · '),
    panel: (n: number) => t('scriptStudio.gn.panel', { n }),
    caption: t('scriptStudio.gn.caption'),
    sfx: t('scriptStudio.gn.sfx'),
    acceptHint: t('scriptStudio.gn.accept'),
    newDraft: (name: string, isTyping: boolean) => {
      const key = normalizeSpeaker(name);
      if (isReadOnly || !bibleLoaded || knownSpeakers.has(key) || NON_CHARACTER_SPEAKERS.has(key))
        return null;
      // Đang gõ dở một tên có sẵn thì đã có gợi ý tên, chưa phải tên mới.
      if (
        isTyping &&
        completeCharacterName(
          name,
          bibleSpeakers.map((s) => s.name),
        )
      )
        return null;
      return {
        label: t('scriptStudio.gn.newDraft'),
        hint: t('scriptStudio.gn.newDraftHint'),
      };
    },
  });
  const labels = labelsRef.current;

  // Stable across renders: the parent passes onDirtyChange inline, and markDirty is a dep of the server-sync effect.
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  const markDirty = useCallback((value: boolean) => {
    if (value) editSeqRef.current += 1;
    dirtyRef.current = value;
    setIsDirty(value);
    onDirtyChangeRef.current?.(value);
  }, []);

  const editor = useEditor(
    {
      editable: !isReadOnly,
      extensions: [
        StarterKit.configure({
          document: false,
          paragraph: false,
          heading: false,
          blockquote: false,
          bulletList: false,
          orderedList: false,
          listItem: false,
          listKeymap: false,
          codeBlock: false,
          horizontalRule: false,
          hardBreak: false,
          bold: false,
          italic: false,
          strike: false,
          underline: false,
          code: false,
          link: false,
          dropcursor: false,
          trailingNode: false,
        }),
        ScriptDocument,
        BibleRefMark,
        ScriptLineBlockNode,
        ScriptTypingBehavior.configure({ labels, bibleSpeakers, bibleEntries: allBibleEntries }),
        Extension.create({
          name: 'chapterPageLimit',
          addProseMirrorPlugins() {
            // PG-2: chặn mọi đường thêm trang (Enter, thanh công cụ, nhập kịch bản) khi vượt 100 trang
            return [
              new Plugin({
                key: new PluginKey('chapterPageLimit'),
                filterTransaction(tr, state) {
                  if (!tr.docChanged) return true;
                  const next = countPages(tr.doc);
                  if (next <= MAX_CHAPTER_PAGES || next <= countPages(state.doc)) return true;
                  notifyPageLimitRef.current();
                  return false;
                },
              }),
            ];
          },
        }),
        Extension.create({
          name: 'scriptCommentHighlights',
          addProseMirrorPlugins() {
            return [commentsPlugin, findingsPlugin, createScriptFindPlugin()];
          },
        }),
      ],
      content: scriptToDoc(scriptLines, pages, panels),
      editorProps: {
        attributes: {
          'aria-label': t('scriptStudio.gn.sheet'),
          spellcheck: 'false',
        },
      },
      onCreate: ({ editor: ed }) => {
        setActive(activeElement(ed));
        setPageCount(countPages(ed.state.doc));
        setNarrationState(activeNarrationMode(ed));
        reportOutline(ed.state.doc);
      },
      onUpdate: ({ transaction }) => {
        if (transaction.docChanged && !loadingRef.current) {
          markDirty(true);
          onContentChangeRef.current?.();
        }
      },
      onSelectionUpdate: ({ editor: ed }) => {
        setActive(activeElement(ed));
        const nextNarration = activeNarrationMode(ed);
        setNarrationState((prev) =>
          prev.mode === nextNarration.mode && prev.canEdit === nextNarration.canEdit
            ? prev
            : nextNarration,
        );
      },
      onTransaction: ({ editor: ed, transaction }) => {
        setActive(activeElement(ed));
        setPageCount(countPages(ed.state.doc));
        const nextNarration = activeNarrationMode(ed);
        setNarrationState((prev) =>
          prev.mode === nextNarration.mode && prev.canEdit === nextNarration.canEdit
            ? prev
            : nextNarration,
        );
        if (transaction.docChanged) reportOutline(ed.state.doc);
        const map = savedLineIdsRef.current;
        const doc = ed.state.doc;
        if (doc.childCount > 0) {
          const curIdx = Math.min(ed.state.selection.$from.index(0), doc.childCount - 1);
          let curPageNo = 0;
          let curPanelNo = 0;
          for (let j = 0; j <= curIdx; j += 1) {
            const elType = doc.child(j).attrs.el;
            if (elType === 'page') {
              curPageNo += 1;
              curPanelNo = 0;
            } else if (elType === 'panel') {
              curPanelNo += 1;
            }
          }
          const nextCursorKey =
            curPageNo > 0 && curPanelNo > 0 ? `${curPageNo}.${curPanelNo}` : null;
          if (nextCursorKey !== lastCursorPanelKeyRef.current) {
            lastCursorPanelKeyRef.current = nextCursorKey;
            onCursorPanelChangeRef.current?.(
              curPageNo > 0 && curPanelNo > 0
                ? { pageNumber: curPageNo, panelNumber: curPanelNo }
                : null,
            );
          }
          const cur = doc.child(curIdx);
          let rewriteLineId: string | null = null;
          const curRef = cur.attrs.refId as string | null;
          if (curRef && map.has(curRef)) {
            rewriteLineId = curRef;
          } else if (cur.attrs.el === 'character' || cur.attrs.el === 'parens') {
            for (let j = curIdx + 1; j < doc.childCount; j += 1) {
              const next = doc.child(j);
              if (next.attrs.el === 'parens') continue;
              if (next.attrs.el === 'dialogue' && next.attrs.refId && map.has(next.attrs.refId)) {
                rewriteLineId = next.attrs.refId as string;
              }
              break;
            }
          }

          let afterLineId: string | null = rewriteLineId;
          if (!afterLineId) {
            for (let j = curIdx; j >= 0; j -= 1) {
              const r = doc.child(j).attrs.refId as string | null;
              if (r && map.has(r)) {
                afterLineId = r;
                break;
              }
            }
          }
          setCursorAnchor((prev) =>
            prev.afterLineId === afterLineId && prev.rewriteLineId === rewriteLineId
              ? prev
              : { afterLineId, rewriteLineId },
          );
        }

        const m = getElementMenu(ed.state);
        if (!m.open) {
          setMenu(null);
          return;
        }
        const c = ed.view.coordsAtPos(ed.state.selection.from);
        setMenu({ index: m.index, top: c.bottom + 4, left: c.left });
      },
    },
    [chapterId],
  );

  useEffect(() => {
    editor?.setEditable(!isReadOnly);
  }, [editor, isReadOnly]);

  // Đổi ngôn ngữ, tải xong Bible: vẽ lại nhãn (decoration tính lại ở mỗi transaction).
  useEffect(() => {
    if (editor && !editor.isDestroyed)
      editor.view.dispatch(editor.state.tr.setMeta('labels', true));
  }, [editor, t, knownSpeakers, bibleLoaded, isReadOnly]);

  // Cập nhật highlights khi danh sách comments thay đổi
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.view.dispatch(editor.state.tr.setMeta('commentsUpdated', true));
    }
  }, [editor, comments]);

  // Cập nhật gutter icon & highlight khi danh sách lỗi nhất quán thay đổi
  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.view.dispatch(editor.state.tr.setMeta('findingsUpdated', true));
    }
  }, [editor, findings, highlightedFindingLineId]);

  const scrollToLine = useCallback(
    (scriptLineId?: string | null) => {
      if (!editor || !scriptLineId) return;
      let targetPos: number | null = null;
      editor.state.doc.forEach((node, pos) => {
        if (node.attrs.refId === scriptLineId) {
          targetPos = pos;
        }
      });
      if (targetPos !== null) {
        try {
          editor.commands.setTextSelection(targetPos + 1);
          const dom = editor.view.nodeDOM(targetPos);
          if (dom instanceof HTMLElement) {
            dom.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        } catch {
          // fallback
        }
      }
    },
    [editor],
  );

  useEffect(() => {
    if (activeLineId) {
      scrollToLine(activeLineId);
    }
  }, [activeLineId, scrollToLine]);

  useEffect(() => {
    if (highlightedFindingLineId) {
      scrollToLine(highlightedFindingLineId);
    }
  }, [highlightedFindingLineId, findingJumpSeq, scrollToLine]);

  useEffect(() => {
    if (activePanel?.pageNumber && editor) {
      let targetPos: number | null = null;
      let curPage = 0;
      let curPanel = 0;
      editor.state.doc.forEach((node, pos) => {
        if (node.attrs.el === 'page') {
          curPage += 1;
          curPanel = 0;
          if (curPage === activePanel.pageNumber && !activePanel.panelNumber) targetPos = pos;
        } else if (node.attrs.el === 'panel') {
          curPanel += 1;
          if (curPage === activePanel.pageNumber && curPanel === activePanel.panelNumber) {
            targetPos = pos;
          }
        }
      });
      if (targetPos !== null) {
        try {
          editor.commands.setTextSelection(targetPos + 1);
          const dom = editor.view.nodeDOM(targetPos);
          if (dom instanceof HTMLElement) {
            dom.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        } catch {
          // ignore
        }
      }
    }
  }, [activePanel, editor]);

  useEffect(() => {
    if (!registerSetPanelStage) return;
    const fn = (
      pageNumber: number,
      panelNumber: number,
      castRevisions: PanelCastRevision[] | null,
    ) => {
      if (!editor) return;
      const update = panelCastUpdate(editor.state.doc, pageNumber, panelNumber, castRevisions);
      if (!update) return;
      editor.view.dispatch(editor.state.tr.setNodeMarkup(update.pos, undefined, update.attrs));
      markDirty(true);
      onContentChangeRef.current?.();
    };
    registerSetPanelStage(fn);
    return () => registerSetPanelStage(null);
  }, [editor, registerSetPanelStage, markDirty]);

  // Màn cha có thể truyền mảng mới mỗi lần render: chỉ nạp lại khi nội dung máy chủ thực sự đổi.
  const serverDocJson = useMemo(
    () => JSON.stringify(scriptToDoc(scriptLines, pages, panels)),
    [scriptLines, pages, panels],
  );

  const lastSyncRevisionRef = useRef(syncRevision);

  // Nạp lại từ máy chủ khi dữ liệu đổi (sau khi lưu, đổi chương, khôi phục hoặc duyệt AI) — giữ nguyên khi còn chữ chưa lưu trừ lúc buộc đồng bộ.
  useEffect(() => {
    if (!editor || holdServerSync) return;
    const forced = syncRevision !== undefined && syncRevision !== lastSyncRevisionRef.current;
    if (forced) {
      lastSyncRevisionRef.current = syncRevision;
      markDirty(false);
    }
    if (dirtyRef.current) return;
    // Compare nodes, not JSON: getJSON() also writes default attrs (null), so the strings never match.
    if (editor.state.doc.eq(editor.schema.nodeFromJSON(JSON.parse(serverDocJson)))) return;
    const keepPos = editor.state.selection.from;
    // Cờ nạp bật suốt lúc thay nội dung và khôi phục con trỏ: các transaction này không phải Writer gõ hay di chuyển
    loadingRef.current = true;
    try {
      editor.commands.setContent(JSON.parse(serverDocJson), { emitUpdate: false });
      const max = editor.state.doc.content.size;
      try {
        editor.view.dispatch(
          editor.state.tr.setSelection(
            TextSelection.near(editor.state.doc.resolve(Math.min(keepPos, max))),
          ),
        );
      } catch {
        // Tài liệu mới ngắn hơn: giữ vị trí mặc định
      }
    } finally {
      loadingRef.current = false;
    }
    // isDirty: server data that arrived during a save is applied once the save clears the dirty flag.
  }, [editor, serverDocJson, syncRevision, holdServerSync, markDirty, isDirty]);

  const handleSave = useCallback(
    async (force = false): Promise<boolean> => {
      if (!editor || isReadOnly || (!force && !dirtyRef.current)) return true;
      if (savingRef.current) return false;
      savingRef.current = true;
      setIsSaving(true);
      const sentEditSeq = editSeqRef.current;
      try {
        const snapshot = docToScript(editor.state.doc);
        const saved = await onSave(snapshot);
        if (saved === false) {
          markDirty(true);
          return false;
        }
        // Chữ gõ trong lúc chờ máy chủ chưa nằm trong bản vừa lưu: giữ "Chưa lưu" và lưu tiếp
        if (editSeqRef.current !== sentEditSeq) {
          markDirty(true);
          resaveAfterSaveRef.current = true;
          return true;
        }
        markDirty(false);
        return true;
      } catch (err: any) {
        markDirty(true);
        onShowToast?.(t('scriptStudio.gn.saveFailed'), err?.message ?? '');
        return false;
      } finally {
        savingRef.current = false;
        setIsSaving(false);
        if (resaveAfterSaveRef.current) {
          resaveAfterSaveRef.current = false;
          setTimeout(() => void handleSaveRef.current?.(false), 0);
        }
      }
    },
    [editor, isReadOnly, onSave, onShowToast, t, markDirty],
  );
  handleSaveRef.current = handleSave;

  useEffect(() => {
    if (!registerSave) return;
    // Nút Lưu / Ctrl+S của view là thao tác lưu chủ động: luôn lưu như Ctrl+S trong editor
    registerSave(() => handleSave(true));
    return () => registerSave(null);
  }, [registerSave, handleSave]);

  useEffect(() => {
    if (!registerGetPayload || !editor) return;
    registerGetPayload(() => docToScriptTree(editor.state.doc));
    return () => registerGetPayload(null);
  }, [registerGetPayload, editor]);

  useEffect(() => {
    if (!registerLinkNewEntry || !editor) return;
    registerLinkNewEntry((scriptLineId, surfaceText, category) => {
      let linked = false;
      editor.state.doc.forEach((node, pos) => {
        if (linked || node.attrs.refId !== scriptLineId) return;
        const at = node.textContent.indexOf(surfaceText);
        if (at < 0) return;
        const from = pos + 1 + at;
        editor.commands.setTextSelection({ from, to: from + surfaceText.length });
        linked = applyBibleRefToLine(editor, surfaceText, {
          entryId: null,
          newDraft: { name: surfaceText, category },
        });
        editor.commands.setTextSelection(from + surfaceText.length);
      });
      return linked;
    });
    return () => registerLinkNewEntry(null);
  }, [registerLinkNewEntry, editor]);

  useEffect(() => {
    if (!registerAddPage || !editor || isReadOnly) return;
    registerAddPage(() => {
      const { state, view } = editor;
      const lineType = state.schema.nodes[GN_LINE];
      const end = state.doc.content.size;
      const page = lineType.create({ el: 'page', refId: null });
      const tr = state.tr.insert(end, [
        page,
        lineType.create({ el: 'panel', refId: null }),
        lineType.create({ el: 'action', refId: null }),
      ]);
      // Con trỏ vào dòng lời dẫn trống của khung 1 trên trang mới.
      tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1)).scrollIntoView();
      view.dispatch(tr);
      view.focus();
    });
    return () => registerAddPage(null);
  }, [registerAddPage, editor, isReadOnly]);

  useEffect(() => {
    if (!registerLoadDraft || !editor) return;
    registerLoadDraft((draftPages: ScriptTreePage[]) => {
      loadingRef.current = true;
      try {
        editor.commands.setContent(scriptTreeToDoc(draftPages), { emitUpdate: false });
      } finally {
        loadingRef.current = false;
      }
      // Bản nháp chưa là phiên bản chính thức: đánh dấu dirty để chặn tự đồng bộ đè từ máy chủ và nhắc Ctrl+S
      markDirty(true);
    });
    return () => registerLoadDraft(null);
  }, [registerLoadDraft, editor, markDirty]);

  // Ctrl+S / Cmd+S
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave]);

  const insertQuickTemplate = useCallback(
    (kind: 'dialogue' | 'sfx' | 'action') => {
      if (!editor || isReadOnly) return;
      if (editor.state.selection.$from.parent.type.name !== GN_LINE) {
        editor.commands.focus('end');
      }
      const { state, view } = editor;
      const { $from } = state.selection;
      if ($from.parent.type.name !== GN_LINE) return;
      const after = $from.before() + $from.parent.nodeSize;
      const lineType = state.schema.nodes[GN_LINE];
      const nodes =
        kind === 'dialogue'
          ? [
              lineType.create({ el: 'character', refId: null }),
              lineType.create({ el: 'dialogue', refId: null }),
            ]
          : [lineType.create({ el: kind, refId: null })];
      const tr = state.tr.insert(after, nodes);
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
      view.dispatch(tr);
      editor.view.focus();
      setShowAiPopover(false);
    },
    [editor, isReadOnly],
  );

  const handleApplyImportedScript = useCallback(
    (nodes: JSONContent[], mode: ScriptImportMode) => {
      if (!editor || isReadOnly) return;

      const nextDoc = applyImportToDoc(editor.getJSON(), nodes, mode);
      if (nextDoc) {
        editor.commands.setContent(nextDoc, { emitUpdate: true });
        editor.commands.focus('start');
      } else if (mode === 'append') {
        const endPos = editor.state.doc.content.size;
        editor.commands.insertContentAt(endPos, nodes);
        editor.commands.focus('end');
      } else {
        editor.commands.insertContent(nodes);
      }

      onShowToast?.(
        t('writer.scriptEditor.importSuccessTitle', 'Đã nhập kịch bản'),
        t(
          'writer.scriptEditor.importSuccessDesc',
          'Đã chuyển đổi và chèn nội dung vào kịch bản thành công.',
        ),
      );
    },
    [editor, isReadOnly, onShowToast, t],
  );

  const effectiveRewriteLineId = cursorAnchor.rewriteLineId ?? firstSavedLineId;
  const targetAfterLineId = cursorAnchor.afterLineId;
  const hasRealAi = Boolean(onRunNextLine || onOpenAiDraft || onOpenAiStoryboard);

  // Cảnh báo khi rời trang còn chữ chưa lưu
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  return (
    <div className='relative flex-1 min-h-0 flex flex-col bg-studio-canvas'>
      <style>{SHEET_CSS}</style>

      {/* Thanh định dạng loại dòng; kịch bản chỉ đọc thì chỉ còn nút Nhất quán. */}
      <div
        className={`z-20 flex shrink-0 select-none flex-wrap items-center gap-x-4 gap-y-1.5 px-4 ${
          isReadOnly
            ? 'bg-studio-canvas pt-3'
            : 'border-b border-studio-line-soft bg-studio-paper-pure py-1.5'
        }`}
        id='script-flow-editor-toolbar'
      >
        <div className='flex min-w-0 max-w-full items-center gap-2 overflow-x-auto custom-scrollbar'>
          {dockLeading}
          {dockLeading && <div className='mx-1 h-4 w-px bg-studio-line-soft' />}
          {!isReadOnly && (
            <>
              <div
                role='toolbar'
                aria-label={t('scriptStudio.gn.toolbar')}
                className='flex items-center gap-1 shrink-0'
              >
                {GN_ELEMENTS.map((el, i) => {
                  const isActive = active === el;
                  const pageLocked = el === 'page' && atPageLimit;
                  return (
                    <button
                      key={el}
                      type='button'
                      disabled={pageLocked}
                      aria-pressed={isActive}
                      data-element={el}
                      title={
                        pageLocked
                          ? t('scriptStudio.gn.pageLimitReached')
                          : `${t(`scriptStudio.gn.el.${el}`)} · Ctrl+${i + 1}`
                      }
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => editor && setLineElement(editor, el)}
                      className={`min-h-8 shrink-0 px-2.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default disabled:opacity-50 ${
                        isActive
                          ? 'bg-studio-accent-soft text-studio-accent-text font-bold'
                          : 'text-studio-ink-muted hover:bg-studio-hover'
                      }`}
                    >
                      {t(`scriptStudio.gn.el.${el}`)}
                    </button>
                  );
                })}
              </div>
              <div className='mx-1 h-4 w-px shrink-0 bg-studio-line-soft' aria-hidden='true' />
              <select
                aria-label={t('writer.scriptEditor.narrationModeLabel')}
                title={t('writer.scriptEditor.narrationModeHint')}
                data-testid='line-narration-mode-select'
                disabled={!narrationState.canEdit}
                value={narrationState.mode}
                onChange={(e) => {
                  if (!editor) return;
                  setLineNarrationMode(editor, e.target.value as NarrationMode);
                }}
                className={`min-h-8 max-w-36 shrink-0 border px-2 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default disabled:opacity-50 ${
                  narrationState.mode !== 'Present'
                    ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                    : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted hover:bg-studio-hover'
                }`}
              >
                {NARRATION_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className='ml-auto flex min-w-0 items-center gap-2'>
          {autosaveStatusNode}
          {isDirty && (
            <Badge tone='warning' size='sm'>
              {t('collaboration.writerStudio.unsavedBadge')}
            </Badge>
          )}
          <IconButton
            size='sm'
            variant='ghost'
            data-testid='script-find-toggle'
            icon={<Search aria-hidden='true' />}
            aria-pressed={showFind}
            aria-label={t('scriptStudio.find.title')}
            title={t('scriptStudio.find.title')}
            onClick={() => setShowFind((v) => !v)}
          />
          {(openFindingsCount !== undefined || onOpenConsistencyDrawer || onToggleRightDrawer) && (
            <button
              type='button'
              data-testid='toolbar-consistency-badge'
              data-severity={
                (openFindingsCount ?? 0) > 0
                  ? blockingFindingsCount > 0
                    ? 'blocking'
                    : 'warning'
                  : 'clean'
              }
              aria-pressed={activeRightDrawer === 'consistency'}
              title={
                (openFindingsCount ?? 0) > 0
                  ? t('scriptStudio.consistency.toolbarBadgeTooltip', {
                      count: openFindingsCount ?? 0,
                    })
                  : t('scriptStudio.consistency.toolbarCleanTooltip')
              }
              onClick={() => {
                if (onOpenConsistencyDrawer) onOpenConsistencyDrawer();
                else onToggleRightDrawer?.('consistency');
              }}
              className={`inline-flex min-h-8 items-center gap-1.5 border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                (openFindingsCount ?? 0) > 0
                  ? blockingFindingsCount > 0
                    ? 'border-studio-danger bg-studio-paper-pure text-studio-danger hover:bg-studio-danger-soft'
                    : 'border-studio-accent bg-studio-paper-pure text-studio-accent-text hover:bg-studio-accent-soft'
                  : activeRightDrawer === 'consistency'
                    ? 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border'
                    : 'bg-studio-paper-pure text-studio-ink-muted border-studio-line-soft hover:bg-studio-hover'
              }`}
            >
              {(openFindingsCount ?? 0) === 0 ? (
                <ShieldCheck className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
              ) : blockingFindingsCount > 0 ? (
                <ShieldAlert className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
              ) : (
                <AlertTriangle className='w-3.5 h-3.5 shrink-0' aria-hidden='true' />
              )}
              <span>{t('scriptStudio.consistency.toolbarLabel')}</span>
              {(openFindingsCount ?? 0) > 0 && (
                <CountChip data-testid='toolbar-consistency-count' className='font-mono'>
                  {openFindingsCount}
                </CountChip>
              )}
            </button>
          )}
        </div>
      </div>

      {showFind && editor && (
        <ScriptFindBar
          editor={editor}
          canReplace={!isReadOnly}
          onClose={() => setShowFind(false)}
        />
      )}

      {flowAiSlot && (
        <div className='shrink-0 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-3'>
          <div className='mx-auto max-w-[760px]'>{flowAiSlot}</div>
        </div>
      )}

      {/* Center Paper Sheet Surface: bàn ấm nhạt, trang giấy trắng tách bằng viền; luôn sáng vì màu chữ kịch bản cố định */}
      <main
        id='script-editor-content'
        className='pf-paper-light flex-1 min-h-0 overflow-y-auto bg-studio-canvas px-4 sm:px-8 py-6 sm:py-8 flex flex-col items-center pb-32 custom-scrollbar'
        onClick={() => {
          if (editor && !editor.isFocused) editor.commands.focus();
        }}
      >
        <div
          data-testid='paper-editor-sheet'
          className='gn-sheet paper-editor-sheet w-full max-w-3xl shrink-0 bg-studio-paper-pure border border-studio-line-soft px-6 sm:px-14 py-12 sm:py-16 my-2 sm:my-4 v3:my-0 transition-all duration-150 min-h-[960px] v3:min-h-[70vh] v3:max-w-[700px] v3:rounded-none v3:border-studio-line-soft v3:px-8 v3:py-8 cursor-text'
        >
          {(manuscriptTitle || !isReadOnly) && (
            <div className='border-b border-studio-line-soft/80 pb-3 mb-6 select-none w-full space-y-1.5'>
              <div className='flex flex-wrap items-center justify-between gap-2 font-sans'>
                <div className='flex flex-wrap items-center gap-2 min-w-0 text-xs text-studio-ink-muted'>
                  {manuscriptTitle && (
                    <span className='font-semibold text-studio-ink'>{manuscriptTitle}</span>
                  )}
                </div>
              </div>
              {!isReadOnly && (
                <p className='font-sans text-xs text-studio-ink-subtle'>
                  {t(
                    'scriptStudio.gn.keyboardHint',
                    'Enter: dòng kế tiếp · Tab: nhân vật / ( ) · Ctrl+1..8: đổi loại dòng · Ctrl+S: lưu',
                  )}
                </p>
              )}
            </div>
          )}
          {diffPreview}
          <div className={diffPreview ? 'hidden' : undefined}>
            <EditorContent editor={editor} />
          </div>
          <BibleRefFloatingMenu
            editor={editor}
            allBibleEntries={allBibleEntries || []}
            canEditScript={!isReadOnly}
            t={t}
          />
        </div>
      </main>

      {/* Persistent script actions rail: stays outside the paper while the script scrolls */}
      {!isReadOnly && (
        <div
          className='absolute bottom-6 right-6 z-40 flex flex-col items-end gap-2 select-none'
          id='ai-script-assistant-wrapper'
        >
          <ScriptActionMenu
            label={t('writer.scriptEditor.scriptActions', 'Thao tác kịch bản')}
            openLabel={t('writer.scriptEditor.openScriptActions', 'Mở thao tác kịch bản')}
            closeLabel={t('writer.scriptEditor.closeScriptActions', 'Đóng thao tác kịch bản')}
            triggerTestId='script-actions-trigger'
            actions={[
              {
                id: 'add-line',
                label: t('writer.scriptEditor.addFloatingLine'),
                icon: <Plus aria-hidden='true' />,
                testId: 'flow-sheet-add-line-btn',
                onSelect: () => insertQuickTemplate('action'),
              },
              {
                id: 'save',
                label: isSaving
                  ? t('scriptStudio.gn.saving', 'Đang lưu...')
                  : t('writer.scriptEditor.saveScript'),
                hint: t('scriptStudio.gn.saveTooltip', 'Lưu kịch bản (Ctrl+S)'),
                icon: isSaving ? <Spinner /> : <Save aria-hidden='true' />,
                disabled: isSaving,
                testId: 'flow-sheet-save-btn',
                onSelect: () => void handleSave(true),
              },
              {
                id: 'import',
                label: t('writer.scriptEditor.importScript'),
                hint: t('writer.scriptEditor.importScriptTooltip'),
                icon: <FileDown aria-hidden='true' />,
                testId: 'flow-sheet-import-btn',
                onSelect: () => setShowImportModal(true),
              },
              {
                id: 'ai',
                label: hasRealAi
                  ? t('collaboration.writerStudio.templatesAndAi', 'Mẫu & AI')
                  : t('collaboration.writerStudio.quickTemplatesTitle', 'Mẫu nhanh'),
                icon: hasRealAi ? <Sparkles aria-hidden='true' /> : <FileText aria-hidden='true' />,
                testId: 'rail-ai-btn',
                variant: hasRealAi ? 'ai' : 'secondary',
                onSelect: () => setShowAiPopover(true),
              },
            ]}
          />
        </div>
      )}

      {!isReadOnly && showAiPopover && (
        <div
          id='ai-script-suggestions-popover'
          role='dialog'
          aria-label={
            hasRealAi
              ? t('collaboration.writerStudio.templatesAndAi')
              : t('collaboration.writerStudio.quickTemplatesTitle')
          }
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            setShowAiPopover(false);
            editor?.commands.focus();
          }}
          className='absolute bottom-6 right-24 z-40 flex max-h-[calc(100%-3rem)] w-80 max-w-[calc(100%-7rem)] flex-col overflow-hidden border border-studio-line-strong bg-studio-paper-pure font-sans'
        >
          <div className='px-4 py-3 border-b border-studio-line-soft/80 flex items-center justify-between'>
            <div className='flex items-center gap-2'>
              {hasRealAi ? (
                <span className='grid size-8 place-items-center bg-studio-ai text-studio-paper-pure'>
                  <Sparkles className='size-4' aria-hidden='true' />
                </span>
              ) : (
                <FileText className='w-4 h-4 text-studio-ink-muted' />
              )}
              <span className='text-sm font-bold text-studio-ink'>
                {hasRealAi
                  ? t('collaboration.writerStudio.templatesAndAi', 'Mẫu & AI')
                  : t('collaboration.writerStudio.quickTemplatesTitle', 'Mẫu nhanh')}
              </span>
            </div>
            <button
              type='button'
              className='p-1 text-studio-ink-subtle hover:text-studio-ink-muted rounded transition-colors cursor-pointer'
              onClick={() => setShowAiPopover(false)}
              autoFocus
              title={t('common.actions.close')}
              aria-label={t('common.actions.close')}
            >
              <X className='w-4 h-4' />
            </button>
          </div>

          <div className='min-h-0 space-y-3 overflow-y-auto p-3 text-xs'>
            <div className='space-y-1.5'>
              {hasRealAi && (
                <div className='px-0.5 text-xs font-semibold text-studio-ink-muted'>
                  {t('collaboration.writerStudio.quickTemplatesTitle')}
                </div>
              )}
              <div className='grid grid-cols-3 gap-1.5'>
                <button
                  type='button'
                  data-testid='quick-template-dialogue'
                  onClick={() => insertQuickTemplate('dialogue')}
                  title={t(
                    'collaboration.writerStudio.templateDialogueDesc',
                    'Dòng Nhân vật + Thoại trống',
                  )}
                  className='flex flex-col items-center justify-center gap-1 p-2 border border-studio-line-soft/90 bg-studio-paper-pure hover:border-studio-line-strong hover:bg-studio-paper-warm text-studio-ink font-semibold transition-colors cursor-pointer'
                >
                  <span className='grid size-7 place-items-center text-studio-ink'>
                    <MessageSquare className='size-4' aria-hidden='true' />
                  </span>
                  <span>{t('collaboration.writerStudio.templateDialogue', 'Thoại')}</span>
                </button>
                <button
                  type='button'
                  data-testid='quick-template-sfx'
                  onClick={() => insertQuickTemplate('sfx')}
                  title={t(
                    'collaboration.writerStudio.templateSfxDesc',
                    'Dòng hiệu ứng âm thanh trống',
                  )}
                  className='flex flex-col items-center justify-center gap-1 p-2 border border-studio-line-soft/90 bg-studio-paper-pure hover:border-studio-line-strong hover:bg-studio-paper-warm text-studio-ink font-semibold transition-colors cursor-pointer'
                >
                  <span className='grid size-7 place-items-center text-studio-ink'>
                    <Zap className='size-4' aria-hidden='true' />
                  </span>
                  <span>{t('collaboration.writerStudio.templateSfx', 'SFX')}</span>
                </button>
                <button
                  type='button'
                  data-testid='quick-template-action'
                  onClick={() => insertQuickTemplate('action')}
                  title={t('collaboration.writerStudio.templateActionDesc', 'Dòng lời dẫn trống')}
                  className='flex flex-col items-center justify-center gap-1 p-2 border border-studio-line-soft/90 bg-studio-paper-pure hover:border-studio-line-strong hover:bg-studio-paper-warm text-studio-ink font-semibold transition-colors cursor-pointer'
                >
                  <span className='grid size-7 place-items-center text-studio-ink'>
                    <Clapperboard className='size-4' aria-hidden='true' />
                  </span>
                  <span>{t('collaboration.writerStudio.templateAction', 'Lời dẫn')}</span>
                </button>
              </div>
            </div>

            {onRewriteLineId && effectiveRewriteLineId && (
              <div className='border-t border-studio-line-soft/70 pt-2'>
                <button
                  type='button'
                  data-testid={`ai-rewrite-line-${effectiveRewriteLineId}`}
                  onClick={() => {
                    setShowAiPopover(false);
                    onRewriteLineId(effectiveRewriteLineId);
                  }}
                  disabled={rewritingLineId === effectiveRewriteLineId}
                  className='flex w-full items-center justify-between border border-studio-ai-line bg-studio-ai-soft/80 p-2.5 text-left text-xs font-semibold text-studio-ai transition-colors hover:bg-studio-ai-soft disabled:opacity-60'
                >
                  <span className='flex items-center gap-2'>
                    {rewritingLineId === effectiveRewriteLineId ? (
                      <Spinner />
                    ) : (
                      <Sparkles className='size-4' aria-hidden='true' />
                    )}
                    {t('collaboration.writerStudio.rewriteLineAiBtn', 'Viết lại bằng AI')}
                  </span>
                  <ArrowRight className='size-3.5' aria-hidden='true' />
                </button>
              </div>
            )}

            {onRunNextLine && (
              <div className='space-y-1.5 pt-2 border-t border-studio-line-soft/70'>
                <div className='text-xs font-semibold text-studio-ai px-0.5 flex items-center gap-1'>
                  <Sparkles className='w-3 h-3' />
                  <span>
                    {t('collaboration.writerStudio.aiNextLineSection', 'Gợi ý dòng tiếp theo (AI)')}
                  </span>
                </div>

                {(
                  [
                    {
                      kind: 'Dialogue' as NextLineKind,
                      icon: <MessageSquare className='w-3.5 h-3.5 text-studio-ai' />,
                      label: t('collaboration.writerStudio.aiNextDialogue', 'Thoại tiếp theo'),
                      desc: t(
                        'collaboration.writerStudio.aiNextDialogueDesc',
                        'AI đề xuất 1 câu thoại mới',
                      ),
                    },
                    {
                      kind: 'Sfx' as NextLineKind,
                      icon: <Zap className='w-3.5 h-3.5 text-studio-ai' />,
                      label: t('collaboration.writerStudio.aiNextSfx', 'SFX tiếp theo'),
                      desc: t(
                        'collaboration.writerStudio.aiNextSfxDesc',
                        'AI đề xuất âm thanh ≤ 40 ký tự',
                      ),
                    },
                    {
                      kind: 'Action' as NextLineKind,
                      icon: <Clapperboard className='w-3.5 h-3.5 text-studio-ai' />,
                      label: t('collaboration.writerStudio.aiNextAction', 'Lời dẫn tiếp theo'),
                      desc: t(
                        'collaboration.writerStudio.aiNextActionDesc',
                        'AI đề xuất 1 dòng lời dẫn',
                      ),
                    },
                  ] as const
                ).map((item) => {
                  const busy = runningNextLineKind === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type='button'
                      data-testid={`ai-next-line-${item.kind}`}
                      disabled={Boolean(runningNextLineKind)}
                      onClick={() => {
                        setShowAiPopover(false);
                        onRunNextLine({
                          kind: item.kind,
                          afterLineId: targetAfterLineId,
                        });
                      }}
                      className='w-full text-left p-2.5 border border-studio-line-soft/80 bg-studio-paper-pure hover:border-studio-ai hover:bg-studio-ai-soft/40 disabled:opacity-60 cursor-pointer transition-colors group'
                    >
                      <div className='flex items-center justify-between mb-0.5'>
                        <span className='font-semibold text-studio-ink group-hover:text-studio-ai flex items-center gap-1.5'>
                          {busy ? <Spinner tone='ai' /> : item.icon}
                          {item.label}
                        </span>
                        <ArrowRight className='w-3.5 h-3.5 text-studio-ink-faint group-hover:text-studio-ai' />
                      </div>
                      <p className='text-xs text-studio-ink-subtle line-clamp-1'>{item.desc}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {(onOpenAiDraft || onOpenAiStoryboard) && (
              <div className='pt-2 border-t border-studio-line-soft/70 flex items-center justify-between gap-1'>
                {onOpenAiDraft && (
                  <button
                    type='button'
                    data-testid='open-ai-draft-btn'
                    onClick={() => {
                      setShowAiPopover(false);
                      onOpenAiDraft();
                    }}
                    className='flex-1 text-left px-2 py-1.5 rounded text-xs font-semibold text-studio-ink-muted hover:bg-studio-ai-soft hover:text-studio-ai transition-colors cursor-pointer'
                  >
                    {t('collaboration.writerStudio.aiDraftBtn')}
                  </button>
                )}
                {onOpenAiStoryboard && (
                  <button
                    type='button'
                    data-testid='open-ai-storyboard-btn'
                    onClick={() => {
                      setShowAiPopover(false);
                      onOpenAiStoryboard();
                    }}
                    className='flex-1 text-left px-2 py-1.5 rounded text-xs font-semibold text-studio-ink-muted hover:bg-studio-ai-soft hover:text-studio-ai transition-colors cursor-pointer'
                  >
                    {t('collaboration.writerStudio.aiStoryboardBtn')}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {menu && editor && (
        <ul
          role='listbox'
          aria-label={t('scriptStudio.gn.toolbar')}
          style={{ top: menu.top, left: menu.left }}
          className='fixed z-50 w-48 border border-studio-line-strong bg-studio-paper-pure py-1 text-sm'
        >
          {GN_ELEMENTS.map((el, i) => (
            <li
              key={el}
              role='option'
              aria-selected={i === menu.index}
              onMouseDown={(e) => {
                e.preventDefault();
                chooseElement(editor, el);
              }}
              className={`flex items-center justify-between px-3 py-1.5 cursor-pointer ${
                i === menu.index
                  ? 'bg-studio-accent-soft text-primary'
                  : 'text-studio-ink-muted hover:bg-studio-paper-warm'
              }`}
            >
              <span>{t(`scriptStudio.gn.el.${el}`)}</span>
              <span className='text-xs text-studio-ink-subtle font-mono'>Ctrl+{i + 1}</span>
            </li>
          ))}
        </ul>
      )}

      {showImportModal && (
        <ScriptImportModal
          isOpen={showImportModal}
          onClose={() => setShowImportModal(false)}
          onApplyScript={handleApplyImportedScript}
          initialStartingPageNumber={pages.length > 0 ? pages.length + 1 : 1}
          characters={allBibleEntries
            ?.filter((e) => e.category === 'Character')
            .map((c) => ({
              id: c.id,
              name: c.name,
              code: c.code,
            }))}
          seriesBibleContext={{
            characters: allBibleEntries
              ?.filter((e) => e.category === 'Character')
              .map((c) => ({
                name: c.name,
              })),
            locations: allBibleEntries?.filter((e) => e.category === 'Location').map((l) => l.name),
          }}
          onShowToast={onShowToast}
        />
      )}
    </div>
  );
};
