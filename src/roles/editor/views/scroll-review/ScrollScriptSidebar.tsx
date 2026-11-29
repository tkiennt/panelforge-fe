import React, { useEffect, useMemo, useRef } from 'react';
import { FileText } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { ScriptVersionRow } from '@/services/chapter.service';
import { renderRow, type RowLabels } from '@/shared/features/script-versions/versionDiff';
import type { ScrollScriptPageNode } from './scrollReviewUtils';

export interface ScriptRailPageMeta {
  id: string;
  pageNumber: number;
  dotClass: string;
  resolvedCount: number;
  draftCount: number;
}

export interface ScrollScriptSidebarProps {
  pages: ScriptRailPageMeta[];
  scriptPages: ScrollScriptPageNode[];
  scriptVersionNumber?: number | null;
  activePageId: string | null;
  highlightedPanel: { pageId: string; panelNumber: number; panelId: string | null } | null;
  onSelectPage: (pageId: string) => void;
  onSelectPanel: (pageId: string, panelNumber: number, panelId: string | null) => void;
  shortcutsHint: string;
}

/**
 * Cột trái 'Kịch bản' (TASK-394 B):
 * Hiển thị cây Trang → Panel → 'NHÂN VẬT: thoại' của bản kịch bản đang sản xuất,
 * tự cuộn & tô sáng theo trang đang xem ở cột Bản vẽ và cho bấm Panel để nhảy + tô viền panel.
 */
