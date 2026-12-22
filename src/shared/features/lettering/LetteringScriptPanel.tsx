import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Globe,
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
import { BALLOON_TYPE_LABELS, isOnScriptPage, suggestBalloonType } from './letteringScript';
import type { BalloonType } from './useLetteringBalloons';
import type { ScriptLineItem } from './types';
import { useTranslation } from '@/lib/i18n';

import type { ChapterPanelRef } from './types';
import { Spinner } from '@/shared/ui';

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
  /** `false` khi khung chứa đã tự cuộn (Letterer Desk), tránh hai thanh cuộn lồng nhau. */
  scrollable?: boolean;
  /** Bộ chọn ngôn ngữ đang soạn (đặt ở đầu cột, không đè lên trang). */
  headerSlot?: React.ReactNode;
  /**
   * Bàn chữ (L09): bấm dòng chọn bóng đã đặt, Enter mở Thuộc tính, nút "Đặt"/"Gỡ" ở cuối dòng.
   * Không truyền thì bấm dòng là đặt bóng như bàn vẽ.
   */
  onRemoveElement?: (elementId: string) => void;
  onOpenLine?: () => void;
  strictPageScope?: boolean;
}

/**
 * Cột trái của bàn Letter: "Script truyện" (dòng thoại của Writer, đánh số theo thứ tự kịch bản, kéo/bấm để đặt bóng)
 * và nút thêm bóng trống. Tối giản: chỉ tên + câu thoại, nhóm theo Trang/Khung; bóng chọn trên canvas.
 * BR-05: bóng tạo từ dòng giữ scriptLineId.
 */
