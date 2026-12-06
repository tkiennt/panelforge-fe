// src/roles/editor/views/script-review/SubmittedScriptPane.tsx
/**
 * Bản kịch bản Writer đã gửi duyệt (push), theo Trang → Panel → dòng. Editor đọc đúng ảnh chụp này,
 * nên Writer sửa tiếp ở bàn viết không làm đổi chữ Editor đang góp ý. Góp ý neo theo Id dòng.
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
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { getCharacterStatusTone, BIBLE_STATUS_STYLES } from '@/shared/lib/bibleColoring';
import { EmptyState } from '@/shared/ui';

/**
 * Hiển thị nội dung lời thoại/SFX không lặp lại tiền tố tên nhân vật ("GOKU: GOKU: ...")
 * hoặc "SFX: SFX:" khi badge đã hiển thị riêng, mà không sửa dữ liệu kịch bản gốc.
 */
function stripDuplicatePrefix(rendered: string, row: ScriptVersionRow): string {
  const rawBody = (row.text ?? '').trim();
  if (row.type === 'Dialogue' || row.type === 'Thought') {
    if (!row.label) return rendered;
    const escapedLabel = row.label.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = rendered.replace(
      new RegExp(`^${escapedLabel}(?:\\s*\\([^)]*\\))?\\s*:\\s*`, 'i'),
      '',
    );
    // Guard against double prefix inside rendered text itself
    const doubleStripped = stripped.replace(new RegExp(`^${escapedLabel}\\s*:\\s*`, 'i'), '');
    return doubleStripped || rawBody;
  }
  if (row.type === 'Sfx') {
    const stripped = rendered.replace(/^SFX\s*:\s*/i, '');
    return stripped || rawBody;
  }
  return rendered;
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
  if (m.comments > 0) return 'border-orange-500';
  if (m.findings.some((f) => isAiFinding(f.ruleCode))) return 'border-violet-500';
  if (m.findings.length > 0) return 'border-amber-500';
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
  writerName,
  cast,
  bibleEntries,
  onSelectEntity,
  variant = 'standalone',
}) => {
  const { t } = useTranslation('review');

  useEffect(() => {
    if (!activeLineId) return;
    const el = document.querySelector(`[data-line-id="${activeLineId}"]`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeLineId]);

  // Group rows into Pages and Panels for Stitch view-script card layout
  type ScriptBlock =
    | { kind: 'page'; row: ScriptVersionRow }
    | { kind: 'panel'; row: ScriptVersionRow; lines: ScriptVersionRow[] };

  const blocks = React.useMemo(() => {
    const list: ScriptBlock[] = [];
    let currentPanel: { kind: 'panel'; row: ScriptVersionRow; lines: ScriptVersionRow[] } | null =
      null;

    for (const r of rows) {
      if (r.type === 'page') {
        currentPanel = null;
        list.push({ kind: 'page', row: r });
      } else if (r.type === 'panel') {
        currentPanel = { kind: 'panel', row: r, lines: [] };
        list.push(currentPanel);
      } else {
        if (currentPanel) {
          currentPanel.lines.push(r);
        } else {
          // Orphan line before any panel: create an implicit panel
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

  const content = (
    <div
      className={
        variant === 'embedded'
          ? 'rounded-b-xl bg-white dark:bg-stone-900 px-6 sm:px-9 py-6 space-y-4 text-[14px] leading-relaxed text-[#18181B] dark:text-stone-100'
          : 'space-y-4 text-[14px] leading-relaxed text-[#18181B] dark:text-stone-100'
      }
    >
          {blocks.map((block, blockIdx) => {
            if (block.kind === 'page') {
              return (
                <div
                  key={block.row.key}
                  className={`flex items-baseline justify-between gap-2 ${
                    blockIdx > 0
                      ? 'mt-8 pt-4 border-t-2 border-[#D4CBBF] dark:border-stone-700'
                      : 'pt-1'
                  }`}
                >
                  <h3 className='font-extrabold text-base tracking-wider uppercase text-[#18181B] dark:text-stone-100'>
                    {t('production.scriptTab.pageHeading', { page: block.row.page }, `Trang ${block.row.page}`)}
                  </h3>
                </div>
              );
            }

            const panelRow = block.row;
            const panelNote = panelRow.text?.trim();
            return (
              <div
                key={panelRow.key}
                className='pt-4 border-t border-dashed border-[#E7E5E4] dark:border-stone-800 space-y-2'
              >
                <div className='space-y-1'>
                  <h4 className='font-extrabold text-sm tracking-wide uppercase text-[#18181B] dark:text-stone-100'>
                    {t('production.lettererScript.panel', { n: panelRow.panel }, `Khung ${panelRow.panel}`)}
                  </h4>
                  {panelNote && (
                    <p className='text-[14px] text-[#18181B] dark:text-stone-200 break-words'>
                      {panelNote}
                    </p>
                  )}
                </div>

                <div className='space-y-1.5'>
                  {block.lines.map((row, lineIdx) => {
                    const lineId = rowLineId(row);
                    if (!lineId) return null;
                    const m = marks.get(lineId);
                    const text = renderText(row);
                    const isActive = activeLineId === lineId;
                    const isDialogue = row.type === 'Dialogue' || row.type === 'Thought';
                    const isSfx = row.type === 'Sfx';
                    const lineComments = comments?.filter(
                      (c) => c.scriptLineId === lineId && !c.resolvedAt,
                    );
                    const highlightedQuery =
                      (composer && composer.scriptLineId === lineId ? composer.quotedText : null) ||
                      lineComments?.[0]?.quotedText ||
                      null;

                    return (
                      <div
                        key={row.key || lineId}
                        data-line-id={lineId}
                        className='scroll-mt-24 space-y-2'
                      >
                        <div
                          className={`group flex items-start gap-2.5 rounded-md px-2.5 py-1.5 transition-colors duration-150 border-l-2 ${markerClass(m)} ${
                            isActive
                              ? 'bg-studio-accent-soft/70 ring-1 ring-orange-200'
                              : 'hover:bg-stone-50 dark:hover:bg-stone-800/50'
                          }`}
                          onClick={() => onSelectLine(lineId)}
                        >
                          <div className='min-w-0 flex-1'>
                            {isDialogue ? (
                              <div className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 gap-y-1 items-baseline'>
                                <div>
                                  {row.label &&
                                    (() => {
                                      const tone = getCharacterStatusTone(
                                        row.label,
                                        bibleEntries,
                                        cast,
                                      );
                                      const style = BIBLE_STATUS_STYLES[tone];
                                      const matchedEntry = bibleEntries?.find(
                                        (b) =>
                                          b.name?.trim().toLowerCase() ===
                                          row.label?.trim().toLowerCase(),
                                      );
                                      const thumbUrl =
                                        matchedEntry?.effectiveRevision?.conceptImageUrl ||
                                        matchedEntry?.effectiveRevision?.referenceImageUrl ||
                                        null;
                                      const ChipTag =
                                        onSelectEntity && matchedEntry ? 'button' : 'span';
                                      return (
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
                                          className={`inline-flex items-center gap-1.5 font-bold uppercase px-2 py-0.5 rounded text-xs align-middle ${style.bg} ${style.text} border ${style.border}`}
                                          title={`${row.label} — ${style.label}`}
                                        >
                                          {thumbUrl ? (
                                            <span className='w-4 h-4 rounded-full overflow-hidden shrink-0 border border-studio-line-soft bg-studio-paper-pure'>
                                              <AuthenticatedImage
                                                src={thumbUrl}
                                                alt=''
                                                className='w-full h-full object-cover'
                                              />
                                            </span>
                                          ) : (
                                            <span
                                              className={`w-1.5 h-1.5 rounded-full ${style.dot}`}
                                              aria-hidden='true'
                                            />
                                          )}
                                          <span>{row.label}</span>
                                          {row.type === 'Thought' && (
                                            <span className='font-normal lowercase opacity-75'>
                                              ({t('scriptReview.manuscript.thoughtTag', 'nghĩ')})
                                            </span>
                                          )}
                                        </ChipTag>
                                      );
                                    })()}
                                </div>
                                <p className='text-[#18181B] dark:text-stone-100 break-words'>
                                  {renderQuotedHighlight(
                                    stripDuplicatePrefix(text, row),
                                    highlightedQuery,
                                  )}
                                </p>
                              </div>
                            ) : isSfx ? (
                              <div className='grid grid-cols-1 sm:grid-cols-[10rem_minmax(0,1fr)] gap-x-4 items-baseline'>
                                <span className='font-extrabold uppercase text-[#EA580C]'>
                                  {t('production.lettererScript.kind.sfx', 'SFX')}:
                                </span>
                                <span className='font-bold text-[#EA580C] break-words'>
                                  {renderQuotedHighlight(
                                    stripDuplicatePrefix(text, row),
                                    highlightedQuery,
                                  )}
                                </span>
                              </div>
                            ) : (
                              <p className='text-[#18181B] dark:text-stone-200 break-words'>
                                {renderQuotedHighlight(text, highlightedQuery)}
                              </p>
                            )}
                          </div>

                          <div className='flex shrink-0 items-center gap-1.5 pt-0.5'>
                            {(m?.comments ?? 0) > 0 && (
                              <span
                                className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-2 py-0.5 text-xs font-medium text-studio-ink-muted shadow-2xs'
                                title={t('scriptReview.manuscript.noteCount', {
                                  count: m!.comments,
                                })}
                              >
                                <MessageSquare
                                  className='h-3 w-3 text-orange-600'
                                  aria-hidden='true'
                                />
                                {m!.comments}
                              </span>
                            )}
                            {canComment && (
                              <button
                                type='button'
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectLine(lineId);
                                  const sel = window.getSelection()?.toString().trim();
                                  const quote = sel && text.includes(sel) ? sel : text;
                                  onStartComment({ scriptLineId: lineId, quotedText: quote });
                                }}
                                title={t('scriptReview.manuscript.commentLineTitle')}
                                className='inline-flex items-center gap-1 rounded-full border border-studio-line-soft bg-studio-paper-pure px-2 py-0.5 text-xs font-semibold text-studio-ink-muted transition-opacity duration-150 hover:border-studio-accent-border hover:text-orange-700 shadow-2xs focus:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 cursor-pointer'
                              >
                                <MessageSquarePlus
                                  className='h-3 w-3 text-orange-600'
                                  aria-hidden='true'
                                />
                                <span>{t('scriptReview.manuscript.commentLine')}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline existing comments if any */}
                        {lineComments && lineComments.length > 0 && (
                          <div className='space-y-1.5 pl-8 pr-2'>
                            {lineComments.map((c) => (
                              <div
                                key={c.id}
                                className='bg-amber-50/80 border-l-2 border-amber-500 p-2.5 rounded-r-lg text-xs text-amber-900 flex items-start gap-2 shadow-2xs'
                              >
                                <MessageSquare className='w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5' />
                                <div className='min-w-0 flex-1'>
                                  <div className='font-semibold text-amber-800 text-xs'>
                                    {c.authorName || t('scriptReview.manuscript.defaultAuthor')}
                                  </div>
                                  <p className='mt-0.5 text-studio-ink leading-normal'>{c.body}</p>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Inline composer when active */}
                        {composer && composer.scriptLineId === lineId && (
                          <div className='my-2 pl-8 pr-2'>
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
    return content;
  }

  return (
    <div className='mx-auto w-full max-w-4xl px-4 py-6 sm:px-6'>
      <div className='rounded-xl border border-studio-line-soft bg-studio-paper-pure p-6 shadow-xs space-y-6'>
        <div className='flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-studio-line-soft'>
          <div>
            <div className='flex flex-wrap items-center gap-2'>
              <h3 className='text-sm font-bold text-studio-ink'>
                {t('scriptReview.manuscript.viewerTitle', 'Bản thảo kịch bản')}
              </h3>
              {writerName && (
                <span className='inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-studio-hover text-studio-ink-muted border border-studio-line-soft'>
                  <span className='text-studio-ink-faint font-normal'>
                    {t('scriptReview.manuscript.writerLabel')}
                  </span>
                  <span className='text-studio-ink font-bold'>{writerName}</span>
                </span>
              )}
            </div>
            <p className='text-xs text-studio-ink-subtle mt-0.5'>
              {t('scriptReview.manuscript.viewerSubtitle')}
            </p>
          </div>
          <div className='flex flex-wrap items-center gap-2 text-xs'>
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 font-medium'>
              <span className='w-1.5 h-1.5 rounded-full bg-emerald-500' aria-hidden='true' />{' '}
              {t('scriptReview.manuscript.legendArtworkLocked')}
            </span>
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-800 font-medium'>
              <span className='w-1.5 h-1.5 rounded-full bg-amber-500' aria-hidden='true' />{' '}
              {t('scriptReview.manuscript.legendNoArtwork')}
            </span>
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded border border-studio-accent-border bg-studio-accent-soft text-orange-800 font-medium'>
              <span className='w-1.5 h-1.5 rounded-full bg-orange-500' aria-hidden='true' />{' '}
              {t('scriptReview.manuscript.legendUndefined')}
            </span>
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded border border-studio-line-soft bg-studio-hover text-studio-ink-muted font-medium'>
              <span className='w-1.5 h-1.5 rounded-full bg-stone-400' aria-hidden='true' />{' '}
              {t('scriptReview.manuscript.crowd', 'Quần chúng')}
            </span>
          </div>
        </div>
        {content}
      </div>
    </div>
  );
};
