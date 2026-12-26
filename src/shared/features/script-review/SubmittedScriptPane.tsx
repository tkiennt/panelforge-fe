import { useThemeColors } from '@/shared/lib/themeColors';
// src/shared/features/script-review/SubmittedScriptPane.tsx
/**
 * Bản kịch bản Writer đã gửi duyệt (push), theo Trang -> Khung -> dòng.
 * Hiển thị theo đúng định dạng trang giấy và logic tô màu/biến thể nhân vật của Writer (`ScreenplayFlowEditor`).
 * Editor đọc đúng ảnh chụp này; góp ý neo theo Id dòng.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ScriptVersionRow, ScriptCommentDto } from '@/services/chapter.service';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import { isAiFinding } from '@/shared/features/script-review/reviewModel';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';
import { ScriptCommentComposer } from '@/shared/features/script-review/ScriptCommentCard';
import { renderQuotedHighlight } from '@/shared/features/script-review/renderQuotedHighlight';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { getCharacterStatusTone, BIBLE_STATUS_STYLES } from '@/shared/lib/bibleColoring';
import { Button, EmptyState, Pressable } from '@/shared/ui';

type RowWithLegacySpeaker = ScriptVersionRow & { character?: string | null };

function getRawSpeaker(row: ScriptVersionRow): string {
  const legacy = (row as RowWithLegacySpeaker).character;
  return (row.label || legacy || '').trim();
}

/** Chuẩn hoá tên nhân vật giống bàn viết của Writer: bỏ dấu `:` và nhãn biến thể `(...)` ở cuối. */
function normalizeSpeakerName(raw: string): string {
  return raw
    .replace(/:+$/, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim();
}

/**
 * Hiển thị nội dung lời thoại/dẫn truyện/SFX không lặp lại tiền tố ("GOKU: ...", "DẪN TRUYỆN: ...", "SFX: ...").
 */
function stripDuplicatePrefix(rendered: string, row: ScriptVersionRow): string {
  const rawBody = (row.text ?? '').trim();
  if (row.type === 'Dialogue' || row.type === 'Thought') {
    const speaker = getRawSpeaker(row);
    if (!speaker) return rendered;
    const escapedLabel = speaker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = rendered.replace(
      new RegExp(`^${escapedLabel}(?:\\s*\\([^)]*\\))?\\s*:\\s*`, 'i'),
      '',
    );
    const doubleStripped = stripped.replace(new RegExp(`^${escapedLabel}\\s*:\\s*`, 'i'), '');
    return doubleStripped || rawBody;
  }
  if (row.type === 'Narration') {
    const stripped = rawBody.replace(/^(?:DẪN TRUYỆN|CAPTION|NARRATION)\s*:\s*/i, '');
    return stripped || rawBody;
  }
  if (row.type === 'Sfx') {
    const stripped = rawBody.replace(/^SFX\s*:\s*/i, '');
    return stripped || rawBody;
  }
  return rendered;
}

/**
 * Tìm nhãn biến thể/era của nhân vật trong Khung hiện tại, theo đúng logic `ScriptLineBlockNode`:
 * ưu tiên `panelRow.castRevisions` (gắn trên khung), sau đó đối chiếu `cast.entities[].panelRevisions`.
 */
function resolvePanelEraLabel(
  cleanName: string,
  panelRow: ScriptVersionRow,
  cast?: ChapterCastDto | null,
  bibleEntries?: BibleEntryDto[] | null,
): string {
  if (!cleanName) return '';
  const norm = cleanName.toLowerCase();

  // 1. Tra cứu từ castRevisions gắn trực tiếp trên panelRow (nếu có)
  const rowCast = panelRow.castRevisions;
  if (rowCast && rowCast.length > 0) {
    for (const rev of rowCast) {
      const fromCast = cast?.entities?.find((e) => e.bibleEntryId === rev.entryId);
      const fromBible = bibleEntries?.find((b) => b.id === rev.entryId);
      const matchedName = (fromCast?.name || fromBible?.name || '').trim().toLowerCase();
      if (matchedName !== norm) continue;

      const avail = fromCast?.availableRevisions?.find((r) => r.revisionId === rev.revisionId);
      if (avail) {
        return avail.variantLabel || (avail.versionNumber ? `v${avail.versionNumber}` : '');
      }
      if (fromCast?.boundRevision?.revisionId === rev.revisionId) {
        return (
          fromCast.boundRevision.variantLabel ||
          (fromCast.boundRevision.versionNumber ? `v${fromCast.boundRevision.versionNumber}` : '')
        );
      }
    }
  }

  // 2. Tra cứu từ cast.entities[].panelRevisions theo panelId hoặc (page, panel)
  if (cast?.entities) {
    const entity = cast.entities.find((e) => e.name?.trim().toLowerCase() === norm);
    const panelRev = entity?.panelRevisions?.find(
      (pr) =>
        (panelRow.entityId && pr.panelId === panelRow.entityId) ||
        (pr.pageNumber === panelRow.page && pr.panelNumber === panelRow.panel),
    );
    if (panelRev) {
      return panelRev.variantLabel || (panelRev.versionNumber ? `v${panelRev.versionNumber}` : '');
    }
  }

  return '';
}

export interface LineMarks {
  comments: number;
  findings: ConsistencyFindingDto[];
}

export interface ComposerTarget {
  scriptLineId: string;
  quotedText: string;
  initialText?: string;
}

interface SubmittedScriptPaneProps {
  rows: ScriptVersionRow[];
  renderText: (row: ScriptVersionRow) => string;
  marks: Map<string, LineMarks>;
  comments?: ScriptCommentDto[];
  canComment: boolean;
  activeLineId: string | null;
  onSelectLine: (lineId: string) => void;
  composer: ComposerTarget | null;
  onStartComment: (target: ComposerTarget) => void;
  /** Truyền vào thì ô góp ý mở ngay dưới dòng; không truyền thì màn cha tự đặt ô góp ý. */
  onSaveComment?: (text: string) => void;
  onCancelComment?: () => void;
  writerName?: string | null;
  cast?: ChapterCastDto | null;
  bibleEntries?: BibleEntryDto[] | null;
  /** Bấm tên nhân vật (đã có trong Bible) để mở mục đó; không truyền thì tên chỉ để xem. */
  onSelectEntity?: (entryId: string) => void;
  /** `embedded`: màn cha đã có lề. */
  variant?: 'standalone' | 'embedded' | 'review';
}

const SPEAKER_COLOR: Record<string, string> = {
  approved_artwork: 'var(--studio-status-success)',
  defined_no_artwork: 'var(--studio-status-warning)',
  undefined_no_artwork: 'var(--studio-accent-text)',
};
// Một màu = một nghĩa: vàng = có góp ý, cam = phát hiện nhất quán.
const markerClass = (m: LineMarks | undefined) => {
  if (!m) return 'border-transparent';
  if (m.comments > 0) return 'border-studio-warning-line';
  if (m.findings.some((f) => isAiFinding(f.ruleCode))) return 'border-studio-line-control';
  if (m.findings.length > 0) return 'border-studio-accent-border';
  return 'border-transparent';
};

export const SubmittedScriptPane: React.FC<SubmittedScriptPaneProps> = ({
  rows,
  renderText,
  marks,
  comments,
  canComment,
  activeLineId,
  onSelectLine,
  composer,
  onStartComment,
  onSaveComment,
  onCancelComment,
  cast,
  bibleEntries,
  onSelectEntity,
  variant = 'standalone',
}) => {
  // Artwork status styles read their current colors while rendering.
  useThemeColors();
  const inReview = variant === 'review';
  const { t } = useTranslation('review');

  const pages = useMemo(() => [...new Set(rows.map((r) => r.page))].sort((a, b) => a - b), [rows]);
  const [pickedPage, setPickedPage] = useState<number | null>(null);
  // Chọn một dòng (từ thẻ góp ý hay mục kiểm tra) thì mở trang chứa dòng đó.
  const [seenLineId, setSeenLineId] = useState<string | null>(null);
  if (activeLineId !== seenLineId) {
    setSeenLineId(activeLineId);
    const target = activeLineId && rows.find((r) => rowLineId(r) === activeLineId);
    if (target) setPickedPage(target.page);
  }
  const page = pickedPage !== null && pages.includes(pickedPage) ? pickedPage : pages[0];
  const pageIndex = pages.indexOf(page);

  useEffect(() => {
    if (!activeLineId) return;
    const el = document.querySelector(`[data-line-id="${activeLineId}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activeLineId]);

  type ScriptBlock =
    | { kind: 'page'; row: ScriptVersionRow; panelCount: number }
    | { kind: 'panel'; row: ScriptVersionRow; lines: ScriptVersionRow[]; isFirstInPage: boolean };

  const blocks = React.useMemo(() => {
    const list: ScriptBlock[] = [];
    let currentPage: { kind: 'page'; row: ScriptVersionRow; panelCount: number } | null = null;
    let currentPanel: {
      kind: 'panel';
      row: ScriptVersionRow;
      lines: ScriptVersionRow[];
      isFirstInPage: boolean;
    } | null = null;

    for (const r of rows) {
      if (r.page !== page) continue;
      if (r.type === 'page') {
        currentPanel = null;
        currentPage = { kind: 'page', row: r, panelCount: 0 };
        list.push(currentPage);
      } else if (r.type === 'panel') {
        const isFirstInPage = !currentPage || currentPage.panelCount === 0;
        if (currentPage) currentPage.panelCount += 1;
        currentPanel = { kind: 'panel', row: r, lines: [], isFirstInPage };
        list.push(currentPanel);
      } else {
        if (currentPanel) {
          currentPanel.lines.push(r);
        } else {
          const isFirstInPage = !currentPage || currentPage.panelCount === 0;
          if (currentPage) currentPage.panelCount += 1;
          currentPanel = {
            kind: 'panel',
            row: {
              key: `panel:auto:${r.page}:${r.panel}`,
              type: 'panel',
              page: r.page,
              panel: r.panel,
              text: t('scriptReview.manuscript.panelCode', { page: r.page, panel: r.panel }),
            },
            lines: [r],
            isFirstInPage,
          };
          list.push(currentPanel);
        }
      }
    }
    return list;
  }, [rows, page, t]);

  if (rows.length === 0) {
    return (
      <EmptyState
        className='m-6'
        title={t('scriptReview.manuscript.emptyTitle')}
        description={t('scriptReview.manuscript.emptyBody')}
      />
    );
  }

  return (
    <div
      data-testid='submitted-script-sheet'
      className={cn('mx-auto w-full max-w-[740px] space-y-4', variant === 'standalone' && 'p-6')}
    >
      {pages.length > 1 && (
        <nav
          aria-label={t('scriptReview.manuscript.pageNav')}
          className='flex flex-wrap items-center justify-between gap-2'
        >
          <div className='flex gap-1.5'>
            <Button
              size='sm'
              variant='secondary'
              disabled={pageIndex <= 0}
              onClick={() => setPickedPage(pages[pageIndex - 1])}
            >
              <ChevronLeft className='size-4' aria-hidden='true' />
              {t('scriptReview.manuscript.prevPage')}
            </Button>
            <Button
              size='sm'
              variant='secondary'
              disabled={pageIndex >= pages.length - 1}
              onClick={() => setPickedPage(pages[pageIndex + 1])}
            >
              {t('scriptReview.manuscript.nextPage')}
              <ChevronRight className='size-4' aria-hidden='true' />
            </Button>
          </div>
          <div className='flex max-w-full gap-1 overflow-x-auto p-0.5'>
            {pages.map((n) => (
              <Pressable
                key={n}
                aria-label={t('production.scriptTab.pageHeading', { page: n })}
                aria-current={n === page ? 'page' : undefined}
                onClick={() => setPickedPage(n)}
                className={cn(
                  inReview
                    ? 'focus-ring min-w-10 min-h-10 shrink-0 border px-2 py-1 text-xs'
                    : 'min-w-8 shrink-0 rounded-full border px-2 py-1 font-mono text-xs',
                  n === page
                    ? inReview
                      ? 'border-studio-ink bg-studio-ink font-bold text-studio-paper-pure'
                      : 'border-studio-accent-border bg-studio-accent-soft font-bold text-studio-accent-text'
                    : 'border-studio-line bg-studio-raised text-studio-ink-muted hover:bg-studio-hover',
                )}
              >
                {t('scriptReview.manuscript.pageShort', { page: n })}
              </Pressable>
            ))}
          </div>
        </nav>
      )}
      <div
        className={cn(
          'text-sm leading-relaxed text-studio-ink sm:px-8',
          inReview ? 'py-2' : 'rounded-xl border border-studio-line bg-studio-raised px-6 py-6',
        )}
      >
        {blocks.map((block) => {
          if (block.kind === 'page') {
            return (
              <div key={block.row.key} className='flex items-baseline justify-between gap-2'>
                <h3 className='text-base font-bold text-studio-ink'>
                  {t(
                    'production.scriptTab.pageHeading',
                    { page: block.row.page },
                    `Trang ${block.row.page}`,
                  )}
                </h3>
                {block.panelCount > 0 && (
                  <span className='text-xs text-studio-ink-muted'>
                    {t(
                      'production.scriptTab.panelsCount',
                      { count: block.panelCount },
                      `${block.panelCount} khung`,
                    )}
                  </span>
                )}
              </div>
            );
          }

          const panelRow = block.row;
          const panelNote = panelRow.text?.trim();
          return (
            <div
              key={panelRow.key}
              className={
                block.isFirstInPage
                  ? 'mt-4 space-y-2'
                  : 'mt-6 space-y-2 border-t border-studio-line pt-5'
              }
            >
              <div>
                <h4
                  className={
                    inReview
                      ? 'text-sm font-bold text-studio-ink'
                      : 'font-mono text-xs font-bold uppercase text-studio-accent-text'
                  }
                >
                  {t('production.scriptTab.pageHeading', { page: panelRow.page })} ·{' '}
                  {t('production.lettererScript.panel', { n: panelRow.panel })}
                </h4>
                {panelNote && (
                  <p className='mt-2 break-words italic text-studio-ink-muted'>{panelNote}</p>
                )}
              </div>

              <div className='space-y-1.5'>
                {block.lines.map((row) => {
                  const lineId = rowLineId(row);
                  if (!lineId) return null;
                  const m = marks.get(lineId);
                  const text = renderText(row);
                  const isActive = activeLineId === lineId;
                  const isTarget = composer?.scriptLineId === lineId;
                  const isDialogue = row.type === 'Dialogue' || row.type === 'Thought';
                  const isNarration = row.type === 'Narration';
                  const isSfx = row.type === 'Sfx';
                  const lineComments = comments?.filter(
                    (c) =>
                      c.scriptLineId === lineId && (c.status === 'Open' || c.status === 'Reopened'),
                  );
                  const highlightedQuery =
                    (composer && composer.scriptLineId === lineId ? composer.quotedText : null) ||
                    lineComments?.[0]?.quotedText ||
                    null;

                  const rawSpeaker = isDialogue ? getRawSpeaker(row) : '';
                  const cleanName = isDialogue ? normalizeSpeakerName(rawSpeaker) : '';
                  const tone = cleanName
                    ? getCharacterStatusTone(cleanName, bibleEntries, cast)
                    : null;
                  const style = tone ? BIBLE_STATUS_STYLES[tone] : null;
                  const matchedEntry = cleanName
                    ? bibleEntries?.find(
                        (b) => b.name?.trim().toLowerCase() === cleanName.toLowerCase(),
                      )
                    : undefined;
                  const eraText = cleanName
                    ? resolvePanelEraLabel(cleanName, panelRow, cast, bibleEntries)
                    : '';
                  const ChipTag = onSelectEntity && matchedEntry ? 'button' : 'span';

                  return (
                    <div
                      key={row.key || lineId}
                      data-line-id={lineId}
                      className='scroll-mt-24 space-y-1.5'
                    >
                      <div
                        className={cn(
                          'group flex items-start gap-3 border border-l-2 border-transparent px-2 py-1.5',
                          !inReview && 'rounded-md',
                          markerClass(m),
                          isActive && 'border-studio-warning-line bg-studio-warning-soft',
                        )}
                      >
                        <div className='min-w-0 flex-1'>
                          {isDialogue ? (
                            <div className='grid grid-cols-1 items-baseline gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)]'>
                              <div className='min-w-0 sm:max-w-48'>
                                {cleanName && style && (
                                  <ChipTag
                                    {...(ChipTag === 'button'
                                      ? {
                                          type: 'button' as const,
                                          onClick: (e: React.MouseEvent) => {
                                            e.stopPropagation();
                                            if (matchedEntry) onSelectEntity?.(matchedEntry.id);
                                          },
                                        }
                                      : {})}
                                    style={
                                      inReview
                                        ? undefined
                                        : { color: SPEAKER_COLOR[tone ?? ''] ?? style.textColor }
                                    }
                                    className={`${inReview ? 'font-semibold text-studio-ink' : 'font-bold uppercase'} text-left break-words ${
                                      tone === 'crowd' ? 'opacity-85' : ''
                                    } ${
                                      ChipTag === 'button'
                                        ? 'cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent-border rounded-xs'
                                        : ''
                                    }`}
                                    title={`${cleanName}: ${style.label}`}
                                  >
                                    <span>{cleanName}</span>
                                    {eraText && (
                                      <span
                                        className={cn(
                                          'font-medium text-xs normal-case',
                                          inReview ? 'text-studio-ink' : 'text-studio-accent-text',
                                        )}
                                      >
                                        {' '}
                                        ({eraText})
                                      </span>
                                    )}
                                    {row.type === 'Thought' && (
                                      <span className='font-normal lowercase opacity-75'>
                                        {' '}
                                        ({t('scriptReview.manuscript.thoughtTag', 'nghĩ')})
                                      </span>
                                    )}
                                    :
                                  </ChipTag>
                                )}
                              </div>
                              <p className='text-studio-ink break-words'>
                                {renderQuotedHighlight(
                                  stripDuplicatePrefix(text, row),
                                  highlightedQuery,
                                )}
                              </p>
                            </div>
                          ) : isNarration ? (
                            <div className='grid grid-cols-1 items-baseline gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)]'>
                              <span className='font-bold uppercase text-studio-ink-muted'>
                                {t('production.lettererScript.kind.narration', 'Dẫn truyện')}:
                              </span>
                              <p className='text-studio-ink break-words'>
                                {renderQuotedHighlight(
                                  stripDuplicatePrefix(text, row),
                                  highlightedQuery,
                                )}
                              </p>
                            </div>
                          ) : isSfx ? (
                            <div className='grid grid-cols-1 items-baseline gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)]'>
                              <span
                                className={cn(
                                  'font-extrabold uppercase',
                                  inReview ? 'text-studio-ink' : 'text-studio-accent-text',
                                )}
                              >
                                {t('production.lettererScript.kind.sfx', 'SFX')}:
                              </span>
                              <span
                                className={cn(
                                  'font-bold break-words',
                                  inReview ? 'text-studio-ink' : 'text-studio-accent-text',
                                )}
                              >
                                {renderQuotedHighlight(
                                  stripDuplicatePrefix(text, row),
                                  highlightedQuery,
                                )}
                              </span>
                            </div>
                          ) : (
                            <p className='break-words italic text-studio-ink-muted'>
                              {renderQuotedHighlight(text, highlightedQuery)}
                            </p>
                          )}
                        </div>

                        <div className='flex shrink-0 items-center gap-1.5 '>
                          {(m?.comments ?? 0) > 0 && (
                            <span
                              className='inline-flex items-center gap-1 text-xs font-medium tabular-nums text-studio-ink-muted'
                              title={t('scriptReview.manuscript.noteCount', {
                                count: m!.comments,
                              })}
                            >
                              <MessageSquare
                                className={cn(
                                  'h-3 w-3',
                                  inReview ? 'text-studio-ink' : 'text-studio-accent-text',
                                )}
                                aria-hidden='true'
                              />
                              {m!.comments}
                            </span>
                          )}
                          {canComment && (
                            <Button
                              size='sm'
                              variant='secondary'
                              aria-pressed={isTarget}
                              onClick={() => {
                                onSelectLine(lineId);
                                const sel = window.getSelection()?.toString().trim();
                                const quote = sel && text.includes(sel) ? sel : text;
                                onStartComment({ scriptLineId: lineId, quotedText: quote });
                              }}
                              title={t('scriptReview.manuscript.commentLineTitle')}
                            >
                              {isTarget
                                ? t('scriptReview.manuscript.selected')
                                : t('scriptReview.manuscript.commentLine')}
                            </Button>
                          )}
                        </div>
                      </div>

                      {canComment && isTarget && onSaveComment && (
                        <div
                          className={
                            inReview
                              ? 'my-2 border-t border-studio-line-soft py-3'
                              : 'my-2 rounded-lg border border-studio-line bg-studio-zone p-3'
                          }
                        >
                          <ScriptCommentComposer
                            initialText={composer.initialText}
                            quotedText={composer.quotedText}
                            onSave={onSaveComment}
                            onCancel={onCancelComment}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
