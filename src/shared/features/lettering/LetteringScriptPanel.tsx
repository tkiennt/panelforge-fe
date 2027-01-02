import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, MessageCircle, MessageSquare, Volume2 } from 'lucide-react';
import { type ElementSnapshotDto } from '@/services/element.service';
import { BALLOON_TYPE_LABELS, isOnScriptPage, suggestBalloonType } from './letteringScript';
import type { BalloonType } from './useLetteringBalloons';
import type { ScriptLineItem } from './types';
import { useTranslation } from '@/lib/i18n';

import type { ChapterPanelRef } from './types';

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
  /** Callback cập nhật bản dịch bóng thoại (giữ tương thích prop với caller). */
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
  linkedScriptLineIds,
  activeLang,
  originalLang = 'vi',
  readOnly = false,
  scrollable = true,
  headerSlot,
  strictPageScope = false,
}) => {
  const [scope, setScope] = useState<'page' | 'chapter'>('page');
  const [linkFilter, setLinkFilter] = useState<'all' | 'unlinked' | 'linked'>('all');

  const { t } = useTranslation('production');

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
  const missingTranslations = isTranslating
    ? elements.filter((el) => !el.texts?.[activeLang!]?.trim()).length
    : 0;

  // Tìm bóng thoại tương ứng cho 1 dòng kịch bản (chỉ lấy bóng liên kết dòng đó)
  const getTargetElementForLine = (lineId: string): ElementSnapshotDto | null => {
    return elements.find((el) => el.scriptLineId === lineId) || null;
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
                      if (readOnly) return;
                      onAddElement?.(type, line);
                    }}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (readOnly) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        if (e.nativeEvent?.isComposing || (e as any).keyCode === 229) return;
                        e.preventDefault();
                        onAddElement?.(type, line);
                      }
                    }}
                    className={`flex items-start gap-2 px-2 py-1.5 rounded-lg transition-colors ${
                      readOnly ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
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
                    {linked && (
                      <CheckCircle2
                        data-testid={`lettering-script-linked-${line.id}`}
                        className='w-4 h-4 mt-0.5 text-studio-accent-text shrink-0'
                        aria-label={t('artist.letteringScript.linkedAriaLabel')}
                      />
                    )}
                  </div>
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
