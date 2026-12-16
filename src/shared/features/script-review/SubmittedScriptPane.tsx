import { useThemeColors } from '@/shared/lib/themeColors';
// src/shared/features/script-review/SubmittedScriptPane.tsx
/**
 * Bản kịch bản Writer đã gửi duyệt (push), theo Trang -> Khung -> dòng.
 * Hiển thị theo đúng định dạng trang giấy và logic tô màu/biến thể nhân vật của Writer (`ScreenplayFlowEditor`).
 * Editor đọc đúng ảnh chụp này; góp ý neo theo Id dòng.
 */
import React, { useEffect } from 'react';
import { MessageSquare, MessageSquarePlus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ScriptVersionRow, ScriptCommentDto } from '@/services/chapter.service';
import type { ConsistencyFindingDto } from '@/types/pipeline';
import { isAiFinding } from '@/shared/features/script-review/reviewModel';
import { rowLineId } from '@/shared/features/script-versions/versionDiff';
import { ScriptCommentComposer } from '@/shared/features/script-review/ScriptCommentCard';
import { renderQuotedHighlight } from '@/shared/features/script-review/renderQuotedHighlight';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { getCharacterStatusTone, BIBLE_STATUS_STYLES } from '@/shared/lib/bibleColoring';
import { Badge, Button, EmptyState } from '@/shared/ui';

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
    const stripped = rendered.replace(/^(?:DẪN TRUYỆN|CAPTION|NARRATION)\s*:\s*/i, '');
    return stripped || rawBody;
  }
  if (row.type === 'Sfx') {
    const stripped = rendered.replace(/^SFX\s*:\s*/i, '');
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
  onSaveComment: (text: string) => void;
  onCancelComment: () => void;
  writerName?: string | null;
  cast?: ChapterCastDto | null;
  bibleEntries?: BibleEntryDto[] | null;
  /** Bấm tên nhân vật (đã có trong Bible) để mở mục đó; không truyền thì tên chỉ để xem. */
  onSelectEntity?: (entryId: string) => void;
  variant?: 'standalone' | 'embedded';
}

