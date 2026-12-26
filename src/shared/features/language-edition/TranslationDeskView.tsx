import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  History,
  MoreHorizontal,
  CheckCircle2,
  Eye,
  Languages,
  Plus,
  Send,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import { useFocusHeaderContext } from '@/app/focusHeaderContext';
import { allChaptersQueryKey } from '@/shared/lib/fetchAllChapters';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { ChapterHistoryDrawer } from '@/shared/features/production/ChapterHistoryDrawer';
import { DeskMenu, DeskMenuItem } from '@/shared/ui/DeskMenu';
import { Tabs } from '@/shared/ui/Tabs';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { useTranslation } from '@/lib/i18n';
import { Alert, Button, EmptyState } from '@/shared/ui';
import {
  chapterEditionService,
  type TranslationElementDto,
  type TranslationSourceElementDto,
  type TranslationWorkspaceDto,
  type TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import { isAutoTranslateSupportedPair, translateText } from '@/services/translation.service';
import { formatContentLanguageName } from '@/shared/lib/multilingual';
import { BibleGlossaryPanel } from '@/shared/features/series-bible/BibleGlossaryPanel';
import { getStoredCurrentUserId } from '@/types/workspace';
import { editionStep } from './editionFlow';
import { buildChapterProductionUrl, buildEditorTranslationReviewUrl } from '@/app/routePaths';
import { BalloonShape } from '@/shared/features/lettering/LetteringBalloonOverlay';
import { textStyleOf } from '@/roles/letterer/lib/translationCells';

const TEXT_OVERFLOW = 'TEXT_OVERFLOW';
const GLOSSARY_MISMATCH = 'GLOSSARY_MISMATCH';
const NEW_BALLOON = { elementType: 'SPEECH_BALLOON', width: 320, height: 160 };

type Box = Pick<TranslationElementDto, 'x' | 'y' | 'width' | 'height'>;

interface StageBalloon extends Box {
  id: string;
  elementType: string;
  text?: string | null;
  rotation: number;
  zIndex: number;
  fontPx?: number;
  style?: TranslationElementDto['style'];
}

const toBalloon = (e: TranslationElementDto | TranslationSourceElementDto): StageBalloon => ({
  id: e.elementId,
  elementType: e.elementType,
  x: e.x,
  y: e.y,
  width: e.width,
  height: e.height,
  rotation: e.rotation,
  zIndex: e.zIndex,
  text: e.text,
  fontPx: typeof e.style?.fontSize === 'number' ? (e.style.fontSize as number) : undefined,
  style: e.style,
});

interface PageStageProps {
  page: TranslationWorkspacePageDto;
  artUrl?: string | null;
  balloons: StageBalloon[];
  ghost?: StageBalloon[];
  selectedId?: string | null;
  glossaryWarningIds?: ReadonlySet<string>;
  editable?: boolean;
  activeLang?: string;
  onSelect?: (id: string) => void;
  /** Kéo/đổi cỡ xong (thả chuột) — lưu một lần, không lưu từng bước di chuyển. */
  onCommitBox?: (id: string, box: Box) => void;
  label?: string;
}

/** Trang = tranh trần + bóng đặt theo toạ độ px của trang (cqw để chữ co theo bề rộng khung). */
const PageStage: React.FC<PageStageProps> = ({
  page,
  artUrl,
  balloons,
  ghost = [],
  selectedId,
  glossaryWarningIds,
  editable,
  activeLang,
  onSelect,
  onCommitBox,
  label,
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; box: Box } | null>(null);
  const W = page.widthPx || 1200;
  const H = page.heightPx || 1800;

  const startDrag = (e: React.PointerEvent, b: StageBalloon, mode: 'move' | 'resize') => {
    if (!editable) return;
    e.stopPropagation();
    onSelect?.(b.id);
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = W / rect.width;
    const origin = { px: e.clientX, py: e.clientY };
    const start: Box = { x: b.x, y: b.y, width: b.width, height: b.height };
    let latest = start;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - origin.px) * scale;
      const dy = (ev.clientY - origin.py) * scale;
      latest =
        mode === 'move'
          ? { ...start, x: Math.round(start.x + dx), y: Math.round(start.y + dy) }
          : {
              ...start,
              width: Math.max(40, Math.round(start.width + dx)),
              height: Math.max(30, Math.round(start.height + dy)),
            };
      setDrag({ id: b.id, box: latest });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDrag(null);
      if (latest !== start) onCommitBox?.(b.id, latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;
  const place = (b: Box & { rotation?: number }) => ({
    left: pct(b.x, W),
    top: pct(b.y, H),
    width: pct(b.width, W),
    height: pct(b.height, H),
    transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined,
  });

  return (
    <figure className='m-0'>
      {label && (
        <figcaption className='flex items-center justify-between border border-b-0 border-studio-line-soft bg-studio-hover px-3 py-1.5 text-xs font-bold text-studio-ink'>
          <span>{label}</span>
        </figcaption>
      )}
      <div
        ref={frameRef}
        data-testid='translation-page-stage'
        className='pf-paper-light relative w-full overflow-hidden border border-studio-line bg-studio-paper-pure text-studio-ink'
        style={{ aspectRatio: `${W} / ${H}`, containerType: 'inline-size' }}
      >
        {artUrl && (
          <img
            src={artUrl}
            alt=''
            width={W}
            height={H}
            className='absolute inset-0 h-full w-full object-fill select-none'
            draggable={false}
          />
        )}
        {ghost.map((b) => (
          <div
            key={`ghost-${b.id}`}
            aria-hidden='true'
            className='absolute rounded-[40%] border border-dashed border-studio-line-control bg-studio-paper-pure/40'
            style={place(b)}
          />
        ))}
        {balloons.map((b) => {
          const box = drag?.id === b.id ? { ...b, ...drag.box } : b;
          const selected = selectedId === b.id;
          const hasGlossaryWarning = Boolean(glossaryWarningIds?.has(b.id));
          const interactive = Boolean(editable || onSelect);
          const ringClass = selected
            ? 'ring-[3px] ring-studio-accent'
            : hasGlossaryWarning
              ? 'ring-2 ring-studio-warning-line'
              : '';
          return (
            <div
              key={b.id}
              role={interactive ? 'button' : undefined}
              tabIndex={interactive ? 0 : undefined}
              data-testid={`translation-balloon-${b.id}`}
              data-glossary-warning={hasGlossaryWarning ? 'true' : undefined}
              onPointerDown={(e) => startDrag(e, b, 'move')}
              onClick={() => onSelect?.(b.id)}
              onKeyDown={
                interactive
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect?.(b.id);
                      }
                    }
                  : undefined
              }
              className={`absolute select-none ${ringClass} ${
                editable ? 'cursor-move touch-none' : onSelect ? 'cursor-pointer' : ''
              }`}
              style={{
                ...place(box),
                zIndex: selected ? 1000 : b.zIndex + 1,
              }}
            >
              <BalloonShape
                element={{
                  elementId: b.id,
                  elementType: b.elementType,
                  style: textStyleOf(b.style),
                  width: box.width,
                  height: box.height,
                  content: b.text ?? '',
                }}
                activeLang={activeLang}
                pageWidth={W}
              />
              {selected && (
                <span
                  aria-hidden='true'
                  className='absolute -left-2 -top-2 z-20 flex h-5 min-w-5 items-center justify-center bg-studio-action px-1 text-xs font-bold text-studio-accent-ink'
                >
                  {balloons.findIndex((item) => item.id === b.id) + 1}
                </span>
              )}
              {editable && selected && (
                <span
                  aria-hidden='true'
                  onPointerDown={(e) => startDrag(e, b, 'resize')}
                  className='absolute bottom-0 right-0 z-20 h-3 w-3 cursor-se-resize bg-studio-accent'
                />
              )}
            </div>
          );
        })}
      </div>
    </figure>
  );
};

