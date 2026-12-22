import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, MessageSquare, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui';
import type { ScriptCommentDto } from '@/services/chapter.service';
import type { ScriptOutlinePage } from '../../components/script/flow/scriptOutline';

export interface OutlineTarget {
  pageNumber: number;
  panelNumber: number | null;
}

interface Props {
  pages: ScriptOutlinePage[];
  comments: ScriptCommentDto[];
  active: OutlineTarget | null;
  onSelect: (target: OutlineTarget) => void;
  /** Có hàm này thì hiện nút Thêm trang (Writer, kịch bản chưa khoá). */
  onAddPage?: () => void;
  addPageLockedReason?: string;
}

/** Cột trái của bàn viết: cây trang và khung để nhảy tới. */
export function ScriptOutlineColumn({
  pages,
  comments,
  active,
  onSelect,
  onAddPage,
  addPageLockedReason,
}: Props) {
  const { t } = useTranslation('production');
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  const [onlyCommented, setOnlyCommented] = useState(false);
  const activePage = active?.pageNumber;
  // Khung đang viết luôn nhìn thấy được trong cây.
  useEffect(() => {
    if (activePage === undefined) return;
    setClosed((prev) =>
      prev.has(activePage) ? new Set([...prev].filter((n) => n !== activePage)) : prev,
    );
  }, [activePage]);

  const open = new Set(comments.map((c) => c.scriptLineId).filter(Boolean));
  const rows = pages
    .map((page) => ({ ...page, comments: page.lineIds.filter((id) => open.has(id)).length }))
    .filter((page) => !onlyCommented || page.comments > 0);

  return (
    <nav
      aria-label={t('scriptStudio.pageJump.title')}
      data-testid='script-outline'
      className='flex w-68 shrink-0 flex-col border-r border-studio-line bg-studio-raised'
    >
      <div className='flex items-center justify-between gap-2 px-5 pb-1 pt-3'>
        <h2 className='text-xs font-semibold uppercase tracking-wide text-studio-ink-muted'>
          {t('scriptStudio.pageJump.title')}
        </h2>
        <button
          type='button'
          aria-pressed={onlyCommented}
          aria-label={t('scriptStudio.pageJump.onlyCommented')}
          title={t('scriptStudio.pageJump.onlyCommented')}
          onClick={() => setOnlyCommented((v) => !v)}
          className='focus-ring grid size-7 cursor-pointer place-items-center rounded-md text-studio-ink-subtle hover:bg-studio-hover aria-pressed:bg-studio-accent-soft aria-pressed:text-studio-accent-text'
        >
          <MessageSquare className='size-4' aria-hidden='true' />
        </button>
      </div>
      <ul className='min-h-0 flex-1 overflow-y-auto px-3 pb-3'>
        {rows.map((page) => {
          const isOpen = !closed.has(page.number);
          const Chevron = isOpen ? ChevronDown : ChevronRight;
          const name = t('scriptStudio.pageJump.page', { number: page.number });
          return (
            <li key={page.number}>
              <div className='flex items-center gap-1 py-0.5'>
                <button
                  type='button'
                  aria-expanded={isOpen}
                  aria-label={t('scriptStudio.pageJump.toggle', { number: page.number })}
                  onClick={() =>
                    setClosed((prev) => {
                      const next = new Set(prev);
                      if (!next.delete(page.number)) next.add(page.number);
                      return next;
                    })
                  }
                  className='focus-ring grid size-7 shrink-0 cursor-pointer place-items-center rounded text-studio-ink-muted hover:bg-studio-hover'
                >
                  <Chevron className='size-4' aria-hidden='true' />
                </button>
                <button
                  type='button'
                  onClick={() => onSelect({ pageNumber: page.number, panelNumber: null })}
                  className='focus-ring flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded px-1 py-1 text-left text-xs font-semibold text-studio-ink hover:bg-studio-hover'
                >
                  <span className='truncate'>
                    {name} · {t('scriptStudio.pageJump.panels', { count: page.panels })}
                  </span>
                  {page.comments > 0 && (
                    <span className='ml-auto shrink-0 text-studio-warning'>
                      {t('scriptStudio.pageJump.comments', { count: page.comments })}
                    </span>
                  )}
                </button>
              </div>
              {isOpen && page.panels > 0 && (
                <ul className='space-y-0.5 pl-6'>
                  {Array.from({ length: page.panels }, (_, i) => i + 1).map((panel) => {
                    const isActive =
                      active?.pageNumber === page.number && active.panelNumber === panel;
                    return (
                      <li key={panel}>
                        <button
                          type='button'
                          aria-current={isActive || undefined}
                          aria-label={`${name}, ${t('scriptStudio.pageJump.panel', { number: panel })}`}
                          onClick={() => onSelect({ pageNumber: page.number, panelNumber: panel })}
                          className={cn(
                            'focus-ring w-full cursor-pointer rounded-md border-l-2 px-2 py-1.5 text-left text-sm',
                            isActive
                              ? 'border-studio-accent bg-studio-accent-soft font-semibold text-studio-accent-text'
                              : 'border-transparent text-studio-ink-muted hover:bg-studio-hover',
                          )}
                        >
                          {t('scriptStudio.pageJump.panel', { number: panel })}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
        {rows.length === 0 && (
          <li className='px-2 py-2 text-sm text-studio-ink-subtle'>
            {t(onlyCommented ? 'scriptStudio.pageJump.noCommented' : 'scriptStudio.pageJump.empty')}
          </li>
        )}
      </ul>
      {onAddPage && (
        <div className='shrink-0 border-t border-studio-line p-3'>
          <Button
            className='w-full'
            data-testid='script-add-page-btn'
            disabled={Boolean(addPageLockedReason)}
            title={addPageLockedReason}
            leadingIcon={<Plus aria-hidden='true' />}
            onClick={onAddPage}
          >
            {t('scriptStudio.pageJump.addPage')}
          </Button>
        </div>
      )}
    </nav>
  );
}
