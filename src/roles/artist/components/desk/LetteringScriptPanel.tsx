import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Download,
  Globe,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { updateElementTranslation, type ElementSnapshotDto } from '@/services/element.service';
import {
  SUPPORTED_AUTO_TRANSLATE_LANGUAGES,
  isAutoTranslateSupportedPair,
  translateText,
} from '@/services/translation.service';
import { BALLOON_TYPE_LABELS, suggestBalloonType } from '../../utils/letteringScript';
import type { BalloonType } from '../../hooks/useLetteringBalloons';
import type { ScriptLineItem } from './ArtistCanvaSidebar';
import { SpeakerAvatar } from './SpeakerAvatar';
import { useTranslation } from '@/lib/i18n';

const Avatar: React.FC<{ line: ScriptLineItem; size?: number }> = ({ line, size = 40 }) => (
  <SpeakerAvatar
    name={line.characterName}
    color={line.characterColor}
    url={line.characterAvatarUrl}
    size={size}
    testId={`lettering-speaker-avatar-${line.id}`}
  />
);

const ELEMENT_ICONS: Record<
  string,
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>
> = {
  SPEECH_BALLOON: MessageSquare,
  THOUGHT_BALLOON: MessageCircle,
  NARRATION_BOX: BookOpen,
  SOUND_EFFECT: Volume2,
};

import type { ChapterPanelRef } from './ArtistScriptReader';

export interface LetteringScriptPanelProps {
  chapterTitle?: string;
  scriptLines: ScriptLineItem[];
  chapterPanels?: ChapterPanelRef[];
  activePageNumber: number;
  /** ID của trang đang mở. */
  pageId?: string;
  /** Bóng chữ của trang đang mở. */
  elements: ElementSnapshotDto[];
  selectedElementId: string | null;
  /** Bóng đang chờ server lưu: chưa được coi là đã liên kết. */
  pendingElementIds?: ReadonlySet<string>;
  onSelectElementId?: (id: string | null) => void;
  onAddElement?: (type: BalloonType, scriptLine?: ScriptLineItem) => void;
  /** Callback cập nhật bản dịch bóng thoại (fallback gọi updateElementTranslation). */
  onUpdateElementTranslation?: (
    pageId: string,
    elementId: string,
    lang: string,
    text: string,
  ) => Promise<void> | void;
  /** Dòng script đã có bóng trên toàn chương; thiếu thì chỉ xét trang hiện tại. */
  linkedScriptLineIds?: ReadonlySet<string>;
  activeLang?: string;
  originalLang?: string;
  /** Khóa thao tác dịch/đổ bản dịch khi ấn bản ngôn ngữ không ở trạng thái cho phép sửa (vd InReview/Approved/Published). */
  translationReadOnly?: boolean;
  /** Chế độ chỉ xem (không kéo/thêm bóng). */
  readOnly?: boolean;
  /** Bộ chọn ngôn ngữ đang soạn (đặt ở đầu cột, không đè lên trang). */
  headerSlot?: React.ReactNode;
}

/**
 * Cột trái của bàn Letter: "Script truyện" (dòng thoại của Writer, đánh số theo thứ tự kịch bản, kéo/bấm để đặt bóng)
 * và "Liên kết thoại trên trang" (bóng trên trang + trạng thái liên kết). BR-05: bóng tạo từ dòng giữ scriptLineId.
 */
