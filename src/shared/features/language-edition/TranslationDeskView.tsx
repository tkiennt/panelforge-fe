import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Languages,
  Plus,
  Send,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button, EmptyState } from '@/shared/ui';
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
import { EDITION_STEP_TONE, editionStep } from './editionFlow';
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
        <figcaption className='flex items-center justify-between rounded-t-lg border border-b-0 border-studio-line-soft bg-studio-paper-warm px-3 py-1.5 text-xs font-bold text-studio-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100'>
          <span>{label}</span>
        </figcaption>
      )}
      <div
        ref={frameRef}
        data-testid='translation-page-stage'
        className={`relative w-full overflow-hidden border border-studio-line-soft bg-studio-paper-pure shadow-xs ${
          label ? 'rounded-b-lg' : 'rounded-lg'
        }`}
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
            className='absolute rounded-[40%] border border-dashed border-stone-400 bg-white/40'
            style={place(b)}
          />
        ))}
        {balloons.map((b) => {
          const box = drag?.id === b.id ? { ...b, ...drag.box } : b;
          const selected = selectedId === b.id;
          const hasGlossaryWarning = Boolean(glossaryWarningIds?.has(b.id));
          const interactive = Boolean(editable || onSelect);
          const ringClass = selected
            ? 'ring-[3px] ring-orange-500'
            : hasGlossaryWarning
              ? 'ring-2 ring-amber-400'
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
                  className='absolute -left-2 -top-2 z-20 flex h-5 min-w-5 items-center justify-center rounded-full bg-orange-600 px-1 text-[11px] font-bold text-white shadow-xs'
                >
                  {balloons.findIndex((item) => item.id === b.id) + 1}
                </span>
              )}
              {editable && selected && (
                <span
                  aria-hidden='true'
                  onPointerDown={(e) => startDrag(e, b, 'resize')}
                  className='absolute bottom-0 right-0 z-20 h-3 w-3 cursor-se-resize rounded-sm bg-orange-500'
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
  const [reviewComment, setReviewComment] = useState('');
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
        <EmptyState title={t('translationEdition.loadError')} description={error} />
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
      className='flex h-full min-h-0 flex-col bg-studio-paper-warm'
      data-testid='translation-desk'
    >
      <header className='flex flex-wrap items-center gap-3 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-2'>
        <Link
          to={backUrl}
          className='inline-flex items-center gap-1 text-xs font-semibold text-studio-ink-muted hover:text-studio-ink'
        >
          <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
          {t('translationEdition.desk.back')}
        </Link>
        <h1 className='text-sm font-bold text-studio-ink'>
          {t('translationEdition.desk.title', {
            from: ws.originalLanguage.toUpperCase(),
            to: lang.toUpperCase(),
          })}
        </h1>
        <Badge tone={EDITION_STEP_TONE[step]}>{t(`translationEdition.step.${step}`)}</Badge>
        <span className='text-xs text-studio-ink-muted' data-testid='translation-progress'>
          {t('translationEdition.desk.progress', { done: totals.filled, total: totals.balloons })}
        </span>
        {totals.overflow > 0 && (
          <Badge tone='warning'>
            {t('translationEdition.desk.overflowCount', { count: totals.overflow })}
          </Badge>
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
            className='inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer'
          >
            <TriangleAlert className='h-3 w-3 text-amber-600' aria-hidden='true' />
            {t('translationEdition.desk.glossaryCount', { count: glossaryWarnings.length })}
          </button>
        )}
        <span className='ml-auto flex flex-wrap items-center gap-2'>
          {!canEdit && (
            <span className='inline-flex items-center rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-studio-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200'>
              {t('production.lettererDesk.viewOnly', 'Chỉ xem')}
            </span>
          )}
          {isProducer && step === 'EditorApproved' && (
            <Button
              variant='success'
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

      {(ws.edition.isSourceOutdated || (step === 'Draft' && ws.edition.lastReviewComment)) && (
        <div className='space-y-1 px-4 pt-2 text-xs'>
          {ws.edition.isSourceOutdated && (
            <p className='rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-900'>
              {t('translationEdition.sourceOutdated')}
            </p>
          )}
          {step === 'Draft' && ws.edition.lastReviewComment && (
            <p className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-rose-900'>
              {t('translationEdition.lastReview', { comment: ws.edition.lastReviewComment })}
            </p>
          )}
        </div>
      )}

      {ws.pages.length === 0 || !page ? (
        <div className='p-8'>
          <EmptyState title={t('translationEdition.desk.noPages')} />
        </div>
      ) : (
        <div className='grid min-h-0 flex-1 grid-cols-[88px_minmax(0,1fr)_minmax(300px,380px)] gap-3 p-3'>
          <nav
            aria-label={t('translationEdition.desk.pages')}
            className='space-y-1 overflow-y-auto'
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
                  className={`flex w-full items-center justify-between rounded-lg border px-2 py-1.5 text-xs font-semibold cursor-pointer ${
                    i === pageIdx
                      ? 'border-orange-500 bg-studio-accent-soft text-orange-800'
                      : 'border-studio-line-soft bg-studio-paper-pure text-studio-ink-muted'
                  }`}
                >
                  {t('translationEdition.desk.page', { n: p.pageNumber })}
                  <span className='inline-flex items-center gap-1'>
                    {hasGlossaryMismatch && (
                      <TriangleAlert
                        className='h-3 w-3 text-amber-600'
                        aria-label={t('translationEdition.desk.glossaryPageWarnAria')}
                      />
                    )}
                    {done ? (
                      <CheckCircle2 className='h-3.5 w-3.5 text-emerald-600' aria-label='✓' />
                    ) : (
                      <span className='h-2 w-2 rounded-full bg-amber-500' aria-hidden='true' />
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          <section className='min-h-0 space-y-2 overflow-y-auto'>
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
                <label className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'>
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
              <div className='grid grid-cols-2 gap-3' data-testid='translation-side-by-side'>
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
            className='min-h-0 space-y-2 overflow-y-auto'
            data-testid='translation-sheet'
          >
            <div
              role='tablist'
              className='inline-flex w-full rounded-lg border border-studio-line-soft bg-studio-hover p-0.5 text-xs'
            >
              <button
                type='button'
                role='tab'
                aria-selected={asideTab === 'sheet'}
                data-testid='translation-aside-tab-sheet'
                onClick={() => setAsideTab('sheet')}
                className={`flex-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                  asideTab === 'sheet'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {t('translationEdition.desk.sheet')}
              </button>
              <button
                type='button'
                role='tab'
                aria-selected={asideTab === 'glossary'}
                data-testid='translation-aside-tab-glossary'
                onClick={() => setAsideTab('glossary')}
                className={`flex-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                  asideTab === 'glossary'
                    ? 'bg-studio-paper-pure text-studio-ink shadow-xs'
                    : 'text-studio-ink-muted hover:text-studio-ink'
                }`}
              >
                {t('translationEdition.desk.glossaryTab')}
              </button>
            </div>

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
                  <div
                    className='space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5'
                    data-testid='glossary-mismatch-list'
                  >
                    <p className='flex items-center gap-1 text-xs font-semibold text-amber-900'>
                      <TriangleAlert
                        className='h-3.5 w-3.5 shrink-0 text-amber-600'
                        aria-hidden='true'
                      />
                      {t('translationEdition.desk.glossaryWarningsTitle', {
                        count: glossaryWarnings.length,
                      })}
                    </p>
                    <div className='max-h-36 space-y-1 overflow-y-auto'>
                      {glossaryWarnings.map((w) => (
                        <button
                          key={w.key}
                          type='button'
                          data-testid={`glossary-jump-${w.elementId}`}
                          onClick={() => jumpToBalloon(w.pageIdx, w.elementId)}
                          className='block w-full rounded-lg border border-amber-200/80 bg-studio-paper-pure px-2 py-1 text-left text-xs text-amber-950 hover:border-amber-400 hover:bg-amber-50 cursor-pointer'
                        >
                          <span className='mr-1 font-semibold text-amber-800'>
                            {t('translationEdition.desk.pageShort', { n: w.pageNumber })}
                          </span>
                          <span>{w.message}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className='rounded-xl border border-stone-200/90 bg-white shadow-xs dark:border-stone-800 dark:bg-stone-900'>
                  <div className='flex items-center justify-between border-b border-stone-200 px-4 py-2.5 text-xs dark:border-stone-800'>
                    <h3 className='font-extrabold uppercase tracking-wider text-[#18181B] dark:text-stone-100'>
                      {t(
                        'production.scriptTab.pageHeading',
                        { page: page.pageNumber },
                        `Trang ${page.pageNumber}`,
                      )}
                    </h3>
                    <span className='font-medium text-stone-500 dark:text-stone-400'>
                      {page.elements.length} {t('translationEdition.desk.itemsCount', 'mục')}
                    </span>
                  </div>

                  {page.elements.length === 0 ? (
                    <p className='px-4 py-6 text-xs text-studio-ink-subtle'>
                      {t('translationEdition.desk.emptyPage')}
                    </p>
                  ) : (
                    <div className='divide-y divide-dashed divide-[#E7E5E4] dark:divide-stone-800'>
                      {page.elements.map((el, elIdx) => {
                        const elWarnings = warningsFor(el.elementId);
                        const overflow = elWarnings.find(
                          (w) => w.code === TEXT_OVERFLOW && !w.acknowledged,
                        );
                        const glossaryList = elWarnings.filter((w) => w.code === GLOSSARY_MISMATCH);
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
                                ? 'border-l-orange-500 bg-orange-50/40 dark:bg-orange-950/20'
                                : glossaryList.length > 0
                                  ? 'border-l-amber-400 bg-amber-50/20'
                                  : 'border-l-transparent hover:bg-stone-50/80 dark:hover:bg-stone-800/40'
                            }`}
                          >
                            <div className='flex items-center gap-2 text-xs'>
                              <span className='font-mono text-[11px] font-bold text-stone-400 dark:text-stone-500'>
                                #{elIdx + 1}
                              </span>
                              <span
                                className={`font-bold uppercase tracking-wide ${
                                  isSfx
                                    ? 'text-[#EA580C]'
                                    : 'text-stone-700 dark:text-stone-300'
                                }`}
                              >
                                {kindLabel}
                              </span>
                            </div>

                            <div className='space-y-1 pl-0.5'>
                              <p className='text-[13px] text-stone-600 dark:text-stone-400 whitespace-pre-wrap leading-relaxed'>
                                {el.sourceText ?? t('translationEdition.desk.newBalloon')}
                              </p>
                              {el.isSourceChanged && (
                                <p className='text-xs text-amber-800'>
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
                                  className='w-full rounded-lg border border-studio-line-soft bg-studio-paper-pure p-2 text-sm'
                                />
                              ) : (
                                <p
                                  className={`text-[14px] font-semibold whitespace-pre-wrap leading-relaxed ${
                                    isSfx
                                      ? 'text-[#EA580C] dark:text-orange-400'
                                      : 'text-blue-700 dark:text-blue-300'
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
                              <div
                                className='space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900'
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
                                    className='flex w-full items-start gap-1.5 text-left hover:underline cursor-pointer'
                                  >
                                    <TriangleAlert
                                      className='mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600'
                                      aria-hidden='true'
                                    />
                                    <span>{w.message}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                            {overflow && (
                              <div className='space-y-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-900'>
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
                                      className='min-w-0 flex-1 rounded border border-amber-300 bg-studio-paper-pure px-2 py-1'
                                    />
                                    <Button
                                      size='sm'
                                      variant='warning'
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
                  <div className='space-y-1 rounded-xl border border-dashed border-studio-line p-2.5 text-xs'>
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
                          className='block w-full truncate rounded border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-left hover:border-studio-accent-border cursor-pointer'
                        >
                          + {src.text}
                        </button>
                      );
                    })}
                  </div>
                )}

                {reviewing && (
                  <div
                    className='space-y-2 rounded-xl border border-blue-200 bg-blue-50/60 p-2.5'
                    data-testid='translation-review-box'
                  >
                    <textarea
                      aria-label={t('translationEdition.desk.reviewComment')}
                      placeholder={t('translationEdition.desk.reviewComment')}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      rows={3}
                      className='w-full rounded-lg border border-studio-line-soft p-2 text-sm'
                    />
                    <div className='flex gap-2'>
                      <Button
                        size='sm'
                        variant='success'
                        disabled={busy}
                        data-testid='translation-review-approve'
                        onClick={() =>
                          void runEditionAction(
                            () =>
                              chapterEditionService.reviewEdition(chapterId, lang, {
                                action: 'Approve',
                                comment: reviewComment.trim() || undefined,
                              }),
                            t('translationEdition.reviewApprovedToast'),
                          )
                        }
                      >
                        {t('translationEdition.desk.reviewApprove')}
                      </Button>
                      {/* IMP-8.5: yêu cầu sửa phải chỉ ra từng bóng, làm ở màn thẩm định bản dịch theo trang */}
                      <Button
                        size='sm'
                        variant='danger'
                        disabled={busy}
                        data-testid='translation-review-request-change'
                        onClick={() =>
                          navigate(
                            buildEditorTranslationReviewUrl(workspaceId, seriesId, chapterId, lang),
                          )
                        }
                      >
                        {t('translationEdition.desk.reviewPickBalloons')}
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};

export default TranslationDeskView;