// Một màu = một nghĩa: cam = có góp ý, tím = phát hiện AI, hổ phách = phát hiện nhất quán khác
const markerClass = (m: LineMarks | undefined) => {
  if (!m) return 'border-transparent';
  if (m.comments > 0) return 'border-studio-accent-border';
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
  const { t } = useTranslation('review');

  useEffect(() => {
    if (!activeLineId) return;
    const el = document.querySelector(`[data-line-id="${activeLineId}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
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
  }, [rows, t]);

  if (rows.length === 0) {
    return (
      <EmptyState
        className='m-6'
        title={t('scriptReview.manuscript.emptyTitle')}
        description={t('scriptReview.manuscript.emptyBody')}
      />
    );
  }

  const sheetBody = (
    <div
      data-testid='submitted-script-sheet'
      style={{ fontFamily: "'Courier Prime', 'Courier New', ui-monospace, monospace" }}
      className={
        variant === 'embedded'
          ? 'rounded-b-xl bg-studio-raised px-6 sm:px-9 py-6 text-sm leading-[1.75rem] text-studio-ink'
          : 'text-sm leading-[1.75rem] text-studio-ink'
      }
    >
      {blocks.map((block, blockIdx) => {
        if (block.kind === 'page') {
          return (
            <div
              key={block.row.key}
              className={`flex items-baseline justify-between gap-2 ${
                blockIdx > 0 ? 'mt-12 pt-4 border-t-2 border-studio-line-card' : 'pt-1'
              }`}
            >
              <h3 className='font-extrabold text-base tracking-[0.05em] uppercase text-studio-ink'>
                {t(
                  'production.scriptTab.pageHeading',
                  { page: block.row.page },
                  `Trang ${block.row.page}`,
                )}
              </h3>
              {block.panelCount > 0 && (
                <span className='font-sans text-xs font-medium text-studio-ink-muted'>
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
                : 'mt-6 pt-4 border-t border-dashed border-studio-line-soft space-y-2'
            }
          >
            <div>
              <h4 className='font-extrabold text-sm tracking-[0.03em] uppercase text-studio-ink'>
                {t(
                  'production.lettererScript.panel',
                  { n: panelRow.panel },
                  `Khung ${panelRow.panel}`,
                )}
              </h4>
              {panelNote && <p className='mt-1 text-studio-ink break-words'>{panelNote}</p>}
            </div>

            <div className='space-y-1.5'>
              {block.lines.map((row) => {
                const lineId = rowLineId(row);
                if (!lineId) return null;
                const m = marks.get(lineId);
                const text = renderText(row);
                const isActive = activeLineId === lineId;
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
                      className={`group flex items-start gap-2.5 rounded-md px-2 py-1 transition-colors duration-150 border-l-2 ${markerClass(m)} ${
                        isActive
                          ? 'bg-studio-accent-soft/70 ring-1 ring-studio-accent-border'
                          : 'hover:bg-studio-hover/80'
                      }`}
                      onClick={() => onSelectLine(lineId)}
                    >
                      <div className='min-w-0 flex-1'>
                        {isDialogue ? (
                          <div className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-0.5 items-baseline'>
                            <div className='min-w-0'>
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
                                  style={{ color: style.textColor }}
                                  className={`font-bold uppercase text-left break-words ${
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
                                    <span className='font-medium text-xs normal-case text-studio-accent-text'>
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
                          <div className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'>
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
                          <div className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'>
                            <span className='font-extrabold uppercase text-studio-accent-text'>
                              {t('production.lettererScript.kind.sfx', 'SFX')}:
                            </span>
                            <span className='font-bold text-studio-accent-text break-words'>
                              {renderQuotedHighlight(
                                stripDuplicatePrefix(text, row),
                                highlightedQuery,
                              )}
                            </span>
                          </div>
                        ) : (
                          <p className='text-studio-ink break-words'>
                            {renderQuotedHighlight(text, highlightedQuery)}
                          </p>
                        )}
                      </div>

                      <div className='flex shrink-0 items-center gap-1.5 pt-0.5 font-sans'>
                        {(m?.comments ?? 0) > 0 && (
                          <Badge
                            tone='neutral'
                            size='sm'
                            title={t('scriptReview.manuscript.noteCount', {
                              count: m!.comments,
                            })}
                          >
                            <MessageSquare
                              className='h-3 w-3 text-studio-accent-text'
                              aria-hidden='true'
                            />
                            {m!.comments}
                          </Badge>
                        )}
                        {canComment && (
                          <Button
                            size='sm'
                            variant='ghost'
                            type='button'
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectLine(lineId);
                              const sel = window.getSelection()?.toString().trim();
                              const quote = sel && text.includes(sel) ? sel : text;
                              onStartComment({ scriptLineId: lineId, quotedText: quote });
                            }}
                            title={t('scriptReview.manuscript.commentLineTitle')}
                            className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-2 py-0.5 text-xs font-semibold text-studio-ink-muted transition-opacity duration-150 hover:border-studio-accent-border hover:text-studio-accent-text shadow-2xs focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-accent-border [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 cursor-pointer'
                          >
                            <MessageSquarePlus
                              className='h-3 w-3 text-studio-accent-text'
                              aria-hidden='true'
                            />
                            <span>{t('scriptReview.manuscript.commentLine')}</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {lineComments && lineComments.length > 0 && (
                      <div className='space-y-1.5 pl-8 pr-2 font-sans'>
                        {lineComments.map((c) => (
                          <div
                            key={c.id}
                            className='bg-studio-turn/80 border-l-2 border-studio-accent-border p-2.5 rounded-r-lg text-xs text-studio-ink-muted flex items-start gap-2 shadow-2xs'
                          >
                            <MessageSquare
                              className='w-3.5 h-3.5 text-studio-ink-muted shrink-0 mt-0.5'
                              aria-hidden='true'
                            />
                            <div className='min-w-0 flex-1'>
                              <div className='font-semibold text-studio-ink-muted text-xs'>
                                {c.authorName || t('scriptReview.manuscript.defaultAuthor')}
                              </div>
                              <p className='mt-0.5 text-studio-ink leading-normal'>{c.body}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {canComment && composer && composer.scriptLineId === lineId && (
                      <div className='my-2 pl-8 pr-2 font-sans'>
                        <ScriptCommentComposer
                          key={lineId}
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
  );

  if (variant === 'embedded') {
    return sheetBody;
  }

  return (
    <div className='mx-auto w-full max-w-4xl px-4 py-6 sm:px-6'>
      <div className='rounded-xl border border-studio-line-card/90 bg-studio-raised px-6 sm:px-9 py-6 shadow-xs'>
        {sheetBody}
      </div>
    </div>
  );
};
