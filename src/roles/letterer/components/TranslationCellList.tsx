import React, { useState } from 'react';
import {
  Languages,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  Wand2,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { SegTabs } from '@/shared/ui/dashboard/SegTabs';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type {
  TranslationSourceElementDto,
  TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { MIN_LETTERING_FONT_PX } from '@/shared/lib/lettering/letteringPrimitives';
import { MAX_TEXT_FONT_PX } from '@/shared/lib/lettering/textStyle';
import {
  measureCell,
  TEXT_OVERFLOW,
  type CellFit,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';

const FONT_STEP = 2;
const BOX_STEP = 0.1;

export interface ChapterSearchHit {
  pageNumber: number;
  key: string;
  order: number;
  snippet: string;
}

export interface TranslationCellListProps {
  page: TranslationWorkspacePageDto;
  cells: TranslationCell[];
  drafts: Record<string, string>;
  fits: Map<string, CellFit>;
  selectedKey: string | null;
  readOnly: boolean;
  langName: string;
  speakerName: (cell: TranslationCell) => string | null;
  memoryFor: (cell: TranslationCell) => { text: string; pageNumber: number } | null;
  terminology: BibleEntryDto[];
  /** Editor trả trang này (theo trang) hoặc cả ấn bản. */
  reviewNote?: string | null;
  canSuggest: boolean;
  suggestions: Record<string, string>;
  suggesting: Record<string, boolean>;
  search: string;
  onSearchChange: (value: string) => void;
  searchScope: 'page' | 'chapter';
  onSearchScopeChange: (scope: 'page' | 'chapter') => void;
  chapterHits: ChapterSearchHit[];
  onJump: (pageNumber: number, key: string) => void;
  onSelect: (key: string) => void;
  onHover: (key: string | null) => void;
  registerInput: (key: string, el: HTMLTextAreaElement | null) => void;
  onType: (cell: TranslationCell, text: string) => void;
  onBlurCell: (cell: TranslationCell) => void;
  onCellKeyDown: (cell: TranslationCell, e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSuggest: (cell: TranslationCell) => void;
  onAcceptSuggestion: (cell: TranslationCell, focusAfter: boolean) => void;
  onDropSuggestion: (key: string) => void;
  onAcceptAllSuggestions: () => void;
  onDropAllSuggestions: () => void;
  onUseMemory: (cell: TranslationCell, text: string) => void;
  onFontSize: (cell: TranslationCell, size: number) => void;
  onFit: (cell: TranslationCell) => void;
  onApplyFontToSameType: (cell: TranslationCell) => void;
  onScaleBox: (cell: TranslationCell, factor: number | null) => void;
  onAcknowledgeOverflow: (cell: TranslationCell, reason: string) => void;
  onRemove: (cell: TranslationCell) => void;
  onAddFromSource: (source: TranslationSourceElementDto) => void;
  /** Chỗ cho "Dịch trang bằng AI" khi BE lên (TASK-10.5/10.7). */
  pageTools?: React.ReactNode;
}

/** Cột phải L12: danh sách ô dịch theo thứ tự đọc, nối hai chiều với bóng trên trang. */
export const TranslationCellList: React.FC<TranslationCellListProps> = (props) => {
  const {
    page,
    cells,
    drafts,
    fits,
    selectedKey,
    readOnly,
    langName,
    terminology,
    reviewNote,
    suggestions,
    search,
    searchScope,
    chapterHits,
    pageTools,
  } = props;
  const { t } = useTranslation();
  const needle = search.trim().toLocaleLowerCase();
  const visible =
    needle && searchScope === 'page'
      ? cells.filter((c) =>
          [drafts[c.key] ?? c.element.text, c.element.sourceText].some((s) =>
            (s ?? '').toLocaleLowerCase().includes(needle),
          ),
        )
      : cells;
  const pendingSuggestions = cells.filter((c) => suggestions[c.key] !== undefined).length;
  const uncovered = page.untranslatedSourceElementIds
    .map((id) => page.sourceElements.find((s) => s.elementId === id))
    .filter((s): s is TranslationSourceElementDto => Boolean(s));

  return (
    <div className='flex flex-col gap-3 p-3' data-testid='translation-sheet'>
      {reviewNote && (
        <div className='border-l-4 border-rose-400 bg-rose-50/70 px-3 py-2 text-xs text-stone-800'>
          <p className={cn('font-semibold', toneTokens.bad.text)}>
            {t('production.lettererTranslate.reviewNoteTitle')}
          </p>
          <p className='mt-0.5 whitespace-pre-wrap'>{reviewNote}</p>
        </div>
      )}

      {terminology.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5 text-xs'>
          <span className='font-semibold text-stone-600'>
            {t('production.lettererTranslate.terms')}
          </span>
          {terminology.map((entry) => (
            <span
              key={entry.id}
              title={entry.description}
              className={cn('rounded-full border px-2', toneTokens.ai.chip)}
            >
              {entry.name}
            </span>
          ))}
        </div>
      )}

      {pageTools}

      {pendingSuggestions > 0 && !readOnly && (
        <div className='flex flex-wrap items-center gap-2 text-xs'>
          <span className={toneTokens.ai.text}>
            {t('production.lettererTranslate.pendingSuggestions', { count: pendingSuggestions })}
          </span>
          <Button size='sm' variant='secondary' onClick={props.onAcceptAllSuggestions}>
            {t('production.lettererTranslate.useAll')}
          </Button>
          <Button size='sm' variant='ghost' onClick={props.onDropAllSuggestions}>
            {t('production.lettererTranslate.dropAll')}
          </Button>
        </div>
      )}

      <div className='space-y-1.5'>
        <label className='flex items-center gap-1.5 rounded-md border border-stone-200/80 bg-white px-2 py-1'>
          <Search className='h-3.5 w-3.5 text-stone-400' aria-hidden='true' />
          <input
            type='search'
            value={search}
            onChange={(e) => props.onSearchChange(e.target.value)}
            placeholder={t('production.lettererTranslate.searchPlaceholder')}
            aria-label={t('production.lettererTranslate.searchPlaceholder')}
            className='min-w-0 flex-1 bg-transparent text-xs outline-none'
          />
        </label>
        <SegTabs
          items={[
            { id: 'page', label: t('production.lettererTranslate.scopePage') },
            { id: 'chapter', label: t('production.lettererTranslate.scopeChapter') },
          ]}
          value={searchScope}
          onChange={(id) => props.onSearchScopeChange(id === 'chapter' ? 'chapter' : 'page')}
          aria-label={t('production.lettererTranslate.scopeAria')}
        />
      </div>

      {needle && searchScope === 'chapter' ? (
        <ul className='space-y-1' aria-label={t('production.lettererTranslate.resultsAria')}>
          {chapterHits.length === 0 && (
            <li className='text-xs text-stone-500'>
              {t('production.lettererTranslate.noResults')}
            </li>
          )}
          {chapterHits.map((hit) => (
            <li key={`${hit.pageNumber}-${hit.key}`}>
              <button
                type='button'
                onClick={() => props.onJump(hit.pageNumber, hit.key)}
                className='flex w-full items-baseline gap-2 rounded-md border border-stone-200/80 bg-white px-2 py-1 text-left text-xs hover:border-orange-300'
              >
                <span className='shrink-0 font-semibold text-stone-700'>
                  {t('production.lettererTranslate.hitLabel', {
                    page: hit.pageNumber,
                    n: hit.order,
                  })}
                </span>
                <span className='truncate text-stone-600'>{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className='flex items-baseline justify-between gap-2'>
            <h2 className='text-xs font-bold text-stone-900'>
              {t('production.lettererTranslate.groupTitle', {
                page: page.pageNumber,
                lang: langName,
              })}
            </h2>
            <span className='text-xs text-stone-500'>
              {readOnly
                ? t('production.lettererDesk.viewOnly')
                : t('production.lettererTranslate.enterHint')}
            </span>
          </div>
          {cells.length === 0 && (
            <p className='text-xs text-stone-500'>{t('production.lettererTranslate.emptyPage')}</p>
          )}
          {needle && visible.length === 0 && cells.length > 0 && (
            <p className='text-xs text-stone-500'>{t('production.lettererTranslate.noResults')}</p>
          )}
          <ol className='space-y-2'>
            {visible.map((cell) => (
              <TranslationCellItem key={cell.key} cell={cell} fit={fits.get(cell.key)} {...props} />
            ))}
          </ol>
          {!readOnly && uncovered.length > 0 && (
            <div className='space-y-1 rounded-lg border border-dashed border-stone-300 p-2 text-xs'>
              <p className='font-semibold text-stone-700'>
                {t('production.lettererTranslate.uncovered')}
              </p>
              {uncovered.map((src) => (
                <button
                  key={src.elementId}
                  type='button'
                  onClick={() => props.onAddFromSource(src)}
                  className='block w-full truncate rounded border border-stone-200/80 bg-white px-2 py-1 text-left hover:border-orange-300'
                >
                  + {src.text}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

type ItemProps = TranslationCellListProps & { cell: TranslationCell; fit?: CellFit };

const TranslationCellItem: React.FC<ItemProps> = ({
  cell,
  fit,
  page,
  drafts,
  selectedKey,
  readOnly,
  speakerName,
  memoryFor,
  canSuggest,
  suggestions,
  suggesting,
  onSelect,
  onHover,
  registerInput,
  onType,
  onBlurCell,
  onCellKeyDown,
  onSuggest,
  onAcceptSuggestion,
  onDropSuggestion,
  onUseMemory,
  onFontSize,
  onFit,
  onApplyFontToSameType,
  onScaleBox,
  onAcknowledgeOverflow,
  onRemove,
}) => {
  const { t } = useTranslation();
  const [ackReason, setAckReason] = useState('');
  const el = cell.element;
  const selected = selectedKey === cell.key;
  const value = drafts[cell.key] ?? el.text ?? '';
  const isEmpty = !value.trim();
  const speaker = speakerName(cell);
  const source = cell.source;
  const reshaped =
    source != null &&
    (source.x !== el.x ||
      source.y !== el.y ||
      source.width !== el.width ||
      source.height !== el.height ||
      (source.style?.fontSize ?? null) !== (el.style?.fontSize ?? null));
  const suggestion = suggestions[cell.key];
  const suggestionFit = suggestion !== undefined ? measureCell(suggestion, el) : null;
  const memory = isEmpty ? memoryFor(cell) : null;
  const serverOverflow = page.warnings.find(
    (w) => w.elementId === el.elementId && w.code === TEXT_OVERFLOW && !w.acknowledged,
  );
  const fontSize = fit?.fontSize ?? 0;
  const label = speaker
    ? t('production.lettererTranslate.cellAria', { n: cell.order, speaker })
    : t('production.lettererTranslate.cellAriaNoSpeaker', { n: cell.order });

  const meter = isEmpty
    ? { text: t('production.lettererTranslate.meterEmpty'), tone: 'todo' as const }
    : cell.isSfx
      ? { text: t('production.lettererTranslate.meterSfx'), tone: 'ok' as const }
      : fit?.overflow
        ? {
            text: t('production.lettererTranslate.meterOverflow', {
              lines: fit.lines,
              capacity: fit.capacity,
            }),
            tone: 'bad' as const,
          }
        : {
            text: t('production.lettererTranslate.meterFit', {
              lines: fit?.lines ?? 0,
              capacity: fit?.capacity ?? 0,
            }),
            tone: 'ok' as const,
          };

  return (
    <li
      data-testid={`translation-row-${cell.key}`}
      onMouseEnter={() => onHover(cell.key)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onSelect(cell.key)}
      className={cn(
        'space-y-1.5 rounded-lg border bg-white p-2.5',
        selected ? 'border-l-4 border-orange-500 bg-orange-50/40' : 'border-stone-200/80',
      )}
    >
      <div className='flex flex-wrap items-center gap-1.5 text-xs'>
        <span className='rounded bg-violet-600 px-1.5 font-bold text-white'>
          {t('production.lettererTranslate.kCode', { n: cell.order })}
        </span>
        {speaker && <span className='font-semibold text-stone-800'>{speaker}</span>}
        {cell.isSfx && (
          <span className={cn('rounded-full border px-1.5', toneTokens.muted.chip)}>
            {t('production.lettererTranslate.sfxChip')}
          </span>
        )}
        {reshaped && (
          <span className={cn('rounded-full border px-1.5', toneTokens.doing.chip)}>
            {t('production.lettererTranslate.reshaped')}
          </span>
        )}
      </div>
      <p className='text-xs text-stone-500'>
        {el.sourceText ?? t('production.lettererTranslate.addedBalloon')}
      </p>

      {el.isSourceChanged && (
        <div className='rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900'>
          <p className='font-semibold'>{t('production.lettererTranslate.staleTitle')}</p>
          <p>{t('production.lettererTranslate.staleNew', { text: source?.text ?? '—' })}</p>
        </div>
      )}

      {memory && !readOnly && (
        <p className='flex flex-wrap items-center gap-1.5 text-xs text-stone-500'>
          {t('production.lettererTranslate.memory', { page: memory.pageNumber, text: memory.text })}
          <Button size='sm' variant='ghost' onClick={() => onUseMemory(cell, memory.text)}>
            {t('production.lettererTranslate.use')}
          </Button>
        </p>
      )}

      {suggestion !== undefined && !readOnly && (
        <div className='space-y-1 rounded-md border border-violet-200 bg-violet-50/60 p-2 text-xs'>
          <p className='flex flex-wrap items-center gap-1.5'>
            <span className={cn('rounded-full border px-1.5', toneTokens.ai.chip)}>
              {t('production.lettererTranslate.mtChip')}
            </span>
            {suggestionFit && (
              <span
                className={cn(
                  'rounded-full border px-1.5',
                  suggestionFit.overflow ? toneTokens.bad.chip : toneTokens.ok.chip,
                )}
              >
                {suggestionFit.overflow
                  ? t('production.lettererTranslate.meterOverflow', {
                      lines: suggestionFit.lines,
                      capacity: suggestionFit.capacity,
                    })
                  : t('production.lettererTranslate.meterFit', {
                      lines: suggestionFit.lines,
                      capacity: suggestionFit.capacity,
                    })}
              </span>
            )}
          </p>
          <p className='whitespace-pre-wrap text-stone-800'>{suggestion}</p>
          <div className='flex flex-wrap gap-1'>
            <Button size='sm' variant='secondary' onClick={() => onAcceptSuggestion(cell, false)}>
              {t('production.lettererTranslate.use')}
            </Button>
            <Button size='sm' variant='ghost' onClick={() => onAcceptSuggestion(cell, true)}>
              {t('production.lettererTranslate.editThenUse')}
            </Button>
            <Button size='sm' variant='ghost' onClick={() => onDropSuggestion(cell.key)}>
              {t('production.lettererTranslate.skip')}
            </Button>
          </div>
        </div>
      )}

      <textarea
        ref={(node) => registerInput(cell.key, node)}
        aria-label={label}
        placeholder={t('production.lettererTranslate.placeholder')}
        value={value}
        readOnly={readOnly}
        rows={2}
        onFocus={() => onSelect(cell.key)}
        onChange={(e) => onType(cell, e.target.value)}
        onBlur={() => onBlurCell(cell)}
        onKeyDown={(e) => onCellKeyDown(cell, e)}
        className='w-full rounded-md border border-stone-200/80 p-2 text-sm'
      />

      <p className='flex flex-wrap items-center justify-between gap-2 text-xs'>
        <span className={toneTokens[meter.tone].text}>{meter.text}</span>
        {!isEmpty && (
          <span className='text-stone-500'>
            {t('production.lettererTranslate.meterDetail', {
              chars: fit?.chars ?? 0,
              size: fontSize,
            })}
          </span>
        )}
      </p>

      {serverOverflow && (
        <div className='space-y-1 rounded-md bg-amber-50 p-2 text-xs text-amber-900'>
          <p className='flex items-start gap-1'>
            <TriangleAlert className='mt-0.5 h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            {serverOverflow.message}
          </p>
          {!readOnly && (
            <div className='flex gap-1'>
              <input
                aria-label={t('production.lettererTranslate.ackReason')}
                placeholder={t('production.lettererTranslate.ackReason')}
                value={ackReason}
                onChange={(e) => setAckReason(e.target.value)}
                className='min-w-0 flex-1 rounded border border-amber-300 bg-white px-2 py-1'
              />
              <Button
                size='sm'
                variant='warning'
                disabled={!ackReason.trim()}
                onClick={() => onAcknowledgeOverflow(cell, ackReason.trim())}
              >
                {t('production.lettererTranslate.ack')}
              </Button>
            </div>
          )}
        </div>
      )}

      {selected && !readOnly && (
        <div className='flex flex-wrap items-center gap-1.5 border-t border-stone-200/80 pt-2 text-xs'>
          {canSuggest && el.sourceText && (
            <Button
              size='sm'
              variant='ghost'
              disabled={suggesting[cell.key]}
              leadingIcon={<Languages className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={() => onSuggest(cell)}
            >
              {isEmpty
                ? t('production.lettererTranslate.machine')
                : t('production.lettererTranslate.machineAgain')}
            </Button>
          )}
          <span className='flex items-center gap-1'>
            <span className='text-stone-600'>{t('production.lettererTranslate.fontSize')}</span>
            <Button
              size='sm'
              variant='ghost'
              aria-label={t('production.lettererTranslate.fontSmaller')}
              disabled={fontSize - FONT_STEP < MIN_LETTERING_FONT_PX}
              onClick={() => onFontSize(cell, fontSize - FONT_STEP)}
            >
              <Minus className='h-3.5 w-3.5' aria-hidden='true' />
            </Button>
            <span className='w-10 text-center font-semibold text-stone-800'>
              {t('production.lettererTranslate.px', { n: fontSize })}
            </span>
            <Button
              size='sm'
              variant='ghost'
              aria-label={t('production.lettererTranslate.fontLarger')}
              disabled={fontSize + FONT_STEP > MAX_TEXT_FONT_PX}
              onClick={() => onFontSize(cell, fontSize + FONT_STEP)}
            >
              <Plus className='h-3.5 w-3.5' aria-hidden='true' />
            </Button>
          </span>
          {!isEmpty && !cell.isSfx && (
            <Button
              size='sm'
              variant='ghost'
              leadingIcon={<Wand2 className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={() => onFit(cell)}
            >
              {t('production.lettererTranslate.fit')}
            </Button>
          )}
          <Button size='sm' variant='ghost' onClick={() => onApplyFontToSameType(cell)}>
            {t('production.lettererTranslate.applyFontAll')}
          </Button>
          <span className='flex items-center gap-1'>
            <span className='text-stone-600'>{t('production.lettererTranslate.box')}</span>
            <Button size='sm' variant='ghost' onClick={() => onScaleBox(cell, 1 - BOX_STEP)}>
              {t('production.lettererTranslate.boxSmaller')}
            </Button>
            <Button size='sm' variant='ghost' onClick={() => onScaleBox(cell, 1 + BOX_STEP)}>
              {t('production.lettererTranslate.boxLarger')}
            </Button>
            {source && reshaped && (
              <Button
                size='sm'
                variant='ghost'
                leadingIcon={<RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />}
                onClick={() => onScaleBox(cell, null)}
              >
                {t('production.lettererTranslate.boxReset')}
              </Button>
            )}
          </span>
          {!el.sourceElementId && (
            <Button
              size='sm'
              variant='ghost'
              className='ml-auto'
              aria-label={t('production.lettererTranslate.remove')}
              leadingIcon={<Trash2 className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={() => onRemove(cell)}
            />
          )}
        </div>
      )}
    </li>
  );
};

export const TranslationLoadAlert: React.FC<{
  title: string;
  message?: string;
  onRetry: () => void;
}> = ({ title, message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <Alert
      tone='danger'
      title={title}
      action={
        <Button size='sm' variant='secondary' onClick={onRetry}>
          {t('production.retry')}
        </Button>
      }
    >
      {message}
    </Alert>
  );
};
