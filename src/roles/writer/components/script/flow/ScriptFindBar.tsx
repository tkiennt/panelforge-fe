import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button, IconButton, Input, SelectMenu } from '@/shared/ui';
import {
  findInScript,
  replaceMatches,
  scriptFindState,
  scriptSpeakers,
  setScriptFind,
  type ScriptLineFilter,
  type ScriptMatch,
} from './scriptFind';

interface Props {
  editor: Editor;
  canReplace: boolean;
  onClose: () => void;
}

/** SCR-31: tìm, thay và lọc dòng trong kịch bản đang mở (kể cả chữ chưa lưu). */
export function ScriptFindBar({ editor, canReplace, onClose }: Props) {
  const { t } = useTranslation('production');
  const inputRef = useRef<HTMLInputElement>(null);
  const [replacement, setReplacement] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const { doc, selection, find } = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      doc: ed.state.doc,
      selection: ed.state.selection,
      find: scriptFindState(ed.state),
    }),
    equalityFn: (a, b) => a.doc === b?.doc && a.selection === b?.selection && a.find === b?.find,
  });
  const matches = findInScript(doc, find.query);
  const current = matches.findIndex((m) => m.from === selection.from && m.to === selection.to);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      if (!editor.isDestroyed)
        editor.view.dispatch(setScriptFind(editor.state.tr, { query: '', filter: 'all' }));
    };
  }, [editor]);

  const update = (next: Partial<{ query: string; filter: ScriptLineFilter }>) => {
    setResult(null);
    editor.view.dispatch(
      setScriptFind(editor.state.tr, { query: find.query, filter: find.filter, ...next }),
    );
  };
  const select = (match: ScriptMatch | undefined) => {
    if (!match) return;
    const { tr } = editor.state;
    editor.view.dispatch(
      tr.setSelection(TextSelection.create(tr.doc, match.from, match.to)).scrollIntoView(),
    );
  };
  const step = (dir: 1 | -1) => {
    setResult(null);
    if (current >= 0) return select(matches[(current + dir + matches.length) % matches.length]);
    const next =
      dir === 1
        ? matches.find((m) => m.from >= selection.from)
        : matches.filter((m) => m.to <= selection.from).at(-1);
    select(next ?? matches.at(dir === 1 ? 0 : -1));
  };
  const replace = (targets: ScriptMatch[]) => {
    const { tr } = editor.state;
    const { replaced, skipped } = replaceMatches(tr, targets, replacement);
    if (replaced > 0) editor.view.dispatch(tr);
    setResult(
      [
        t('scriptStudio.find.replaced', { count: replaced }),
        skipped > 0 && t('scriptStudio.find.skipped', { count: skipped }),
      ]
        .filter(Boolean)
        .join(' '),
    );
  };

  const filters: { value: ScriptLineFilter; label: string }[] = [
    { value: 'all', label: t('scriptStudio.find.all') },
    { value: 'dialogue', label: t('scriptStudio.find.dialogue') },
    { value: 'narration', label: t('scriptStudio.find.narration') },
    { value: 'sfx', label: t('scriptStudio.find.sfx') },
    ...scriptSpeakers(doc).map((name) => ({
      value: `speaker:${name}` as const,
      label: t('scriptStudio.find.speaker', { name }),
    })),
  ];

  return (
    <div
      role='search'
      aria-label={t('scriptStudio.find.title')}
      data-testid='script-find-bar'
      className='flex shrink-0 flex-wrap items-center gap-2 border-b border-studio-line-soft bg-studio-paper-pure px-4 py-2'
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        onClose();
        editor.commands.focus();
      }}
    >
      <Input
        ref={inputRef}
        className='w-52'
        aria-label={t('scriptStudio.find.query')}
        placeholder={t('scriptStudio.find.query')}
        value={find.query}
        onChange={(e) => update({ query: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          step(e.shiftKey ? -1 : 1);
        }}
      />
      <span role='status' className='min-w-12 text-xs tabular-nums text-studio-ink-muted'>
        {result ??
          (find.query &&
            t('scriptStudio.find.count', { current: current + 1, total: matches.length }))}
      </span>
      <IconButton
        size='sm'
        variant='ghost'
        icon={<ChevronUp aria-hidden='true' />}
        aria-label={t('scriptStudio.find.previous')}
        title={t('scriptStudio.find.previous')}
        disabled={matches.length === 0}
        onClick={() => step(-1)}
      />
      <IconButton
        size='sm'
        variant='ghost'
        icon={<ChevronDown aria-hidden='true' />}
        aria-label={t('scriptStudio.find.next')}
        title={t('scriptStudio.find.next')}
        disabled={matches.length === 0}
        onClick={() => step(1)}
      />
      {canReplace && (
        <>
          <Input
            className='w-44'
            aria-label={t('scriptStudio.find.replacement')}
            placeholder={t('scriptStudio.find.replacement')}
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
          />
          <Button size='sm' disabled={current < 0} onClick={() => replace([matches[current]])}>
            {t('scriptStudio.find.replace')}
          </Button>
          <Button size='sm' disabled={matches.length === 0} onClick={() => replace(matches)}>
            {t('scriptStudio.find.replaceAll')}
          </Button>
        </>
      )}
      <SelectMenu
        className='ml-auto w-48'
        aria-label={t('scriptStudio.find.filter')}
        data-testid='script-line-filter'
        value={find.filter}
        options={filters}
        onChange={(filter) => update({ filter: filter as ScriptLineFilter })}
      />
      <IconButton
        size='sm'
        variant='ghost'
        icon={<X aria-hidden='true' />}
        aria-label={t('scriptStudio.find.close')}
        title={t('scriptStudio.find.close')}
        onClick={onClose}
      />
    </div>
  );
}