export const LetteringScriptPanel: React.FC<LetteringScriptPanelProps> = ({
  scriptLines,
  activePageNumber,
  pageId,
  elements,
  selectedElementId,
  onAddElement,
  onUpdateElementTranslation,
  linkedScriptLineIds,
  activeLang,
  originalLang = 'vi',
  translationReadOnly = false,
  readOnly = false,
  scrollable = true,
  headerSlot,
  onRemoveElement,
  onOpenLine,
  onSelectElementId,
  strictPageScope = false,
}) => {
  const rowActions = Boolean(onRemoveElement);
  const [scope, setScope] = useState<'page' | 'chapter'>('page');
  const [linkFilter, setLinkFilter] = useState<'all' | 'unlinked' | 'linked'>('all');

  // Trạng thái dịch hội thoại
  const { t } = useTranslation('production');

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
    if (strictPageScope && pageId) {
      return allLines.filter(({ line }) =>
        isOnScriptPage(line, { id: pageId, pageNumber: activePageNumber }),
      );
    }
    const hasPageAssignments = allLines.some((item) => item.line.pageNumber != null);
    if (!hasPageAssignments) return allLines;
    return allLines.filter(
      (item) =>
        item.line.pageNumber === activePageNumber ||
        elements.some((element) => element.scriptLineId === item.line.id),
    );
  }, [allLines, activePageNumber, elements, pageId, strictPageScope]);

  const hasPageNumbers = useMemo(() => allLines.some((x) => x.line.pageNumber != null), [allLines]);
  const effectiveScope = hasPageNumbers ? scope : 'chapter';
  const scopedLines = effectiveScope === 'chapter' ? allLines : lines;

  // Tiêu đề nhóm đơn giản: "Trang 1 · Khung 2"
  const getGroupLabel = (line: ScriptLineItem) => {
    if (line.pageNumber == null) return t('artist.letteringScript.noPage');
    const page = t('artist.letteringScript.pageSuffix', { page: line.pageNumber });
    return line.panelNumber != null
      ? `${page} · ${t('artist.letteringScript.panelSuffix', { n: line.panelNumber })}`
      : page;
  };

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
      className={`flex w-full flex-col gap-4 p-3 ${scrollable ? 'custom-scrollbar h-full overflow-y-auto' : ''}`}
    >
      {headerSlot}
      {/* ── Dòng thoại để đặt (tối giản: tên + câu thoại, nhóm theo trang/khung) ── */}
      <section
        aria-label={t('artist.letteringScript.title')}
        className='shrink-0 overflow-hidden rounded-xl border border-studio-line-soft bg-studio-paper-pure'
      >
        {/* Nút dịch toàn bộ thoại của trang (chỉ khi đang ở chế độ ngôn ngữ dịch) */}
        {isTranslating && (
          <div className='px-3 py-2 bg-studio-accent-soft/60 border-b border-studio-line-soft flex flex-col gap-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-xs text-studio-ink-muted font-medium'>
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
                className='inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-studio-accent hover:bg-studio-action-hover disabled:bg-studio-line-control disabled:text-studio-ink-subtle rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs'
              >
                {isBatchTranslating ? (
                  <>
                    <Spinner size='sm' tone='current' />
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
                className='text-xs text-studio-ink-subtle italic'
              >
                {unsupportedPairTooltip}
              </p>
            )}
            {batchFallbackWarning && (
              <p
                data-testid='lettering-batch-translate-fallback'
                className='text-xs text-studio-warning bg-studio-warning-soft p-1.5 rounded border border-studio-warning-line'
              >
                {batchFallbackWarning}
              </p>
            )}
            {batchError && (
              <p
                data-testid='lettering-batch-translate-error'
                className='text-xs text-studio-danger bg-studio-danger-soft p-1.5 rounded border border-studio-danger/40'
              >
                {batchError}
              </p>
            )}
          </div>
        )}

        <div className='p-2 space-y-2'>
          <div className='flex items-center justify-between gap-2'>
            <div
              role='group'
              aria-label={t('artist.letteringScript.scopeAriaLabel')}
              className='flex p-0.5 rounded-lg bg-studio-hover'
            >
              {(
                [
                  ['page', t('artist.letteringScript.scopePage')],
                  ['chapter', t('artist.letteringScript.scopeChapter')],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type='button'
                  data-testid={`lettering-scope-${key}`}
                  aria-pressed={scope === key}
                  onClick={() => setScope(key)}
                  className={`px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    scope === key
                      ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                      : 'text-studio-ink-subtle hover:text-studio-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span
              data-testid='lettering-script-total'
              className='text-xs text-studio-ink-subtle whitespace-nowrap'
            >
              {t('artist.letteringScript.totalLines', { count: scopedLines.length })}
            </span>
          </div>
          <div
            role='group'
            aria-label={t('artist.letteringScript.filterAriaLabel')}
            className='grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-studio-hover'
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
                    ? 'bg-studio-paper-pure text-studio-ink shadow-2xs'
                    : 'text-studio-ink-subtle hover:text-studio-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <ul className='space-y-0.5' title={t('artist.letteringScript.hint')}>
            {visibleLines.length === 0 && (
              <li className='text-xs text-studio-ink-subtle italic px-2 py-3 text-center'>
                {t('artist.letteringScript.emptyLines')}
              </li>
            )}
            {visibleLines.map(({ line, type, text, number }, idx) => {
              const groupLabel = getGroupLabel(line);
              const showGroupHeader =
                idx === 0 || getGroupLabel(visibleLines[idx - 1].line) !== groupLabel;
              const linked = isLinked(line.id);
              const selected = selectedLineId === line.id;
              const isNarration = type === 'NARRATION_BOX';
              const targetElement = getTargetElementForLine(line.id);
              const hasTranslation = translations[line.id] !== undefined;

              return (
                <li key={line.id}>
                  {showGroupHeader && (
                    <p
                      data-testid={`lettering-group-${line.id}`}
                      className='px-2 pt-2 pb-1 text-xs font-semibold uppercase tracking-wide text-studio-ink-subtle'
                    >
                      {groupLabel}
                    </p>
                  )}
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
                      if (rowActions) {
                        if (targetElement) onSelectElementId?.(targetElement.elementId);
                        return;
                      }
                      if (readOnly) return;
                      onAddElement?.(type, line);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (rowActions) {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.keyCode === 229)
                          return;
                        e.preventDefault();
                        if (targetElement) {
                          onSelectElementId?.(targetElement.elementId);
                          onOpenLine?.();
                        }
                        return;
                      }
                      if (readOnly) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
                        e.preventDefault();
                        onAddElement?.(type, line);
                      }
                    }}
                    className={`flex items-start gap-2 px-2 py-1.5 rounded-lg transition-colors ${
                      rowActions
                        ? 'cursor-pointer'
                        : readOnly
                          ? 'cursor-default'
                          : 'cursor-grab active:cursor-grabbing'
                    } ${
                      selected
                        ? 'bg-studio-accent-soft ring-1 ring-studio-accent'
                        : readOnly
                          ? ''
                          : 'hover:bg-studio-hover'
                    }`}
                  >
                    <span
                      className='w-4 pt-px text-xs text-studio-ink-subtle text-right tabular-nums shrink-0'
                      aria-hidden='true'
                    >
                      {number}
                    </span>
                    <p className='min-w-0 flex-1 text-sm leading-snug text-studio-ink'>
                      {type === 'SOUND_EFFECT' ? (
                        // LTD-22: SFX không có người nói
                        <span
                          data-testid={`lettering-script-kind-${line.id}`}
                          className='mr-1 rounded border border-studio-line-soft px-1 text-xs font-semibold text-studio-ink-muted'
                        >
                          {BALLOON_TYPE_LABELS[type]}
                        </span>
                      ) : (
                        <>
                          <span className='font-semibold text-studio-ink'>
                            {isNarration
                              ? t('artist.letteringScript.narrationSpeaker')
                              : line.characterName || t('artist.letteringScript.characterFallback')}
                            {!isNarration &&
                            line.characterVariant &&
                            !/^(default|mặc định)$/i.test(line.characterVariant.trim())
                              ? ` (${line.characterVariant})`
                              : ''}
                            :
                          </span>{' '}
                          {type !== 'SPEECH_BALLOON' && type !== 'NARRATION_BOX' && (
                            <span
                              data-testid={`lettering-script-kind-${line.id}`}
                              className='text-xs text-studio-ink-subtle'
                            >
                              ({BALLOON_TYPE_LABELS[type]}){' '}
                            </span>
                          )}
                        </>
                      )}
                      {text}
                      {targetElement?.isStale && (
                        <span
                          data-testid={`lettering-script-stale-${line.id}`}
                          className='ml-1.5 inline-flex rounded-full border border-studio-warning-line bg-studio-warning-soft px-1.5 text-xs font-medium text-studio-warning'
                        >
                          {t('artist.letteringScript.staleChip')}
                        </span>
                      )}
                    </p>
                    {rowActions && targetElement && (
                      <button
                        type='button'
                        data-testid={`lettering-script-remove-${line.id}`}
                        disabled={readOnly}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveElement?.(targetElement.elementId);
                        }}
                        className='shrink-0 rounded-md border border-studio-line-soft bg-studio-paper-pure px-2 py-0.5 text-xs font-semibold text-studio-ink-muted hover:bg-studio-hover cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'
                      >
                        {t('artist.letteringScript.remove')}
                      </button>
                    )}
                    {rowActions && !linked && (
                      <button
                        type='button'
                        data-testid={`lettering-script-place-${line.id}`}
                        disabled={readOnly}
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddElement?.(type, line);
                        }}
                        className='shrink-0 rounded-md border border-studio-accent-border bg-studio-paper-pure px-2 py-0.5 text-xs font-semibold text-studio-accent-text hover:bg-studio-accent-soft cursor-pointer disabled:cursor-not-allowed disabled:opacity-50'
                      >
                        {t('artist.letteringScript.place')}
                      </button>
                    )}
                    {linked && !(rowActions && targetElement) && (
                      <CheckCircle2
                        data-testid={`lettering-script-linked-${line.id}`}
                        className='w-4 h-4 mt-0.5 text-studio-accent-text shrink-0'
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
                              isTranslatingLine[line.id] || !canAutoTranslate || translationReadOnly
                            }
                            title={!canAutoTranslate ? unsupportedPairTooltip : undefined}
                            className='inline-flex items-center gap-1.5 px-2 py-1 text-xs font-semibold text-studio-accent-text bg-studio-accent-soft hover:bg-studio-accent-soft border border-studio-accent-border rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
                          >
                            {isTranslatingLine[line.id] ? (
                              <>
                                <Spinner size='xs' tone='current' />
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
                              className='text-xs text-studio-warning bg-studio-warning-soft px-2 py-0.5 rounded border border-studio-warning-line font-medium'
                            >
                              {lineFallbackWarning[line.id]}
                            </span>
                          )}
                          {lineError[line.id] && (
                            <span
                              data-testid={`lettering-translate-error-${line.id}`}
                              className='text-xs text-studio-danger font-medium truncate'
                            >
                              {lineError[line.id]}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className='p-2 bg-studio-hover rounded-lg border border-studio-line-soft space-y-1.5'>
                          <div className='flex items-center justify-between text-xs text-studio-ink-subtle font-medium'>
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
                              className='hover:text-studio-ink text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'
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
                            className='w-full text-xs p-1.5 border border-studio-line rounded bg-studio-paper-pure text-studio-ink focus:outline-none focus:ring-1 focus:ring-studio-accent focus:border-studio-accent resize-none read-only:bg-studio-hover read-only:text-studio-ink-subtle'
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
                              className='inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-studio-accent hover:bg-studio-action-hover disabled:bg-studio-line-control disabled:text-studio-ink-subtle rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs'
                            >
                              {isApplyingLine[line.id] ? (
                                <>
                                  <Spinner size='xs' tone='current' />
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
                                className='text-xs text-studio-success font-medium flex items-center gap-0.5'
                              >
                                <CheckCircle2 className='w-3 h-3' />{' '}
                                {t('lettering.translate.applied')}
                              </span>
                            )}
                            {!targetElement && (
                              <span className='text-xs text-studio-warning italic'>
                                {t('lettering.translate.noBalloon')}
                              </span>
                            )}
                          </div>
                          {lineError[line.id] && (
                            <p
                              data-testid={`lettering-apply-error-${line.id}`}
                              className='text-xs text-studio-danger'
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
        </div>
      </section>

      <section className='space-y-2'>
        {isTranslating && (
          <p
            data-testid='lettering-missing-translations'
            className='px-1 text-xs font-semibold text-studio-warning'
          >
            {t('artist.letteringScript.missingTranslations', {
              lang: activeLang!.toUpperCase(),
              count: missingTranslations,
            })}
          </p>
        )}

        {/* Bóng không theo kịch bản (SFX, chữ tự do) */}
        <div className='pt-1'>
          <div className='px-1 pb-1.5 flex items-center justify-between gap-2'>
            <p className='text-xs font-semibold text-studio-ink-muted'>
              {t('artist.letteringScript.addEmptyBalloon')}
            </p>
            {readOnly && (
              <span className='text-xs text-studio-ink-subtle italic shrink-0'>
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
                className='flex flex-col items-center gap-0.5 py-1.5 rounded-lg border border-studio-line-soft bg-studio-paper-pure text-xs text-studio-ink-muted hover:border-studio-accent-border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-studio-line-soft'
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