export const ScrollScriptSidebar: React.FC<ScrollScriptSidebarProps> = ({
  pages,
  scriptPages,
  scriptVersionNumber,
  activePageId,
  highlightedPanel,
  onSelectPage,
  onSelectPanel,
  shortcutsHint,
}) => {
  const { t } = useTranslation('review');
  const pageRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const scriptByPageNumber = useMemo(
    () => new Map<number, ScrollScriptPageNode>(scriptPages.map((p) => [p.pageNumber, p])),
    [scriptPages],
  );

  const rowLabels: RowLabels = useMemo(
    () => ({
      page: (n) => t('scrollReview.page.pageNumber', { number: n }).toUpperCase(),
      panel: (n) => `PANEL ${n}`,
      caption: t('scrollReview.script.narrationPrefix'),
      sfx: 'SFX:',
      thought: `(${t('scriptReview.manuscript.thoughtTag', 'nghĩ')})`,
    }),
    [t],
  );

  // Tự cuộn cột Kịch bản tới đúng Trang đang xem khi người dùng cuộn cột Bản vẽ
  useEffect(() => {
    if (!activePageId) return;
    const node = pageRefs.current.get(activePageId);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activePageId]);

  const renderLine = (row: ScriptVersionRow) => {
    const isDialogue = row.type === 'Dialogue' || row.type === 'Thought';
    const isSfx = row.type === 'Sfx';
    const isNarration = row.type === 'Narration';
    const cleanText = (row.text ?? '').trim();

    if (isDialogue && row.label) {
      return (
        <p key={row.key} className='text-xs leading-relaxed text-stone-800'>
          <span className='font-bold uppercase tracking-wide text-stone-900'>
            {row.label}
            {row.type === 'Thought' ? ` (${t('scriptReview.manuscript.thoughtTag', 'nghĩ')})` : ''}:
          </span>{' '}
          <span>{cleanText}</span>
        </p>
      );
    }

    if (isSfx) {
      return (
        <p key={row.key} className='font-mono text-xs text-orange-800'>
          <strong>SFX:</strong> {cleanText}
        </p>
      );
    }

    if (isNarration) {
      return (
        <p key={row.key} className='text-xs italic leading-relaxed text-stone-700'>
          {renderRow(row, rowLabels)}
        </p>
      );
    }

    return (
      <p key={row.key} className='text-xs italic leading-relaxed text-stone-600'>
        {cleanText || renderRow(row, rowLabels)}
      </p>
    );
  };

  return (
    <div className='flex h-full min-h-0 flex-col bg-white'>
      <div className='flex items-center justify-between gap-2 border-b border-head-line bg-head-wash px-3.5 py-2.5'>
        <div className='flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-kraft-ink'>
          <FileText className='h-3.5 w-3.5 text-accent-dark' aria-hidden='true' />
          <span>{t('scrollReview.script.title')}</span>
        </div>
        <span className='font-mono text-xs text-stone-500'>
          {scriptVersionNumber != null
            ? `v${scriptVersionNumber} · ${pages.length}`
            : t('scrollReview.rail.title', { count: pages.length })}
        </span>
      </div>

      <nav
        className='min-h-0 flex-1 space-y-2.5 overflow-y-auto p-2.5'
        aria-label={t('scrollReview.script.title')}
      >
        {pages.map((p) => {
          const isActive = activePageId === p.id;
          const scriptPage = scriptByPageNumber.get(p.pageNumber);
          const panels = scriptPage?.panels ?? [];

          return (
            <div
              key={p.id}
              ref={(el) => {
                if (el) pageRefs.current.set(p.id, el);
                else pageRefs.current.delete(p.id);
              }}
              data-testid={`script-tree-page-${p.pageNumber}`}
              data-active={isActive ? 'true' : 'false'}
              className={`rounded-xl border transition-colors ${
                isActive
                  ? 'border-orange-300 border-l-4 border-l-[#EA580C] bg-orange-50/50'
                  : 'border-stone-200/80 bg-[#FAF9F5]/60'
              }`}
            >
              <button
                type='button'
                onClick={() => onSelectPage(p.id)}
                aria-current={isActive ? 'true' : undefined}
                className='flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs'
              >
                <div className='flex min-w-0 items-center gap-2'>
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${p.dotClass}`}
                    aria-hidden='true'
                  />
                  <span
                    className={`truncate font-bold ${isActive ? 'text-orange-900' : 'text-stone-800'}`}
                  >
                    {t('scrollReview.rail.pageLabel', { number: p.pageNumber })}
                  </span>
                </div>
                <div className='flex shrink-0 items-center gap-1'>
                  {p.resolvedCount > 0 && (
                    <span
                      title={t('scrollReview.rail.verifyBadge', { count: p.resolvedCount })}
                      className='rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-800'
                    >
                      R{p.resolvedCount}
                    </span>
                  )}
                  {p.draftCount > 0 && (
                    <span className='rounded-full bg-orange-100 px-1.5 py-0.5 font-mono text-xs font-bold text-orange-800'>
                      M{p.draftCount}
                    </span>
                  )}
                </div>
              </button>

              <div className='space-y-1.5 border-t border-stone-200/70 px-2.5 py-2'>
                {panels.length === 0 ? (
                  <p className='px-1 text-xs italic text-stone-400'>
                    {t('scrollReview.script.emptyPage')}
                  </p>
                ) : (
                  panels.map((panel) => {
                    const isPanelHighlighted =
                      highlightedPanel?.pageId === p.id &&
                      highlightedPanel.panelNumber === panel.panelNumber;

                    return (
                      <button
                        key={panel.key}
                        type='button'
                        data-testid={`script-tree-panel-${p.pageNumber}-${panel.panelNumber}`}
                        aria-pressed={isPanelHighlighted}
                        onClick={() => onSelectPanel(p.id, panel.panelNumber, panel.panelId)}
                        className={`block w-full cursor-pointer space-y-1 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                          isPanelHighlighted
                            ? 'border-[#EA580C] bg-white ring-2 ring-orange-200'
                            : 'border-stone-200/80 bg-white/90 hover:border-orange-300 hover:bg-white'
                        }`}
                      >
                        <div className='flex items-center justify-between gap-2'>
                          <span className='text-xs font-bold text-stone-900'>
                            {t('scrollReview.script.panelLabel', { number: panel.panelNumber })}
                          </span>
                          {panel.lines.length > 0 && (
                            <span className='font-mono text-[11px] text-stone-400'>
                              {panel.lines.length}
                            </span>
                          )}
                        </div>
                        {panel.direction && (
                          <p className='text-xs italic leading-snug text-stone-500'>
                            {panel.direction}
                          </p>
                        )}
                        {panel.lines.length > 0 && (
                          <div className='space-y-1 pt-0.5'>
                            {panel.lines.map((line) => renderLine(line))}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </nav>

      <div className='border-t border-stone-200 bg-[#FAF9F5] px-3 py-2 text-xs text-stone-500'>
        {shortcutsHint}
      </div>
    </div>
  );
};