export interface TranslationDeskViewProps {
  workspaceRole?: string | null;
  userRoles?: string[];
  currentUserId?: string | null;
  onShowToast?: (title: string, desc: string) => void;
}

/**
 * BR-34 (TASK-392/393): màn dịch tối giản của một ấn bản rẽ nhánh. Chỉ có tranh đã duyệt (khóa), lớp bóng của ngôn ngữ
 * và Bảng dịch. Người được giao sửa khi Draft; Editor thẩm định song song gốc ↔ dịch khi InReview; Producer nghiệm thu.
 */
export const TranslationDeskView: React.FC<TranslationDeskViewProps> = ({
  workspaceRole,
  userRoles = [],
  currentUserId,
  onShowToast,
}) => {
  const { t, lang: uiLang } = useTranslation('production');
  const {
    workspaceId = '',
    seriesId = '',
    chapterId = '',
    lang = '',
  } = useParams<{ workspaceId: string; seriesId: string; chapterId: string; lang: string }>();
  const navigate = useNavigate();
  const client = React.useContext(QueryClientContext);
  const cachedChapter = (
    client?.getQueryData<ChapterDto[]>(['chapters', seriesId]) ??
    client?.getQueryData<ChapterDto[]>(allChaptersQueryKey(seriesId))
  )?.find((c) => c.id === chapterId);
  const [historyChapter, setHistoryChapter] = useState<ChapterDto | null>(null);
  const chapter = cachedChapter ?? (historyChapter?.id === chapterId ? historyChapter : null);
  const setHeaderConfig = useFocusHeaderContext()?.setHeaderConfig;
  useEffect(() => {
    setHeaderConfig?.({
      chapters: chapter ? [chapter] : [],
      currentChapterId: chapter?.id ?? '',
      hideSubmit: true,
    });
    return () => setHeaderConfig?.(null);
  }, [setHeaderConfig, chapter]);
  const openHistory = async () => {
    try {
      setHistoryChapter(chapter ?? (await chapterService.getChapterById(chapterId)));
    } catch (err) {
      onShowToast?.(
        t('translationEdition.actionError'),
        err instanceof Error ? err.message : t('translationEdition.actionErrorDesc'),
      );
    }
  };

  const [ws, setWs] = useState<TranslationWorkspaceDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const initialPageNumber = Number(searchParams.get('page'));
  const [pageIdx, setPageIdx] = useState(0);
  const appliedInitialPageRef = useRef(false);
  const [artUrls, setArtUrls] = useState<Record<string, string | null>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [ackDrafts, setAckDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [asideTab, setAsideTab] = useState<'sheet' | 'glossary'>('sheet');
  const [scrollRequest, setScrollRequest] = useState<{ id: string; seq: number } | null>(null);
  const artRef = useRef(artUrls);
  artRef.current = artUrls;

  const roles = new Set([workspaceRole ?? '', ...userRoles].map((r) => r.toUpperCase()));
  const isEditor = roles.has('EDITOR');
  const isProducer = roles.has('PRODUCER') || roles.has('ADMINISTRATOR');
  const effectiveUserId = currentUserId ?? getStoredCurrentUserId();
  const isEditionAssignee = Boolean(
    effectiveUserId &&
    ws?.edition?.isOpened &&
    ws.edition.assigneeUserId &&
    ws.edition.assigneeUserId.toLowerCase() === effectiveUserId.toLowerCase() &&
    (!ws.edition.languageCode || ws.edition.languageCode.toLowerCase() === lang.toLowerCase()),
  );
  const canEditGlossary =
    roles.has('PRODUCER') || roles.has('WRITER') || roles.has('EDITOR') || isEditionAssignee;

  const load = useCallback(async () => {
    try {
      setWs(await chapterEditionService.getTranslationWorkspace(chapterId, lang));
      setError(null);
    } catch (err: any) {
      setError(err.message);
    }
  }, [chapterId, lang]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () => () => Object.values(artRef.current).forEach((u) => u && URL.revokeObjectURL(u)),
    [],
  );

  useEffect(() => {
    if (!ws || appliedInitialPageRef.current) return;
    appliedInitialPageRef.current = true;
    const idx = ws.pages.findIndex((p) => p.pageNumber === initialPageNumber);
    if (idx >= 0) setPageIdx(idx);
  }, [ws, initialPageNumber]);

  const page = ws?.pages[pageIdx];
  useEffect(() => {
    if (!page || page.pageId in artUrls) return;
    void chapterEditionService
      .getPageArtUrl(chapterId, page.pageId)
      .then((url) => setArtUrls((prev) => ({ ...prev, [page.pageId]: url })));
  }, [page, artUrls, chapterId]);

  const step = editionStep(ws?.edition);
  const canEdit = Boolean(ws?.canEdit);
  const reviewing = step === 'InReview' && isEditor;
  const langName = formatContentLanguageName(lang, uiLang);
  const autoTranslate = ws ? isAutoTranslateSupportedPair(ws.originalLanguage, lang) : false;

  const totals = useMemo(() => {
    const all = ws?.pages ?? [];
    return {
      balloons: all.reduce((n, p) => n + p.elements.length, 0),
      filled: all.reduce((n, p) => n + p.elements.filter((e) => e.text?.trim()).length, 0),
      overflow: all.reduce(
        (n, p) => n + p.warnings.filter((w) => w.code === TEXT_OVERFLOW && !w.acknowledged).length,
        0,
      ),
    };
  }, [ws]);

  const glossaryWarnings = useMemo(() => {
    const all = ws?.pages ?? [];
    return all.flatMap((p, pIdx) =>
      p.warnings
        .filter((w) => w.code === GLOSSARY_MISMATCH)
        .map((w, idx) => ({
          key: `${p.pageId}-${w.elementId}-${idx}`,
          pageIdx: pIdx,
          pageNumber: p.pageNumber,
          elementId: w.elementId,
          message: w.message,
        })),
    );
  }, [ws]);

  const currentPageGlossaryIds = useMemo(
    () =>
      new Set(
        (page?.warnings ?? []).filter((w) => w.code === GLOSSARY_MISMATCH).map((w) => w.elementId),
      ),
    [page],
  );

  const jumpToBalloon = useCallback((targetPageIdx: number, elementId: string) => {
    setAsideTab('sheet');
    setPageIdx(targetPageIdx);
    setSelectedId(elementId);
    setScrollRequest((prev) => ({ id: elementId, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!scrollRequest) return;
    const safeId = scrollRequest.id.replace(/"/g, '\\"');
    document
      .querySelector<HTMLElement>(`[data-testid="translation-balloon-${safeId}"]`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    document
      .querySelector<HTMLElement>(`[data-testid="translation-row-${safeId}"]`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  }, [scrollRequest, pageIdx]);

  const saveElement = async (
    el: TranslationElementDto | null,
    patch: Partial<TranslationElementDto> & { overflowAckReason?: string | null },
  ) => {
    if (!page) return;
    const base = el ?? {
      elementType: NEW_BALLOON.elementType,
      x: Math.round((page.widthPx - NEW_BALLOON.width) / 2),
      y: Math.round((page.heightPx - NEW_BALLOON.height) / 2),
      width: NEW_BALLOON.width,
      height: NEW_BALLOON.height,
      rotation: 0,
      zIndex: page.elements.length + 1,
      text: '',
      style: null,
      overflowAckReason: null,
      version: undefined,
    };
    const next = { ...base, ...patch };
    setBusy(true);
    try {
      const saved = await chapterEditionService.saveTranslationElement(
        page.pageId,
        lang,
        el?.elementId ?? null,
        {
          elementType: next.elementType,
          x: next.x,
          y: next.y,
          width: next.width,
          height: next.height,
          rotation: next.rotation,
          zIndex: next.zIndex,
          text: next.text ?? null,
          style: next.style ?? null,
          overflowAckReason: patch.overflowAckReason ?? null,
          expectedVersion: el?.version ?? null,
        },
      );
      setSelectedId(saved.elementId);
      setDrafts((d) => {
        const { [saved.elementId]: _drop, ...rest } = d;
        return rest;
      });
    } catch (err: any) {
      const conflict = err?.response?.status === 409;
      onShowToast?.(
        conflict ? t('translationEdition.desk.conflict') : t('translationEdition.actionError'),
        err?.response?.data?.error ?? err.message,
      );
    } finally {
      setBusy(false);
      await load(); // cập nhật version + cảnh báo tràn chữ từ server
    }
  };

  const removeElement = async (el: TranslationElementDto) => {
    if (!page) return;
    setBusy(true);
    try {
      await chapterEditionService.removeTranslationElement(
        page.pageId,
        lang,
        el.elementId,
        el.version,
      );
      setSelectedId(null);
    } catch (err: any) {
      onShowToast?.(t('translationEdition.actionError'), err?.response?.data?.error ?? err.message);
    } finally {
      setBusy(false);
      await load();
    }
  };

  const machineTranslate = async (el: TranslationElementDto) => {
    if (!ws || !el.sourceText?.trim()) return;
    try {
      const res = await translateText(el.sourceText, ws.originalLanguage, lang);
      if (res.isFallback) onShowToast?.(t('translationEdition.desk.mtUnavailable'), langName);
      else setDrafts((d) => ({ ...d, [el.elementId]: res.text }));
    } catch (err: any) {
      onShowToast?.(t('translationEdition.desk.mtUnavailable'), err.message);
    }
  };

  const runEditionAction = async (action: () => Promise<unknown>, doneTitle: string) => {
    setBusy(true);
    try {
      await action();
      onShowToast?.(doneTitle, langName);
      await load();
    } catch (err: any) {
      onShowToast?.(t('translationEdition.actionError'), err.message);
    } finally {
      setBusy(false);
    }
  };

  if (error)
    return (
      <div className='p-8'>
        <EmptyState
          className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          title={t('translationEdition.loadError')}
          description={error}
        />
      </div>
    );
  if (!ws)
    return <p className='p-8 text-xs text-studio-ink-subtle'>{t('translationEdition.loading')}</p>;

  // Producer về tab Ngôn ngữ; vai sáng tác về khung chương chung (tab mặc định của vai).
  const backUrl = buildChapterProductionUrl(
    workspaceId,
    seriesId,
    isProducer ? { chapterId, tab: 'languages', lang } : { chapterId },
  );
  const sourceById = new Map(page?.sourceElements.map((s) => [s.elementId, s]) ?? []);
  const warningsFor = (id: string) => page?.warnings.filter((w) => w.elementId === id) ?? [];

  return (
    <div
      className='flex h-full min-h-0 min-w-0 flex-col overflow-y-auto bg-studio-paper-pure text-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10 [&_textarea]:rounded-none [&_input]:rounded-none max-sm:[&_input:not([type=checkbox])]:min-h-10 max-sm:[&_input:not([type=checkbox])]:min-w-10'
      data-testid='translation-desk'
    >
      <header className='flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-studio-ink px-3 py-2'>
        <Link
          to={backUrl}
          className='focus-ring inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink'
        >
          <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
          {t('translationEdition.desk.back')}
        </Link>
        <h1 className='text-sm font-bold text-studio-ink'>
          {chapter && (
            <span className='sr-only'>
              {chapter.title ||
                t('navigation.focus.chapterFallback', { number: chapter.chapterNumber })}{' '}
              ·{' '}
            </span>
          )}{' '}
          {t('translationEdition.desk.title', {
            from: ws.originalLanguage.toUpperCase(),
            to: lang.toUpperCase(),
          })}
        </h1>
        <DeskMenu
          menuClassName='rounded-none border-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
          label={<MoreHorizontal className='size-4' aria-hidden='true' />}
          ariaLabel={t('lettererDesk.moreActions')}
          title={t('lettererDesk.moreActions')}
          variant='secondary'
          placement='bottom-end'
          testId='translation-desk-more'
        >
          <DeskMenuItem
            icon={<History className='size-4' aria-hidden='true' />}
            onSelect={() => void openHistory()}
            disabled={!chapterId}
          >
            {t('historyButton')}
          </DeskMenuItem>
        </DeskMenu>
        <span
          className='text-xs text-studio-ink-muted empty:hidden'
          data-testid='translation-progress'
        >
          {totals.balloons > 0 &&
            t('translationEdition.desk.progress', { done: totals.filled, total: totals.balloons })}
        </span>
        {totals.overflow > 0 && (
          <span className='text-xs text-studio-warning'>
            {t('translationEdition.desk.overflowCount', { count: totals.overflow })}
          </span>
        )}
        {glossaryWarnings.length > 0 && (
          <button
            type='button'
            data-testid='translation-glossary-count'
            title={t('translationEdition.desk.glossaryJumpHint')}
            onClick={() => {
              const currentIdx = glossaryWarnings.findIndex(
                (w) => w.pageIdx === pageIdx && w.elementId === selectedId,
              );
              const next = glossaryWarnings[(currentIdx + 1) % glossaryWarnings.length];
              jumpToBalloon(next.pageIdx, next.elementId);
            }}
            className='inline-flex shrink-0 items-center gap-1 focus-ring border border-studio-line px-2.5 py-0.5 text-xs font-medium text-studio-warning hover:bg-studio-warning-soft cursor-pointer'
          >
            <TriangleAlert className='h-3 w-3 text-studio-warning' aria-hidden='true' />
            {t('translationEdition.desk.glossaryCount', { count: glossaryWarnings.length })}
          </button>
        )}
        <span className='ml-auto flex flex-wrap items-center gap-2'>
          <StatusText
            tone={
              step === 'Draft' && ws.edition.lastReviewComment
                ? 'rework'
                : step === 'Approved' || step === 'Published'
                  ? 'done'
                  : canEdit || reviewing || (isProducer && step === 'EditorApproved')
                    ? 'todo'
                    : 'waiting'
            }
          >
            {t(`translationEdition.step.${step}`)}
          </StatusText>
          {!canEdit && (
            <span className='text-xs font-medium text-studio-ink-muted'>
              {t('production.lettererDesk.viewOnly', 'Chỉ xem')}
            </span>
          )}
          {isProducer && step === 'EditorApproved' && (
            <Button
              variant='primary'
              size='sm'
              disabled={busy}
              data-testid='translation-approve-btn'
              onClick={() =>
                void runEditionAction(
                  () => chapterEditionService.approveEdition(chapterId, lang),
                  t('translationEdition.approvedToast'),
                )
              }
              leadingIcon={<CheckCircle2 aria-hidden='true' />}
            >
              {t('translationEdition.approveBtn')}
            </Button>
          )}
        </span>
      </header>
      {historyChapter?.id === chapterId && (
        <ChapterHistoryDrawer
          isOpen
          onClose={() => setHistoryChapter(null)}
          seriesId={seriesId}
          chapterId={chapterId}
          chapterNumber={historyChapter.chapterNumber}
          chapterTitle={historyChapter.title}
        />
      )}

      {(ws.edition.isSourceOutdated || (step === 'Draft' && ws.edition.lastReviewComment)) && (
        <div className='space-y-1 px-4 pt-2 text-xs'>
          {ws.edition.isSourceOutdated && (
            <Alert
              className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
              tone='warning'
            >
              {t('translationEdition.sourceOutdated')}
            </Alert>
          )}
          {step === 'Draft' && ws.edition.lastReviewComment && (
            <Alert
              className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
              tone='danger'
            >
              {t('translationEdition.lastReview', { comment: ws.edition.lastReviewComment })}
            </Alert>
          )}
        </div>
      )}

      {ws.pages.length === 0 || !page ? (
        <div className='p-8'>
          <EmptyState
            className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
            title={t('translationEdition.desk.noPages')}
          />
        </div>
      ) : (
        <div className='min-w-0 flex-1 md:grid md:min-h-0 md:grid-cols-[104px_minmax(0,1fr)_minmax(280px,30%)] xl:grid-cols-[144px_minmax(0,1fr)_380px]'>
          <nav
            aria-label={t('translationEdition.desk.pages')}
            className='flex overflow-x-auto border-b border-studio-line md:block md:overflow-y-auto md:border-r md:border-b-0'
          >
            {ws.pages.map((p, i) => {
              const done = p.elements.every((e) => e.text?.trim());
              const hasGlossaryMismatch = p.warnings.some((w) => w.code === GLOSSARY_MISMATCH);
              return (
                <button
                  key={p.pageId}
                  type='button'
                  aria-current={i === pageIdx ? 'page' : undefined}
                  onClick={() => {
                    setPageIdx(i);
                    setSelectedId(null);
                  }}
                  className={`focus-ring flex min-h-11 shrink-0 cursor-pointer items-center justify-between gap-1 border-b border-studio-line-soft px-3 py-2 text-xs font-semibold md:w-full ${i === pageIdx ? 'bg-studio-hover inset-ring-1 inset-ring-studio-ink' : 'hover:bg-studio-hover'}`}
                >
                  <StatusText
                    tone={done ? 'done' : canEdit && p.canEdit !== false ? 'todo' : 'waiting'}
                    className='text-studio-ink'
                  >
                    {t('translationEdition.desk.page', { n: p.pageNumber })}
                    {done && <span className='sr-only'>{t('common.status.completed')}</span>}
                  </StatusText>
                  {hasGlossaryMismatch && (
                    <TriangleAlert
                      className='h-3 w-3 text-studio-warning'
                      aria-label={t('translationEdition.desk.glossaryPageWarnAria')}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <section className='min-w-0 space-y-2 bg-studio-zone p-3 md:min-h-0 md:overflow-y-auto'>
            {canEdit && (
              <div className='flex flex-wrap items-center gap-2'>
                <Button
                  size='sm'
                  disabled={busy}
                  data-testid='translation-add-balloon'
                  onClick={() => void saveElement(null, {})}
                  leadingIcon={<Plus aria-hidden='true' />}
                >
                  {t('translationEdition.desk.addBalloon')}
                </Button>
                <label className='inline-flex min-h-10 items-center gap-1.5 text-xs text-studio-ink-muted'>
                  <input
                    type='checkbox'
                    checked={showOriginal}
                    onChange={(e) => setShowOriginal(e.target.checked)}
                  />
                  <Eye className='h-3.5 w-3.5' aria-hidden='true' />
                  {t('translationEdition.desk.showOriginal')}
                </label>
              </div>
            )}
            {reviewing || !canEdit ? (
              <div className='grid grid-cols-2 gap-2' data-testid='translation-side-by-side'>
                <PageStage
                  page={page}
                  artUrl={artUrls[page.pageId]}
                  balloons={page.sourceElements.map(toBalloon)}
                  activeLang={ws.originalLanguage}
                  label={formatContentLanguageName(ws.originalLanguage, uiLang)}
                />
                <PageStage
                  page={page}
                  artUrl={artUrls[page.pageId]}
                  balloons={page.elements.map(toBalloon)}
                  selectedId={selectedId}
                  glossaryWarningIds={currentPageGlossaryIds}
                  activeLang={lang}
                  onSelect={setSelectedId}
                  label={langName}
                />
              </div>
            ) : (
              <div className='mx-auto max-w-[760px]'>
                <PageStage
                  page={page}
                  artUrl={artUrls[page.pageId]}
                  balloons={page.elements.map((e) => ({
                    ...toBalloon(e),
                    text: drafts[e.elementId] ?? e.text,
                  }))}
                  ghost={showOriginal ? page.sourceElements.map(toBalloon) : []}
                  selectedId={selectedId}
                  glossaryWarningIds={currentPageGlossaryIds}
                  editable
                  onSelect={setSelectedId}
                  onCommitBox={(id, box) => {
                    const el = page.elements.find((e) => e.elementId === id);
                    if (el) void saveElement(el, { ...box, text: drafts[id] ?? el.text });
                  }}
                />
              </div>
            )}
          </section>

          <aside
            aria-label={t('translationEdition.desk.sheet')}
            className='min-w-0 border-t border-studio-line [overflow-wrap:anywhere] md:min-h-0 md:overflow-y-auto md:border-t-0 md:border-l'
            data-testid='translation-sheet'
          >
            <div className='sticky top-0 z-10 bg-studio-paper-pure'>
              <Tabs
                aria-label={t('translationEdition.desk.sheet')}
                idPrefix='translation-aside'
                className='gap-3 px-3 [&>button]:px-1 [&>button]:text-xs'
                value={asideTab}
                onChange={(id) => setAsideTab(id === 'glossary' ? 'glossary' : 'sheet')}
                items={[
                  {
                    id: 'sheet',
                    label: t('translationEdition.desk.sheet'),
                    testId: 'translation-aside-tab-sheet',
                  },
                  {
                    id: 'glossary',
                    label: t('translationEdition.desk.glossaryTab'),
                    testId: 'translation-aside-tab-glossary',
                  },
                ]}
              />
            </div>
            <div
              role='tabpanel'
              aria-labelledby={`translation-aside-tab-${asideTab}`}
              id={`translation-aside-panel-${asideTab}`}
              className={asideTab === 'glossary' ? 'p-3' : 'space-y-2'}
            >
              {asideTab === 'glossary' ? (
                <BibleGlossaryPanel
                  seriesId={seriesId}
                  fixedLang={lang}
                  originalLanguage={ws.originalLanguage}
                  canEdit={canEditGlossary}
                  compact
                  onShowToast={onShowToast}
                  onChanged={() => void load()}
                />
              ) : (
                <>
                  {glossaryWarnings.length > 0 && (
                    <Alert
                      className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                      tone='warning'
                      data-testid='glossary-mismatch-list'
                      title={t('translationEdition.desk.glossaryWarningsTitle', {
                        count: glossaryWarnings.length,
                      })}
                    >
                      <div className='max-h-36 space-y-1 overflow-y-auto'>
                        {glossaryWarnings.map((w) => (
                          <button
                            key={w.key}
                            type='button'
                            data-testid={`glossary-jump-${w.elementId}`}
                            onClick={() => jumpToBalloon(w.pageIdx, w.elementId)}
                            className='block w-full border border-studio-warning-line bg-studio-paper-pure px-2 py-1 text-left text-xs text-studio-warning hover:border-studio-warning-line hover:bg-studio-warning-soft cursor-pointer'
                          >
                            <span className='mr-1 font-semibold text-studio-warning'>
                              {t('translationEdition.desk.pageShort', { n: w.pageNumber })}
                            </span>
                            <span>{w.message}</span>
                          </button>
                        ))}
                      </div>
                    </Alert>
                  )}

                  <div className='bg-studio-paper-pure'>
                    <div className='flex items-center justify-between border-b border-studio-line-soft px-4 py-2.5 text-xs'>
                      <h3 className='font-extrabold uppercase tracking-wider text-studio-ink'>
                        {t(
                          'production.scriptTab.pageHeading',
                          { page: page.pageNumber },
                          `Trang ${page.pageNumber}`,
                        )}
                      </h3>
                      {page.elements.length > 0 && (
                        <span className='font-medium text-studio-ink-subtle'>
                          {page.elements.length} {t('translationEdition.desk.itemsCount', 'mục')}
                        </span>
                      )}
                    </div>

                    {page.elements.length === 0 ? (
                      <p className='px-4 py-6 text-xs text-studio-ink-subtle'>
                        {t('translationEdition.desk.emptyPage')}
                      </p>
                    ) : (
                      <div className='divide-y divide-studio-line-soft'>
                        {page.elements.map((el, elIdx) => {
                          const elWarnings = warningsFor(el.elementId);
                          const overflow = elWarnings.find(
                            (w) => w.code === TEXT_OVERFLOW && !w.acknowledged,
                          );
                          const glossaryList = elWarnings.filter(
                            (w) => w.code === GLOSSARY_MISMATCH,
                          );
                          const draft = drafts[el.elementId];
                          const value = draft ?? el.text ?? '';
                          const currentSource = el.sourceElementId
                            ? sourceById.get(el.sourceElementId)?.text
                            : null;
                          const typeUpper = (el.elementType || '').toUpperCase();
                          const isSfx = typeUpper.includes('SOUND') || typeUpper.includes('SFX');
                          const isNarration =
                            typeUpper.includes('NARRATION') || typeUpper.includes('CAPTION');
                          const isThought = typeUpper.includes('THOUGHT');
                          const kindLabel = isSfx
                            ? t('production.lettererScript.kind.sfx', 'SFX')
                            : isNarration
                              ? t('production.scriptTab.caption', 'Dẫn truyện')
                              : isThought
                                ? t('production.scriptTab.thought', 'Suy nghĩ')
                                : t('production.scriptTab.dialogue', 'Thoại');
                          const isSelected = selectedId === el.elementId;
                          return (
                            <div
                              key={el.elementId}
                              data-testid={`translation-row-${el.elementId}`}
                              onClick={() => setSelectedId(el.elementId)}
                              className={`space-y-1.5 px-4 py-3 cursor-pointer transition-colors border-l-2 ${
                                isSelected
                                  ? 'border-l-studio-accent bg-studio-accent-soft'
                                  : glossaryList.length > 0
                                    ? 'border-l-studio-warning bg-studio-warning-soft'
                                    : 'border-l-transparent hover:bg-studio-hover'
                              }`}
                            >
                              <div className='flex items-center gap-2 text-xs'>
                                <span className='font-mono text-xs font-bold text-studio-ink-subtle'>
                                  #{elIdx + 1}
                                </span>
                                <span
                                  className={`font-bold uppercase tracking-wide ${
                                    isSfx ? 'text-studio-accent-text' : 'text-studio-ink'
                                  }`}
                                >
                                  {kindLabel}
                                </span>
                              </div>

                              <div className='space-y-1 pl-0.5'>
                                <p className='text-[13px] text-studio-ink-muted whitespace-pre-wrap leading-relaxed'>
                                  {el.sourceText ?? t('translationEdition.desk.newBalloon')}
                                </p>
                                {el.isSourceChanged && (
                                  <p className='text-xs text-studio-warning'>
                                    {t('translationEdition.desk.sourceChanged', {
                                      text: currentSource ?? '—',
                                    })}
                                  </p>
                                )}
                                {canEdit ? (
                                  <textarea
                                    aria-label={t('translationEdition.desk.translationFor', {
                                      text: el.sourceText ?? '',
                                    })}
                                    value={value}
                                    rows={2}
                                    onChange={(e) =>
                                      setDrafts((d) => ({ ...d, [el.elementId]: e.target.value }))
                                    }
                                    onBlur={() => {
                                      if (draft !== undefined && draft !== (el.text ?? ''))
                                        void saveElement(el, { text: draft });
                                    }}
                                    className='w-full border border-studio-line-soft bg-studio-paper-pure p-2 text-sm'
                                  />
                                ) : (
                                  <p
                                    className={`text-[14px] font-semibold whitespace-pre-wrap leading-relaxed ${
                                      isSfx ? 'text-studio-accent-text' : 'text-studio-ink'
                                    }`}
                                  >
                                    {value || (
                                      <span className='italic font-normal text-studio-ink-subtle'>
                                        {t(
                                          'production.lettererTranslate.untranslatedMark',
                                          'Chưa dịch',
                                        )}
                                      </span>
                                    )}
                                  </p>
                                )}
                              </div>

                              {glossaryList.length > 0 && (
                                <Alert
                                  className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                                  tone='warning'
                                  data-testid={`glossary-warning-${el.elementId}`}
                                >
                                  {glossaryList.map((w, idx) => (
                                    <button
                                      key={`${el.elementId}-gm-${idx}`}
                                      type='button'
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        jumpToBalloon(pageIdx, el.elementId);
                                      }}
                                      className='block w-full text-left hover:underline cursor-pointer'
                                    >
                                      {w.message}
                                    </button>
                                  ))}
                                </Alert>
                              )}
                              {overflow && (
                                <div className='space-y-1 bg-studio-warning-soft p-2 text-xs text-studio-warning'>
                                  <p className='flex items-start gap-1'>
                                    <TriangleAlert
                                      className='mt-0.5 h-3.5 w-3.5 shrink-0'
                                      aria-hidden='true'
                                    />
                                    {overflow.message}
                                  </p>
                                  {canEdit && (
                                    <div className='flex gap-1'>
                                      <input
                                        aria-label={t('translationEdition.desk.ackReason')}
                                        placeholder={t('translationEdition.desk.ackReason')}
                                        value={ackDrafts[el.elementId] ?? ''}
                                        onChange={(e) =>
                                          setAckDrafts((d) => ({
                                            ...d,
                                            [el.elementId]: e.target.value,
                                          }))
                                        }
                                        className='min-w-0 flex-1 border border-studio-warning-line bg-studio-paper-pure px-2 py-1'
                                      />
                                      <Button
                                        size='sm'
                                        variant='secondary'
                                        disabled={busy || !ackDrafts[el.elementId]?.trim()}
                                        onClick={() =>
                                          void saveElement(el, {
                                            overflowAckReason: ackDrafts[el.elementId].trim(),
                                          })
                                        }
                                      >
                                        {t('translationEdition.desk.ack')}
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              )}
                              {canEdit && (
                                <div className='flex items-center gap-1'>
                                  {autoTranslate && el.sourceText && (
                                    <Button
                                      size='sm'
                                      variant='ghost'
                                      onClick={() => void machineTranslate(el)}
                                      leadingIcon={<Languages aria-hidden='true' />}
                                    >
                                      {t('translationEdition.desk.machineTranslate')}
                                    </Button>
                                  )}
                                  <Button
                                    size='sm'
                                    variant='ghost'
                                    className='ml-auto'
                                    disabled={busy}
                                    aria-label={t('translationEdition.desk.remove')}
                                    onClick={() => void removeElement(el)}
                                    leadingIcon={<Trash2 aria-hidden='true' />}
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {canEdit && page.untranslatedSourceElementIds.length > 0 && (
                    <div className='space-y-1 border border-dashed border-studio-line p-2.5 text-xs'>
                      <p className='font-semibold text-studio-ink-muted'>
                        {t('translationEdition.desk.uncovered')}
                      </p>
                      {page.untranslatedSourceElementIds.map((id) => {
                        const src = sourceById.get(id);
                        if (!src) return null;
                        return (
                          <button
                            key={id}
                            type='button'
                            onClick={() =>
                              void saveElement(null, {
                                elementType: src.elementType,
                                x: src.x,
                                y: src.y,
                                width: src.width,
                                height: src.height,
                                rotation: src.rotation,
                                zIndex: src.zIndex,
                                style: src.style ?? null,
                              })
                            }
                            className='block w-full truncate border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-left hover:border-studio-accent-border cursor-pointer'
                          >
                            + {src.text}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {reviewing && (
                    <Alert
                      className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
                      tone='info'
                      data-testid='translation-review-box'
                      action={
                        // IMP-4.3 / IMP-8.5: duyệt và yêu cầu sửa đều làm theo từng trang ở màn thẩm định bản dịch
                        <Button
                          size='sm'
                          variant='primary'
                          disabled={busy}
                          data-testid='translation-review-open'
                          onClick={() =>
                            navigate(
                              buildEditorTranslationReviewUrl(
                                workspaceId,
                                seriesId,
                                chapterId,
                                lang,
                              ),
                            )
                          }
                        >
                          {t('translationEdition.desk.reviewByPage')}
                        </Button>
                      }
                    >
                      {t('translationEdition.desk.reviewByPageHint')}
                    </Alert>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};

export default TranslationDeskView;