export const LetteringScriptPanel: React.FC<LetteringScriptPanelProps> = ({
  scriptLines,
  chapterPanels,
  activePageNumber,
  pageId,
  elements,
  selectedElementId,
  pendingElementIds,
  onSelectElementId,
  onAddElement,
  onUpdateElementTranslation,
  linkedScriptLineIds,
  activeLang,
  originalLang = 'vi',
  translationReadOnly = false,
  readOnly = false,
  headerSlot,
}) => {
  const [scope, setScope] = useState<'page' | 'chapter'>('page');
  const [expanded, setExpanded] = useState(true);
  const [linkFilter, setLinkFilter] = useState<'all' | 'unlinked' | 'linked'>('all');
  const [showAllElements, setShowAllElements] = useState(false);
  const [showAllPanels, setShowAllPanels] = useState(false);

  // Trạng thái dịch hội thoại
  const { t } = useTranslation('production');

  // Thống kê số khung có thoại vs tổng số khung trên trang hiện tại
  const panelStats = useMemo(() => {
    const pagePanels = (chapterPanels || []).filter(
      (p) => typeof p.pageNumber === 'number' && p.pageNumber === activePageNumber,
    );
    const totalCount = pagePanels.length;
    const pageLines = scriptLines.filter((l) => l.pageNumber === activePageNumber);
    const letterableLines = pageLines.filter((l) => suggestBalloonType(l).letterable);
    const panelsWithDialogue = new Set(
      letterableLines
        .map((l) => l.panelNumber)
        .filter((n): n is number => typeof n === 'number' && n > 0),
    );
    const fallbackTotalPanels = new Set(
      pageLines
        .map((l) => l.panelNumber)
        .filter((n): n is number => typeof n === 'number' && n > 0),
    );
    const effectiveTotal = Math.max(totalCount, fallbackTotalPanels.size);
    return {
      withDialogue: panelsWithDialogue.size,
      total: effectiveTotal,
      emptyPanels: pagePanels.filter(
        (p) => p.panelNumber && !panelsWithDialogue.has(p.panelNumber),
      ),
    };
  }, [chapterPanels, activePageNumber, scriptLines]);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [isTranslatingLine, setIsTranslatingLine] = useState<Record<string, boolean>>({});
  const [lineError, setLineError] = useState<Record<string, string | null>>({});
  const [lineFallbackWarning, setLineFallbackWarning] = useState<Record<string, string | null>>({});
  const [isApplyingLine, setIsApplyingLine] = useState<Record<string, boolean>>({});
  const [applySuccessLine, setApplySuccessLine] = useState<Record<string, boolean>>({});
  const [isBatchTranslating, setIsBatchTranslating] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchFallbackWarning, setBatchFallbackWarning] = useState<string | null>(null);

  // Chỉ dòng có chữ để đặt (bỏ chỉ dẫn cảnh), đánh số theo thứ tự trong kịch bản
  const allLines = useMemo(
    () =>
      scriptLines
        .map((line) => ({ line, ...suggestBalloonType(line) }))
        .filter((x) => x.letterable)
        .map((x, i) => ({ ...x, number: i + 1 })),
    [scriptLines],
  );
  const lines = useMemo(() => {
    const hasPageAssignments = allLines.some((item) => item.line.pageNumber != null);
    if (!hasPageAssignments) return allLines;
    return allLines.filter(
      (item) =>
        item.line.pageNumber === activePageNumber ||
        elements.some((element) => element.scriptLineId === item.line.id),
    );
  }, [allLines, activePageNumber, elements]);
  const numberByLineId = useMemo(
    () => new Map(allLines.map((x) => [x.line.id, x.number])),
    [allLines],
  );
  const lineItemByLineId = useMemo(() => {
    const map = new Map<
      string,
      { line: ScriptLineItem; type: BalloonType; text: string; number?: number }
    >();
    for (const x of allLines) {
      map.set(x.line.id, x);
    }
    for (const line of scriptLines) {
      if (!map.has(line.id)) {
        const { type, text } = suggestBalloonType(line);
        map.set(line.id, { line, type, text });
      }
    }
    return map;
  }, [allLines, scriptLines]);

  const hasPageNumbers = useMemo(() => allLines.some((x) => x.line.pageNumber != null), [allLines]);
  const effectiveScope = hasPageNumbers ? scope : 'chapter';
  const scopedLines = effectiveScope === 'chapter' ? allLines : lines;

  const isLinked = (lineId: string) =>
    linkedScriptLineIds
      ? linkedScriptLineIds.has(lineId)
      : elements.some((el) => el.scriptLineId === lineId);

  const visibleLines = scopedLines.filter((x) =>
    linkFilter === 'all'
      ? true
      : linkFilter === 'linked'
        ? isLinked(x.line.id)
        : !isLinked(x.line.id),
  );

  const selectedLineId =
    elements.find((el) => el.elementId === selectedElementId)?.scriptLineId ?? null;

  useEffect(() => {
    if (!selectedLineId) return;
    document
      .querySelector(`[data-testid="lettering-script-line-${selectedLineId}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [selectedLineId]);

  const isTranslating = !!activeLang && activeLang.toLowerCase() !== originalLang.toLowerCase();
  const canAutoTranslate = useMemo(() => {
    if (typeof isAutoTranslateSupportedPair === 'function') {
      return isAutoTranslateSupportedPair(originalLang, activeLang);
    }
    const supported = new Set<string>(SUPPORTED_AUTO_TRANSLATE_LANGUAGES ?? ['en', 'vi']);
    const src = (originalLang || '').trim().toLowerCase();
    const tgt = (activeLang || '').trim().toLowerCase();
    return supported.has(src) && supported.has(tgt) && src !== tgt;
  }, [originalLang, activeLang]);
  const unsupportedPairTooltip = t(
    'lettering.translate.unsupportedPairTooltip',
    'Dịch tự động chỉ hỗ trợ Anh ↔ Việt',
  );
  const fallbackWarningMessage = t(
    'lettering.translate.fallbackWarning',
    'Dịch vụ dịch chưa sẵn sàng — chưa dịch được, hãy thử lại sau',
  );
  const missingTranslations = isTranslating
    ? elements.filter((el) => !el.texts?.[activeLang!]?.trim()).length
    : 0;

  const shownElements = showAllElements ? elements : elements.slice(0, 4);

  // Các dòng có thể dịch thuộc trang hiện tại
  const currentPageLines = lines;

  // Tìm bóng thoại tương ứng cho 1 dòng kịch bản (chỉ lấy bóng liên kết dòng đó)
  const getTargetElementForLine = (lineId: string): ElementSnapshotDto | null => {
    return elements.find((el) => el.scriptLineId === lineId) || null;
  };

  // Dịch 1 dòng kịch bản
  const handleTranslateLine = async (lineId: string, textToTranslate: string) => {
    if (
      !activeLang ||
      !originalLang ||
      !textToTranslate.trim() ||
      !canAutoTranslate ||
      translationReadOnly
    )
      return;
    setIsTranslatingLine((prev) => ({ ...prev, [lineId]: true }));
    setLineError((prev) => ({ ...prev, [lineId]: null }));
    setLineFallbackWarning((prev) => ({ ...prev, [lineId]: null }));
    try {
      const raw = await translateText(textToTranslate, originalLang, activeLang);
      const result = typeof raw === 'string' ? { text: raw, isFallback: false } : raw;
      if (result.isFallback) {
        setLineFallbackWarning((prev) => ({ ...prev, [lineId]: fallbackWarningMessage }));
      } else {
        setTranslations((prev) => ({ ...prev, [lineId]: result.text }));
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        t('lettering.translate.error');
      setLineError((prev) => ({ ...prev, [lineId]: msg }));
    } finally {
      setIsTranslatingLine((prev) => ({ ...prev, [lineId]: false }));
    }
  };

  // Dịch toàn bộ thoại của trang hiện tại
  const handleBatchTranslatePage = async () => {
    if (
      !activeLang ||
      !originalLang ||
      currentPageLines.length === 0 ||
      !canAutoTranslate ||
      translationReadOnly
    )
      return;
    setIsBatchTranslating(true);
    setBatchError(null);
    setBatchFallbackWarning(null);

    try {
      const results = await Promise.all(
        currentPageLines.map(async ({ line, text }) => {
          try {
            const raw = await translateText(text, originalLang, activeLang);
            const res = typeof raw === 'string' ? { text: raw, isFallback: false } : raw;
            return { id: line.id, text: res.text, isFallback: res.isFallback, error: null };
          } catch (err: any) {
            const msg =
              err?.response?.data?.message ||
              err?.response?.data?.error ||
              err?.message ||
              t('lettering.translate.error');
            return { id: line.id, text: null, isFallback: false, error: msg };
          }
        }),
      );

      const nextTranslations = { ...translations };
      const nextErrors = { ...lineError };
      const nextFallbacks = { ...lineFallbackWarning };
      let hasFailure = false;
      let hasFallback = false;

      for (const r of results) {
        if (r.isFallback) {
          hasFallback = true;
          nextFallbacks[r.id] = null;
          nextErrors[r.id] = null;
        } else if (r.text != null) {
          nextTranslations[r.id] = r.text;
          nextErrors[r.id] = null;
          nextFallbacks[r.id] = null;
        } else {
          nextErrors[r.id] = r.error;
          hasFailure = true;
        }
      }

      setTranslations(nextTranslations);
      setLineError(nextErrors);
      setLineFallbackWarning(nextFallbacks);
      if (hasFallback) {
        setBatchFallbackWarning(fallbackWarningMessage);
      }
      if (hasFailure) {
        setBatchError(t('lettering.translate.batchPartial'));
      }
    } catch (err: any) {
      setBatchError(t('lettering.translate.batchFailed'));
    } finally {
      setIsBatchTranslating(false);
    }
  };

  // Đổ bản dịch vào bóng thoại
  const handleApplyTranslation = async (lineId: string) => {
    if (!activeLang || translationReadOnly) return;
    const targetElement = getTargetElementForLine(lineId);
    if (!targetElement) return;

    const translatedText = translations[lineId];
    if (translatedText === undefined) return;

    setIsApplyingLine((prev) => ({ ...prev, [lineId]: true }));
    setLineError((prev) => ({ ...prev, [lineId]: null }));
    setApplySuccessLine((prev) => ({ ...prev, [lineId]: false }));

    try {
      const targetPageId = pageId || '';
      if (onUpdateElementTranslation) {
        await onUpdateElementTranslation(
          targetPageId,
          targetElement.elementId,
          activeLang,
          translatedText,
        );
      } else {
        await updateElementTranslation(
          targetPageId,
          targetElement.elementId,
          activeLang,
          translatedText,
          targetElement.version,
        );
      }
      setApplySuccessLine((prev) => ({ ...prev, [lineId]: true }));
      setTimeout(() => {
        setApplySuccessLine((prev) => ({ ...prev, [lineId]: false }));
      }, 3000);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        err?.message ||
        t('lettering.translate.applyError');
      setLineError((prev) => ({ ...prev, [lineId]: msg }));
    } finally {
      setIsApplyingLine((prev) => ({ ...prev, [lineId]: false }));
    }
  };

  return (
    <div
      data-testid='canva-drawer-lettering'
      className='w-full h-full flex flex-col gap-4 p-3 overflow-y-auto custom-scrollbar bg-stone-50/60'
    >
      {headerSlot}
      {/* ── Script truyện ── */}
      <section className='rounded-xl border border-stone-200 bg-white shadow-2xs overflow-hidden shrink-0'>
        <header className='flex flex-col gap-2 p-3 border-b border-stone-100'>
          <div className='flex items-center justify-between gap-2 min-w-0'>
            <h3 className='text-sm font-bold text-stone-900 flex items-center gap-2 min-w-0 truncate'>
              <BookOpen className='w-4 h-4 text-stone-600 shrink-0' aria-hidden='true' />
              <span className='truncate'>
                {effectiveScope === 'page'
                  ? t('artist.letteringScript.pageTitle', { page: activePageNumber })
                  : t('artist.letteringScript.title')}
              </span>
            </h3>
            <span
              data-testid='lettering-script-total'
              className='px-2 py-0.5 rounded-full bg-stone-100 text-xs text-stone-600 shrink-0 whitespace-nowrap'
            >
              {t('artist.letteringScript.totalLines', { count: scopedLines.length })}
            </span>
          </div>
          <div
            role='group'
            aria-label={t('artist.letteringScript.scopeAriaLabel')}
            className='grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-stone-100'
          >
            <button
              type='button'
              data-testid='lettering-scope-page'
              aria-pressed={scope === 'page'}
              onClick={() => setScope('page')}
              className={`py-1 text-center rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                scope === 'page'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              {t('artist.letteringScript.scopePage')}
            </button>
            <button
              type='button'
              data-testid='lettering-scope-chapter'
              aria-pressed={scope === 'chapter'}
              onClick={() => setScope('chapter')}
              className={`py-1 text-center rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                scope === 'chapter'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
            >
              {t('artist.letteringScript.scopeChapter')}
            </button>
          </div>
        </header>

        {/* Nút dịch toàn bộ thoại của trang (chỉ khi đang ở chế độ ngôn ngữ dịch) */}
        {isTranslating && (
          <div className='px-3 py-2 bg-orange-50/60 border-b border-stone-100 flex flex-col gap-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-xs text-stone-600 font-medium'>
                {t('lettering.translate.pageLabel', {
                  page: activePageNumber,
                  from: originalLang.toUpperCase(),
                  to: activeLang!.toUpperCase(),
                })}
              </span>
              <button
                type='button'
                data-testid='lettering-batch-translate-page'
                onClick={handleBatchTranslatePage}
                disabled={
                  isBatchTranslating ||
                  currentPageLines.length === 0 ||
                  !canAutoTranslate ||
                  translationReadOnly
                }
                title={!canAutoTranslate ? unsupportedPairTooltip : undefined}
                className='inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 disabled:text-stone-500 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs'
              >
                {isBatchTranslating ? (
                  <>
                    <Loader2 className='w-3.5 h-3.5 animate-spin' aria-hidden='true' />
                    <span>{t('lettering.translate.translating')}</span>
                  </>
                ) : (
                  <>
                    <Globe className='w-3.5 h-3.5' aria-hidden='true' />
                    <span>{t('lettering.translate.batch')}</span>
                  </>
                )}
              </button>
            </div>
            {!canAutoTranslate && (
              <p
                data-testid='lettering-auto-translate-unsupported'
                className='text-xs text-stone-500 italic'
              >
                {unsupportedPairTooltip}
              </p>
            )}
            {batchFallbackWarning && (
              <p
                data-testid='lettering-batch-translate-fallback'
                className='text-xs text-amber-800 bg-amber-50 p-1.5 rounded border border-amber-200'
              >
                {batchFallbackWarning}
              </p>
            )}
            {batchError && (
              <p
                data-testid='lettering-batch-translate-error'
                className='text-xs text-red-600 bg-red-50 p-1.5 rounded border border-red-200'
              >
                {batchError}
              </p>
            )}
          </div>
        )}

        <button
          type='button'
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className='w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer'
        >
          <ChevronDown
            className={`w-4 h-4 text-stone-500 transition-transform ${expanded ? '' : '-rotate-90'}`}
            aria-hidden='true'
          />
          <span className='truncate'>
            {effectiveScope === 'page'
              ? t('artist.letteringScript.pageSection', { page: activePageNumber })
              : t('artist.letteringScript.currentChapterFallback')}
          </span>
        </button>

        {expanded && (
          <div className='px-2 pb-2 space-y-2'>
            {panelStats.total > 0 && (
              <div className='flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-xs text-stone-500 px-1 pt-0.5'>
                <span className='font-medium whitespace-nowrap'>
                  {t('artist.letteringScript.dialoguePanelCount', {
                    count: panelStats.withDialogue,
                    total: panelStats.total,
                  })}
                </span>
                <button
                  type='button'
                  onClick={() => setShowAllPanels((prev) => !prev)}
                  className={`text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors hover:text-stone-900 ${
                    showAllPanels
                      ? 'text-orange-600 font-bold'
                      : 'text-stone-600'
                  }`}
                >
                  {showAllPanels
                    ? t('artist.letteringScript.hideNonDialogue')
                    : t('artist.letteringScript.showNonDialogue')}
                </button>
              </div>
            )}
            <div
              role='group'
              aria-label={t('artist.letteringScript.filterAriaLabel')}
              className='grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-stone-100'
            >
              {(
                [
                  ['all', t('artist.letteringScript.filterAll')],
                  ['unlinked', t('artist.letteringScript.filterUnlinked')],
                  ['linked', t('artist.letteringScript.filterLinked')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type='button'
                  data-testid={`lettering-link-filter-${key}`}
                  aria-pressed={linkFilter === key}
                  onClick={() => setLinkFilter(key)}
                  className={`py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    linkFilter === key
                      ? 'bg-white text-stone-900 shadow-2xs'
                      : 'text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <ul className='space-y-2' title={t('artist.letteringScript.hint')}>
              {visibleLines.length === 0 && (
                <li className='text-xs text-stone-500 italic px-2 py-3 text-center'>
                  {t('artist.letteringScript.emptyLines')}
                </li>
              )}
              {visibleLines.map(({ line, type, text, number }) => {
                const linked = isLinked(line.id);
                const selected = selectedLineId === line.id;
                const isNarration = type === 'NARRATION_BOX';
                const targetElement = getTargetElementForLine(line.id);
                const hasTranslation = translations[line.id] !== undefined;

                return (
                  <li key={line.id} className='space-y-1'>
                    <div
                      role='button'
                      tabIndex={readOnly ? -1 : 0}
                      draggable={!readOnly}
                      data-testid={`lettering-script-line-${line.id}`}
                      data-selected={selected || undefined}
                      onDragStart={
                        readOnly
                          ? undefined
                          : (e) => {
                              e.dataTransfer.setData(
                                'application/json',
                                JSON.stringify({ type, scriptLine: line }),
                              );
                              e.dataTransfer.setData('text/plain', text);
                              e.dataTransfer.effectAllowed = 'copy';
                            }
                      }
                      onClick={() => {
                        if (readOnly) return;
                        onAddElement?.(type, line);
                      }}
                      onKeyDown={(e) => {
                        if (readOnly) return;
                        if (e.key === 'Enter' || e.key === ' ') {
                          if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
                          e.preventDefault();
                          onAddElement?.(type, line);
                        }
                      }}
                      className={`flex items-center gap-2.5 p-2 rounded-xl border transition-colors ${
                        readOnly ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                      } ${
                        selected
                          ? 'border-orange-400 bg-orange-50 ring-1 ring-orange-400'
                          : readOnly
                            ? 'border-stone-200 bg-white'
                            : 'border-stone-200 bg-white hover:border-orange-300 hover:bg-orange-50/40'
                      }`}
                    >
                      <span className='w-6 h-6 rounded-full border border-stone-300 bg-white text-xs font-bold text-stone-700 flex items-center justify-center shrink-0'>
                        {number}
                      </span>
                      {isNarration ? (
                        <span className='w-10 h-10 rounded-full bg-stone-100 text-stone-500 flex items-center justify-center shrink-0'>
                          <BookOpen className='w-4 h-4' aria-hidden='true' />
                        </span>
                      ) : (
                        <Avatar line={line} />
                      )}
                      <div className='min-w-0 flex-1'>
                        <p
                          className='text-xs font-bold truncate flex items-center gap-1.5'
                          style={{ color: line.characterColor || '#C2410C' }}
                        >
                          <span
                            className='w-1.5 h-1.5 rounded-full shrink-0'
                            style={{ backgroundColor: line.characterColor || '#C2410C' }}
                            aria-hidden='true'
                          />
                          <span className='truncate'>
                            {isNarration
                              ? t('artist.letteringScript.narrationSpeaker')
                              : line.characterName || t('artist.letteringScript.characterFallback')}
                          </span>
                          {!isNarration && line.characterVariant && (
                            <span className='ml-1.5 shrink-0 rounded-full border border-violet-200 bg-violet-50 px-1.5 text-xs font-semibold text-violet-800'>
                              {line.characterVariant}
                            </span>
                          )}
                          <span
                            data-testid={`lettering-script-kind-${line.id}`}
                            className='ml-1.5 font-normal text-xs text-stone-400'
                          >
                            {BALLOON_TYPE_LABELS[type]} ·{' '}
                            {t('artist.letteringScript.pageSuffix', {
                              page: line.pageNumber ?? '?',
                            })}
                            {line.panelNumber != null &&
                              ` · ${t('artist.letteringScript.panelSuffix', {
                                n: line.panelNumber,
                              })}`}
                          </span>
                        </p>
                        <p className='text-sm text-stone-800 line-clamp-2'>{text}</p>
                      </div>
                      {type === 'SOUND_EFFECT' && (
                        <Volume2 className='w-4 h-4 text-stone-400 shrink-0' aria-hidden='true' />
                      )}
                      {linked && (
                        <CheckCircle2
                          data-testid={`lettering-script-linked-${line.id}`}
                          className='w-5 h-5 text-emerald-600 shrink-0'
                          aria-label={t('artist.letteringScript.linkedAriaLabel')}
                        />
                      )}
                    </div>

                    {/* Vùng dịch hội thoại khi activeLang !== originalLang */}
                    {isTranslating && (
                      <div className='pl-2 pr-1 pt-0.5 pb-1'>
                        {!hasTranslation ? (
                          <div className='flex flex-wrap items-center gap-2'>
                            <button
                              type='button'
                              data-testid={`lettering-translate-line-${line.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleTranslateLine(line.id, text);
                              }}
                              disabled={
                                isTranslatingLine[line.id] ||
                                !canAutoTranslate ||
                                translationReadOnly
                              }
                              title={!canAutoTranslate ? unsupportedPairTooltip : undefined}
                              className='inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                            >
                              {isTranslatingLine[line.id] ? (
                                <>
                                  <Loader2 className='w-3 h-3 animate-spin' aria-hidden='true' />
                                  <span>{t('lettering.translate.translating')}</span>
                                </>
                              ) : (
                                <>
                                  <Globe className='w-3 h-3' aria-hidden='true' />
                                  <span>{t('lettering.translate.translate')}</span>
                                </>
                              )}
                            </button>
                            {lineFallbackWarning[line.id] && (
                              <span
                                data-testid={`lettering-translate-fallback-${line.id}`}
                                className='text-xs text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 font-medium'
                              >
                                {lineFallbackWarning[line.id]}
                              </span>
                            )}
                            {lineError[line.id] && (
                              <span
                                data-testid={`lettering-translate-error-${line.id}`}
                                className='text-xs text-red-600 font-medium truncate'
                              >
                                {lineError[line.id]}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className='p-2 bg-stone-50 rounded-lg border border-stone-200 space-y-1.5'>
                            <div className='flex items-center justify-between text-xs text-stone-500 font-medium'>
                              <span>
                                {t('lettering.translate.translationLabel', {
                                  lang: activeLang!.toUpperCase(),
                                })}
                              </span>
                              <button
                                type='button'
                                data-testid={`lettering-retranslate-line-${line.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTranslateLine(line.id, text);
                                }}
                                disabled={
                                  isTranslatingLine[line.id] ||
                                  !canAutoTranslate ||
                                  translationReadOnly
                                }
                                className='hover:text-stone-800 text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                                title={
                                  !canAutoTranslate
                                    ? unsupportedPairTooltip
                                    : t('lettering.translate.retranslate')
                                }
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${isTranslatingLine[line.id] ? 'animate-spin' : ''}`}
                                />
                                <span>{t('lettering.translate.retranslate')}</span>
                              </button>
                            </div>
                            <textarea
                              data-testid={`lettering-preview-input-${line.id}`}
                              value={translations[line.id]}
                              readOnly={translationReadOnly}
                              onChange={(e) => {
                                if (translationReadOnly) return;
                                const val = e.target.value;
                                setTranslations((prev) => ({ ...prev, [line.id]: val }));
                              }}
                              rows={2}
                              className='w-full text-xs p-1.5 border border-stone-300 rounded bg-white text-stone-800 focus:outline-none focus:ring-1 focus:ring-orange-500 focus:border-orange-500 resize-none read-only:bg-stone-100 read-only:text-stone-500'
                              placeholder={t('lettering.translate.previewPlaceholder')}
                            />
                            <div className='flex items-center justify-between gap-2 pt-0.5'>
                              <button
                                type='button'
                                data-testid={`lettering-apply-line-${line.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleApplyTranslation(line.id);
                                }}
                                disabled={
                                  translationReadOnly || isApplyingLine[line.id] || !targetElement
                                }
                                title={
                                  !targetElement ? t('lettering.translate.needBalloon') : undefined
                                }
                                className='inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:bg-stone-300 disabled:text-stone-500 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs'
                              >
                                {isApplyingLine[line.id] ? (
                                  <>
                                    <Loader2 className='w-3 h-3 animate-spin' />
                                    <span>{t('lettering.translate.applying')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Download className='w-3 h-3' />
                                    <span>{t('lettering.translate.apply')}</span>
                                  </>
                                )}
                              </button>
                              {applySuccessLine[line.id] && (
                                <span
                                  data-testid={`lettering-apply-success-${line.id}`}
                                  className='text-xs text-emerald-600 font-medium flex items-center gap-0.5'
                                >
                                  <CheckCircle2 className='w-3 h-3' />{' '}
                                  {t('lettering.translate.applied')}
                                </span>
                              )}
                              {!targetElement && (
                                <span className='text-xs text-amber-700 italic'>
                                  {t('lettering.translate.noBalloon')}
                                </span>
                              )}
                            </div>
                            {lineError[line.id] && (
                              <p
                                data-testid={`lettering-apply-error-${line.id}`}
                                className='text-xs text-red-600'
                              >
                                {lineError[line.id]}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {showAllPanels && panelStats.emptyPanels.length > 0 && (
              <div className='space-y-1.5 p-2 bg-stone-50 rounded-lg border border-dashed border-stone-200 mt-2'>
                <div className='text-xs font-bold uppercase tracking-wider text-stone-400'>
                  {t('artist.letteringScript.nonDialoguePanelsHeader')}
                </div>
                {panelStats.emptyPanels.map((p) => (
                  <div
                    key={p.id}
                    className='text-xs text-stone-500 italic flex items-center justify-between'
                  >
                    <span>{t('artist.letteringScript.panelLabel', { n: p.panelNumber || 1 })}</span>
                    <span className='text-xs text-stone-400 truncate max-w-[140px]'>
                      {p.direction ? p.direction : t('artist.letteringScript.visualOnly')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ── Liên kết thoại trên trang ── */}
      <section className='space-y-2 shrink-0'>
        <div className='flex items-center justify-between gap-2 px-1 min-w-0'>
          <h3 className='text-sm font-bold text-stone-900 flex items-center gap-2 min-w-0 truncate'>
            <Link2 className='w-4 h-4 text-stone-600 shrink-0' aria-hidden='true' />
            <span className='truncate'>
              {t('artist.letteringScript.pageLinksTitle', { page: activePageNumber })}
            </span>
          </h3>
          {elements.length > 4 && (
            <button
              type='button'
              onClick={() => setShowAllElements((v) => !v)}
              className='text-xs font-semibold text-orange-600 hover:text-orange-700 cursor-pointer shrink-0 whitespace-nowrap'
            >
              {showAllElements
                ? t('artist.letteringScript.collapse')
                : t('artist.letteringScript.showAll')}
            </button>
          )}
        </div>

        {isTranslating && (
          <p
            data-testid='lettering-missing-translations'
            className='px-1 text-xs font-semibold text-amber-700'
          >
            {t('artist.letteringScript.missingTranslations', {
              lang: activeLang!.toUpperCase(),
              count: missingTranslations,
            })}
          </p>
        )}

        {elements.length === 0 ? (
          <p className='text-xs text-stone-500 italic rounded-lg bg-white border border-dashed border-stone-200 p-3 text-center'>
            {t('artist.letteringScript.noBalloons')}
          </p>
        ) : (
          <ul className='space-y-1.5'>
            {shownElements.map((el, idx) => {
              const lineNo = el.scriptLineId ? numberByLineId.get(el.scriptLineId) : undefined;
              const matchedLineItem = el.scriptLineId
                ? lineItemByLineId.get(el.scriptLineId)
                : undefined;
              const selected = el.elementId === selectedElementId;
              const pending = pendingElementIds?.has(el.elementId) ?? false;
              const ElementIcon = ELEMENT_ICONS[el.elementType] || MessageSquare;
              const balloonTypeLabel = BALLOON_TYPE_LABELS[el.elementType] || el.elementType;
              const charName = matchedLineItem
                ? matchedLineItem.line.characterName ||
                  (matchedLineItem.type === 'NARRATION_BOX'
                    ? t('artist.letteringScript.narrationSpeaker')
                    : t('artist.letteringScript.characterFallback'))
                : undefined;
              const lineSnippet = matchedLineItem
                ? matchedLineItem.text || matchedLineItem.line.dialogueText || ''
                : undefined;

              return (
                <li key={el.elementId}>
                  <button
                    type='button'
                    data-testid={`lettering-item-${el.elementId}`}
                    onClick={() => onSelectElementId?.(el.elementId)}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                      selected
                        ? 'border-orange-400 bg-orange-50'
                        : 'border-stone-200 bg-white hover:border-stone-300'
                    }`}
                  >
                    <span className='w-8 h-8 rounded-lg border border-stone-200 bg-stone-50 flex items-center justify-center shrink-0 text-stone-600'>
                      <ElementIcon className='w-4 h-4' aria-hidden='true' />
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span className='flex items-center gap-1.5 text-xs font-bold text-stone-900 min-w-0'>
                        <span className='truncate'>
                          {t('artist.letteringScript.balloonTitle', {
                            order: el.readingOrder ?? idx + 1,
                          })}
                        </span>
                        <span className='font-normal text-stone-500 shrink-0'>
                          · {balloonTypeLabel}
                        </span>
                        {el.isStale && (
                          <span
                            data-testid='text-stale-badge'
                            className='px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-300 text-xs font-semibold shrink-0'
                          >
                            {t('artist.letteringProperty.staleBadge')}
                          </span>
                        )}
                      </span>
                      {pending ? (
                        <span
                          data-testid={`lettering-item-pending-${el.elementId}`}
                          className='block text-xs font-medium text-amber-700 truncate'
                        >
                          {t('artist.letteringScript.saving')}
                        </span>
                      ) : matchedLineItem ? (
                        <p className='text-xs text-stone-600 line-clamp-1 truncate'>
                          <span
                            className='font-semibold mr-1 shrink-0'
                            style={{ color: matchedLineItem.line.characterColor || '#C2410C' }}
                          >
                            {charName}:
                          </span>
                          <span>{lineSnippet}</span>
                        </p>
                      ) : el.scriptLineId ? (
                        <span className='block text-xs text-emerald-700 truncate'>
                          {t('artist.letteringScript.linkedToLine', { line: lineNo ?? '?' })}
                        </span>
                      ) : (
                        <span className='block text-xs font-medium text-amber-700 truncate'>
                          {t('artist.letteringScript.unlinked')}
                        </span>
                      )}
                    </span>
                    {pending ? (
                      <Loader2
                        className='w-5 h-5 text-amber-600 animate-spin shrink-0'
                        aria-hidden='true'
                      />
                    ) : el.scriptLineId ? (
                      <CheckCircle2
                        className='w-5 h-5 text-emerald-600 shrink-0'
                        aria-hidden='true'
                      />
                    ) : (
                      <CircleAlert className='w-5 h-5 text-amber-500 shrink-0' aria-hidden='true' />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Bóng không theo kịch bản (SFX, chữ tự do) */}
        <div className='pt-1'>
          <div className='px-1 pb-1.5 flex items-center justify-between gap-2'>
            <p className='text-xs font-semibold text-stone-600'>
              {t('artist.letteringScript.addEmptyBalloon')}
            </p>
            {readOnly && (
              <span className='text-xs text-stone-400 italic shrink-0'>
                {t('artist.letteringScript.readOnlyNotice')}
              </span>
            )}
          </div>
          <div className='grid grid-cols-4 gap-1.5'>
            {(
              [
                ['SPEECH_BALLOON', MessageSquare, 'lettering-drag-speech'],
                ['THOUGHT_BALLOON', MessageCircle, 'lettering-drag-thought'],
                ['NARRATION_BOX', BookOpen, 'lettering-drag-narration'],
                ['SOUND_EFFECT', Volume2, 'lettering-drag-sfx'],
              ] as const
            ).map(([type, Icon, testId]) => (
              <button
                key={type}
                type='button'
                disabled={readOnly}
                draggable={!readOnly}
                data-testid={testId}
                title={readOnly ? t('artist.letteringScript.readOnlyNotice') : undefined}
                onDragStart={
                  readOnly
                    ? undefined
                    : (e) => {
                        e.dataTransfer.setData('application/json', JSON.stringify({ type }));
                        e.dataTransfer.effectAllowed = 'copy';
                      }
                }
                onClick={() => {
                  if (readOnly) return;
                  onAddElement?.(type);
                }}
                className='flex flex-col items-center gap-0.5 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-700 hover:border-orange-400 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-stone-200'
              >
                <Icon className='w-4 h-4' aria-hidden='true' />
                {BALLOON_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
