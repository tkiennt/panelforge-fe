import { useId, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/core';
import { ChevronDown, MessageSquare } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui';
import type { ScriptCommentDto } from '@/services/chapter.service';

interface PageInfo {
  number: number;
  pos: number;
  panels: number;
  comments: number;
}

function readPages(editor: Editor, comments: ScriptCommentDto[]): PageInfo[] {
  const open = new Set(
    comments.filter((c) => !c.resolvedAt && c.scriptLineId).map((c) => c.scriptLineId),
  );
  const pages: PageInfo[] = [];
  editor.state.doc.forEach((node, pos) => {
    if (node.attrs.el === 'page')
      pages.push({ number: pages.length + 1, pos, panels: 0, comments: 0 });
    const page = pages.at(-1);
    if (!page) return;
    if (node.attrs.el === 'panel') page.panels += 1;
    if (node.attrs.refId && open.has(node.attrs.refId as string)) page.comments += 1;
  });
  return pages;
}

interface Props {
  editor: Editor | null;
  comments: ScriptCommentDto[];
  title: string;
  atLimit?: boolean;
  className?: string;
  children: ReactNode;
}

/** Ô đếm trang mở danh sách trang để nhảy tới (mock V3: cột Các trang, lọc Có góp ý). */
export function ScriptPageJump({ editor, comments, title, atLimit, className, children }: Props) {
  const { t } = useTranslation('production');
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [onlyCommented, setOnlyCommented] = useState(false);
  const [place, setPlace] = useState({ top: 0, right: 0 });

  const shown = onlyCommented ? pages.filter((p) => p.comments > 0) : pages;

  function jump(page: PageInfo) {
    if (!editor) return;
    editor.commands.setTextSelection(page.pos + 1);
    const dom = editor.view.nodeDOM(page.pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById(id)?.hidePopover();
  }

  return (
    <>
      <Button
        ref={triggerRef}
        size='sm'
        variant='ghost'
        data-testid='script-page-count'
        data-at-limit={atLimit || undefined}
        title={title}
        disabled={!editor}
        popoverTarget={id}
        onClick={() => {
          if (!editor) return;
          setPages(readPages(editor, comments));
          const r = triggerRef.current!.getBoundingClientRect();
          setPlace({ top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
        className={className}
      >
        {children}
        <ChevronDown aria-hidden='true' />
      </Button>
      <div
        id={id}
        popover='auto'
        data-testid='script-page-menu'
        style={{ position: 'fixed', inset: 'auto', top: place.top, right: place.right }}
        className='m-0 w-60 rounded-lg border border-studio-line-strong bg-studio-paper-pure p-1 text-studio-ink'
      >
        <Button
          size='sm'
          variant='ghost'
          aria-pressed={onlyCommented}
          className='w-full justify-start aria-pressed:bg-studio-accent-soft aria-pressed:text-studio-accent-text'
          leadingIcon={<MessageSquare aria-hidden='true' />}
          onClick={() => setOnlyCommented((v) => !v)}
        >
          {t('scriptStudio.pageJump.onlyCommented')}
        </Button>
        <ul className='mt-1 max-h-72 overflow-y-auto border-t border-studio-line-soft pt-1'>
          {shown.map((page) => (
            <li key={page.number}>
              <Button
                size='sm'
                variant='ghost'
                className='w-full justify-between font-normal'
                onClick={() => jump(page)}
              >
                <span>
                  <span className='font-semibold'>
                    {t('scriptStudio.pageJump.page', { number: page.number })}
                  </span>
                  <span className='text-studio-ink-subtle'>
                    {' · '}
                    {t('scriptStudio.pageJump.panels', { count: page.panels })}
                  </span>
                </span>
                {page.comments > 0 && (
                  <span className='text-xs font-semibold text-studio-accent-text'>
                    {t('scriptStudio.pageJump.comments', { count: page.comments })}
                  </span>
                )}
              </Button>
            </li>
          ))}
          {shown.length === 0 && (
            <li className='px-3 py-2 text-xs text-studio-ink-subtle'>
              {t(
                onlyCommented ? 'scriptStudio.pageJump.noCommented' : 'scriptStudio.pageJump.empty',
              )}
            </li>
          )}
        </ul>
      </div>
    </>
  );
}
