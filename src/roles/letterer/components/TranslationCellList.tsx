import React, { memo, useCallback, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Ban,
  Check,
  Languages,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  Type,
  Wand2,
  Waves,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert } from '@/shared/ui/Alert';
import { Button, IconButton } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Field';
import { Tabs } from '@/shared/ui/Tabs';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import type {
  EditionBalloonChangeRequestDto,
  ElementWarningDto,
  SfxSuggestionDto,
  TranslationDisposition,
  TranslationWorkspacePageDto,
} from '@/services/chapter-edition.service';
import type { BibleEntryDto } from '@/services/bible.service';
import { MIN_LETTERING_FONT_PX } from '@/shared/lib/lettering/letteringPrimitives';
import { MAX_TEXT_FONT_PX } from '@/shared/lib/lettering/textStyle';
import {
  SfxTranslationTools,
  type SfxApplyPatch,
} from '@/roles/letterer/components/SfxTranslationTools';
import { SfxAiSuggest } from '@/roles/letterer/components/SfxAiSuggest';
import { DeskMenu, DeskMenuItem, DeskMenuLabel } from '@/shared/ui/DeskMenu';
import {
  cellStyle,
  measureCell,
  sameShapeAsSource,
  TEXT_OVERFLOW,
  type CellFit,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';
import type { CellConflict } from '@/roles/letterer/hooks/useTranslationDesk';

const FONT_STEP = 2;
const BOX_STEP = 0.1;

type DispositionDraft = 'KeepOriginal' | 'NotApplicable';

/** Bóng đã bị đổi khung hoặc cỡ chữ so với bản gốc. */
const isReshaped = (cell: TranslationCell) => {
  const { source, element: el } = cell;
  return (
    source != null &&
    (source.x !== el.x ||
      source.y !== el.y ||
      source.width !== el.width ||
      source.height !== el.height ||
      (source.style?.fontSize ?? null) !== (el.style?.fontSize ?? null))
  );
};

/**
 * Công cụ dùng chung cho bóng đang chọn (cỡ chữ, khung, đổi lớp, cách xử lý):
 * một thanh ở đầu danh sách, chọn bóng rồi dùng.
 */
const SelectedBalloonTools: React.FC<{
  cell: TranslationCell | null;
  value: string;
  fit?: CellFit;
  handlers: TranslationCellHandlers;
  onDisposition: (kind: DispositionDraft) => void;
}> = ({ cell, value, fit, handlers, onDisposition }) => {
  const { t } = useTranslation();
  const el = cell?.element;
  const off = !cell;
  const fontSize = fit?.fontSize ?? 0;
  const isEmpty = !value.trim() && el?.disposition !== 'NotApplicable';
  return (
    <div
      data-testid='translation-balloon-tools'
      className='flex flex-wrap items-center gap-1 border-b border-studio-line-soft/60 pb-1.5 text-xs'
    >
      <span
        className={cn(
          'mr-1 rounded-none px-1.5 font-bold',
          cell ? 'bg-studio-ink text-studio-paper-pure' : 'bg-studio-track text-studio-ink-subtle',
        )}
        title={off ? t('production.lettererTranslate.toolsPickBalloon') : undefined}
      >
        {cell ? t('production.lettererTranslate.kCode', { n: cell.order }) : '—'}
      </span>
      <IconButton
        size='xs'
        variant='toolbar'
        aria-label={t('production.lettererTranslate.fontSmaller')}
        disabled={off || fontSize - FONT_STEP < MIN_LETTERING_FONT_PX}
        onClick={() => cell && handlers.onFontSize(cell, fontSize - FONT_STEP)}
        icon={<Minus className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <span className='w-9 text-center font-semibold text-studio-ink'>
        {off ? '—' : t('production.lettererTranslate.px', { n: fontSize })}
      </span>
      <IconButton
        size='xs'
        variant='toolbar'
        aria-label={t('production.lettererTranslate.fontLarger')}
        disabled={off || fontSize + FONT_STEP > MAX_TEXT_FONT_PX}
        onClick={() => cell && handlers.onFontSize(cell, fontSize + FONT_STEP)}
        icon={<Plus className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <IconButton
        size='xs'
        variant='toolbar'
        aria-pressed={Boolean(fit?.overflow)}
        aria-label={t('production.lettererTranslate.fit')}
        title={t('production.lettererTranslate.fit')}
        disabled={off || isEmpty || cell?.isSfx}
        onClick={() => cell && handlers.onFit(cell)}
        icon={<Wand2 className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <span aria-hidden='true' className='mx-0.5 h-4 w-px bg-studio-line-soft' />
      <IconButton
        size='xs'
        variant='toolbar'
        aria-label={t('production.lettererTranslate.boxSmaller')}
        title={t('production.lettererTranslate.boxSmaller')}
        disabled={off}
        onClick={() => cell && handlers.onScaleBox(cell, 1 - BOX_STEP)}
        icon={<Minimize2 className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <IconButton
        size='xs'
        variant='toolbar'
        aria-label={t('production.lettererTranslate.boxLarger')}
        title={t('production.lettererTranslate.boxLarger')}
        disabled={off}
        onClick={() => cell && handlers.onScaleBox(cell, 1 + BOX_STEP)}
        icon={<Maximize2 className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <IconButton
        size='xs'
        variant='toolbar'
        aria-label={t('production.lettererTranslate.boxReset')}
        title={t('production.lettererTranslate.boxReset')}
        disabled={!cell?.source || !isReshaped(cell)}
        onClick={() => cell && handlers.onScaleBox(cell, null)}
        icon={<RotateCcw className='h-3.5 w-3.5' aria-hidden='true' />}
      />
      <span className='ml-auto'>
        {cell && el ? (
          <DeskMenu
            menuClassName='rounded-none border-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10'
            label={<MoreHorizontal className='h-4 w-4' aria-hidden='true' />}
            ariaLabel={t('production.lettererTranslate.moreActions', { n: cell.order })}
            title={t('production.lettererTranslate.moreActionsTitle')}
            placement='bottom-end'
            testId='translation-balloon-more'
          >
            <DeskMenuItem
              icon={<Type className='h-3.5 w-3.5' aria-hidden='true' />}
              onSelect={() => handlers.onApplyFontToSameType(cell)}
            >
              {t('production.lettererTranslate.applyFontAll')}
            </DeskMenuItem>
            {handlers.onLayer && (
              <>
                <DeskMenuItem
                  icon={<ArrowUpToLine className='h-3.5 w-3.5' aria-hidden='true' />}
                  onSelect={() => handlers.onLayer?.(cell, 'front')}
                >
                  {t('production.lettererTranslate.bringToFront')}
                </DeskMenuItem>
                <DeskMenuItem
                  icon={<ArrowDownToLine className='h-3.5 w-3.5' aria-hidden='true' />}
                  onSelect={() => handlers.onLayer?.(cell, 'back')}
                >
                  {t('production.lettererTranslate.sendToBack')}
                </DeskMenuItem>
              </>
            )}
            {handlers.onDisposition && (
              <>
                <DeskMenuLabel>{t('production.lettererTranslate.disposition.label')}</DeskMenuLabel>
                {!!el.sourceText?.trim() && (
                  <DeskMenuItem
                    icon={<Lock className='h-3.5 w-3.5' aria-hidden='true' />}
                    onSelect={() => onDisposition('KeepOriginal')}
                  >
                    {t('production.lettererTranslate.disposition.KeepOriginal')}
                  </DeskMenuItem>
                )}
                <DeskMenuItem
                  icon={<Ban className='h-3.5 w-3.5' aria-hidden='true' />}
                  onSelect={() => onDisposition('NotApplicable')}
                >
                  {t('production.lettererTranslate.disposition.NotApplicable')}
                </DeskMenuItem>
              </>
            )}
            {!el.sourceElementId && (
              <DeskMenuItem
                tone='danger'
                icon={<Trash2 className='h-3.5 w-3.5' aria-hidden='true' />}
                onSelect={() => handlers.onRemove(cell)}
              >
                {t('production.lettererTranslate.remove')}
              </DeskMenuItem>
            )}
          </DeskMenu>
        ) : (
          <span className='text-studio-ink-subtle'>
            {t('production.lettererTranslate.toolsPickBalloon')}
          </span>
        )}
      </span>
    </div>
  );
};

export interface ChapterSearchHit {
  pageNumber: number;
  key: string;
  order: number;
  snippet: string;
}

/** Thao tác của một ô. Truyền bằng tham chiếu ổn định để ô không đổi gì thì không render lại khi gõ ô khác. */
const GLOSS_MAX = 40;

/** Chú thích SFX giữ gốc (plan 14 Q1): lưu khi rời ô hoặc Enter, không lưu từng phím. */
const GlossInput: React.FC<{ initial: string; onCommit: (gloss: string) => void }> = ({
  initial,
  onCommit,
}) => {
  const { t } = useTranslation();
  const [value, setValue] = React.useState(initial);
  const commit = () => {
    const next = value.trim();
    if (next !== initial.trim()) onCommit(next);
  };
  return (
    <label className='block space-y-1 text-xs'>
      <span className='font-semibold text-studio-ink-muted'>
        {t('production.lettererTranslate.gloss.label')}
      </span>
      <input
        type='text'
        value={value}
        maxLength={GLOSS_MAX}
        placeholder={t('production.lettererTranslate.gloss.placeholder')}
        data-testid='sfx-gloss-input'
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            commit();
          }
        }}
        className='w-full max-sm:min-h-10 rounded-none border border-studio-line-soft bg-studio-paper-pure px-2 py-1 text-sm text-studio-ink'
      />
      <span className='text-studio-ink-subtle'>
        {t('production.lettererTranslate.gloss.hint', { n: value.length, max: GLOSS_MAX })}
      </span>
    </label>
  );
};

export type TranslationCellHandlers = {
  onSelect: (key: string) => void;
  onHover: (key: string | null) => void;
  registerInput: (key: string, el: HTMLTextAreaElement | null) => void;
  onType: (cell: TranslationCell, text: string) => void;
  onBlurCell: (cell: TranslationCell) => void;
  /** Lưu ô đang sửa rồi bỏ chọn bóng. */
  onDone?: (cell: TranslationCell) => void;
  onCellKeyDown: (cell: TranslationCell, e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSuggest: (cell: TranslationCell) => void;
  onAcceptSuggestion: (cell: TranslationCell, focusAfter: boolean) => void;
  onDropSuggestion: (key: string) => void;
  onDisposition?: (
    cell: TranslationCell,
    disposition: TranslationDisposition,
    reason: string,
  ) => void;
  onUseMemory: (cell: TranslationCell, text: string) => void;
  onFontSize: (cell: TranslationCell, size: number) => void;
  onFit: (cell: TranslationCell) => void;
  onApplyFontToSameType: (cell: TranslationCell) => void;
  onScaleBox: (cell: TranslationCell, factor: number | null) => void;
  onRemove: (cell: TranslationCell) => void;
  /** Đổi lớp: đưa bóng lên trên cùng hoặc xuống dưới cùng. */
  onLayer?: (cell: TranslationCell, direction: 'front' | 'back') => void;
  onResolveConflict: (cell: TranslationCell, choice: 'mine' | 'server') => void;
  /** Ô SFX: dùng mục kho, đổi font SFX hoặc bậc cỡ. */
  onSfx?: (cell: TranslationCell, patch: SfxApplyPatch) => void;
  /** Ô SFX: gợi ý AI (TASK-14.9), dùng một chữ tương đương kèm vé, hoặc giữ gốc kèm chú thích. */
  onSuggestSfx?: (cell: TranslationCell) => Promise<SfxSuggestionDto>;
  onUseSfxOption?: (cell: TranslationCell, text: string, acceptanceToken: string) => void;
  onKeepSfxWithGloss?: (cell: TranslationCell, gloss: string) => void;
  /** Ô SFX: chép dáng chữ và góc xoay của SFX gốc sang bản dịch. */
  onCopyShape?: (cell: TranslationCell) => void;
  /** Ô SFX giữ gốc: chú thích nhỏ ('' = xoá). */
  onGloss?: (cell: TranslationCell, gloss: string) => void;
};

export interface TranslationCellListProps {
  page: TranslationWorkspacePageDto;
  cells: TranslationCell[];
  drafts: Record<string, string>;
  fits: Map<string, CellFit>;
  conflicts: Record<string, CellConflict>;
  selectedKey: string | null;
  readOnly: boolean;
  langName: string;
  /** Mã ngôn ngữ bản dịch và ngôn ngữ gốc, để tra kho SFX và lọc font theo hệ chữ. */
  lang?: string;
  originalLang?: string;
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
  onAcceptAllSuggestions: () => void;
  onDropAllSuggestions: () => void;
  handlers: TranslationCellHandlers;
  /** Chỗ cho "Dịch trang bằng AI" khi BE lên (TASK-10.5/10.7). */
  pageTools?: React.ReactNode;
  /** IMP-8.5: yêu cầu sửa của Editor còn mở, theo khoá ô (xem `balloonRequestsByCell`). */
  balloonRequests?: ReadonlyMap<string, EditionBalloonChangeRequestDto[]>;
}

/** Cột phải L12: danh sách ô dịch theo thứ tự đọc, nối hai chiều với bóng trên trang. */
export const TranslationCellList: React.FC<TranslationCellListProps> = (props) => {
  const {
    page,
    cells,
    drafts,
    fits,
    conflicts,
    selectedKey,
    readOnly,
    langName,
    terminology,
    reviewNote,
    canSuggest,
    suggestions,
    suggesting,
    search,
    searchScope,
    chapterHits,
    handlers,
    pageTools,
    balloonRequests,
  } = props;
  const { t } = useTranslation();
  const [dispositionDraft, setDispositionDraft] = useState<{
    key: string;
    kind: DispositionDraft;
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'untranslated' | 'overflow' | 'flagged' | 'stale'
  >('all');
  const needle = search.trim().toLocaleLowerCase();
  const selectedCell = cells.find((c) => c.key === selectedKey) ?? null;
  const closeDisposition = useCallback(() => setDispositionDraft(null), []);
  const filterCounts = {
    all: cells.length,
    untranslated: cells.filter(
      (c) =>
        c.element.disposition !== 'NotApplicable' &&
        !(drafts[c.key] ?? c.element.text ?? '').trim(),
    ).length,
    overflow: cells.filter((c) => Boolean(fits.get(c.key)?.overflow)).length,
    flagged: cells.filter((c) => Boolean(balloonRequests?.get(c.key)?.length)).length,
    stale: cells.filter((c) => Boolean(c.element.isSourceChanged)).length,
  };
  const matchesStatus = (c: TranslationCell) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'untranslated')
      return (
        c.element.disposition !== 'NotApplicable' && !(drafts[c.key] ?? c.element.text ?? '').trim()
      );
    if (statusFilter === 'overflow') return Boolean(fits.get(c.key)?.overflow);
    if (statusFilter === 'flagged') return Boolean(balloonRequests?.get(c.key)?.length);
    return Boolean(c.element.isSourceChanged);
  };
  const visible = cells.filter(
    (c) =>
      matchesStatus(c) &&
      (!needle ||
        searchScope !== 'page' ||
        [drafts[c.key] ?? c.element.text, c.element.sourceText].some((s) =>
          (s ?? '').toLocaleLowerCase().includes(needle),
        )),
  );
  const pendingSuggestions = cells.filter((c) => suggestions[c.key] !== undefined).length;
  const flaggedCells = cells.flatMap((cell) => {
    const requests = balloonRequests?.get(cell.key);
    return requests ? [{ cell, requests }] : [];
  });

  return (
    <div className='flex flex-col gap-3 p-3' data-testid='translation-sheet'>
      <div className='sticky top-0 z-10 -mx-3 -mt-3 space-y-2 border-b border-studio-line-soft/80 bg-studio-paper-pure px-3 py-2'>
        {!readOnly && (
          <SelectedBalloonTools
            cell={selectedCell}
            value={
              selectedCell ? (drafts[selectedCell.key] ?? selectedCell.element.text ?? '') : ''
            }
            fit={selectedCell ? fits.get(selectedCell.key) : undefined}
            handlers={handlers}
            onDisposition={(kind) =>
              selectedCell && setDispositionDraft({ key: selectedCell.key, kind })
            }
          />
        )}

        <div className='flex flex-wrap items-center gap-1.5'>
          <label className='flex min-w-28 max-sm:min-h-10 flex-1 items-center gap-1.5 rounded-none border border-studio-line-soft/80 bg-studio-paper-pure px-2 py-1 focus-within:border-studio-accent focus-within:ring-2 focus-within:ring-studio-accent'>
            <Search className='h-3.5 w-3.5 text-studio-ink-subtle' aria-hidden='true' />
            <input
              type='search'
              value={search}
              onChange={(e) => props.onSearchChange(e.target.value)}
              placeholder={t('production.lettererTranslate.searchPlaceholder')}
              aria-label={t('production.lettererTranslate.searchPlaceholder')}
              className='min-w-0 flex-1 bg-transparent text-xs focus:outline-none'
            />
          </label>
          <Tabs
            items={[
              { id: 'page', label: t('production.lettererTranslate.scopePage') },
              { id: 'chapter', label: t('production.lettererTranslate.scopeChapter') },
            ]}
            value={searchScope}
            onChange={(id) => props.onSearchScopeChange(id === 'chapter' ? 'chapter' : 'page')}
            aria-label={t('production.lettererTranslate.scopeAria')}
            className='shrink-0'
          />
        </div>

        {(statusFilter !== 'all' ||
          filterCounts.untranslated +
            filterCounts.overflow +
            filterCounts.flagged +
            filterCounts.stale >
            0) &&
          (!needle || searchScope === 'page') && (
            <div
              className='flex flex-wrap items-center gap-1'
              role='group'
              aria-label={t('production.lettererTranslate.filter.aria')}
            >
              {(
                [
                  ['all', filterCounts.all],
                  ['untranslated', filterCounts.untranslated],
                  ['overflow', filterCounts.overflow],
                  ['flagged', filterCounts.flagged],
                  ['stale', filterCounts.stale],
                ] as const
              )
                .filter(([id, count]) => id === 'all' || count > 0 || statusFilter === id)
                .map(([id, count]) => (
                  <button
                    key={id}
                    type='button'
                    data-testid={`translation-filter-${id}`}
                    aria-pressed={statusFilter === id}
                    onClick={() => setStatusFilter(id)}
                    className={cn(
                      'focus-ring border-b-2 px-2 py-1 text-xs font-medium transition-colors',
                      statusFilter === id
                        ? 'border-studio-ink text-studio-ink'
                        : 'border-transparent text-studio-ink-muted hover:bg-studio-hover',
                    )}
                  >
                    {t(`production.lettererTranslate.filter.${id}`)} {count > 0 && `(${count})`}
                  </button>
                ))}
            </div>
          )}
      </div>
      {reviewNote && (
        <div className='border-l-4 border-studio-danger/30 bg-studio-danger-soft px-3 py-2 text-xs text-studio-ink'>
          <p className={cn('font-semibold', toneTokens.bad.text)}>
            {t('production.lettererTranslate.reviewNoteTitle')}
          </p>
          <p className='mt-0.5 whitespace-pre-wrap'>{reviewNote}</p>
        </div>
      )}

      {flaggedCells.length > 0 && (
        <section
          aria-labelledby='balloon-requests-title'
          data-testid='balloon-requests'
          className='space-y-1.5 rounded-none border-l-2 border-studio-line-control p-2.5'
        >
          <h2 id='balloon-requests-title' className={cn('text-xs font-bold', toneTokens.bad.text)}>
            {t('production.lettererTranslate.balloonRequests.title', {
              count: flaggedCells.length,
            })}
          </h2>
          <ul className='space-y-1'>
            {flaggedCells.map(({ cell, requests }) => (
              <li key={cell.key}>
                <button
                  type='button'
                  onClick={() => props.onJump(page.pageNumber, cell.key)}
                  aria-label={t('production.lettererTranslate.balloonRequests.jump', {
                    n: cell.order,
                  })}
                  className='flex w-full items-baseline gap-2 border-b border-studio-line-soft py-2 text-left text-xs hover:bg-studio-hover'
                >
                  <span className='shrink-0 rounded-none bg-studio-ink px-1.5 font-bold text-studio-paper-pure'>
                    {t('production.lettererTranslate.kCode', { n: cell.order })}
                  </span>
                  <span className='min-w-0 text-studio-ink'>
                    {requests.map((r) => r.comment).join(' · ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {terminology.length > 0 && (
        <div className='flex flex-wrap items-center gap-1.5 text-xs'>
          <span className='font-semibold text-studio-ink-muted'>
            {t('production.lettererTranslate.terms')}
          </span>
          {terminology.map((entry) => (
            <span
              key={entry.id}
              title={entry.description}
              className='font-medium text-studio-ink-muted'
            >
              {entry.name}
            </span>
          ))}
        </div>
      )}

      {pageTools}

      {pendingSuggestions > 0 && !readOnly && (
        <div className='flex flex-wrap items-center gap-2 text-xs'>
          <span className='text-studio-ink-muted'>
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

      {needle && searchScope === 'chapter' ? (
        <ul className='space-y-1' aria-label={t('production.lettererTranslate.resultsAria')}>
          {chapterHits.length === 0 && (
            <li className='text-xs text-studio-ink-subtle'>
              {t('production.lettererTranslate.noResults')}
            </li>
          )}
          {chapterHits.map((hit) => (
            <li key={`${hit.pageNumber}-${hit.key}`}>
              <button
                type='button'
                onClick={() => props.onJump(hit.pageNumber, hit.key)}
                className='flex w-full items-baseline gap-2 border-b border-studio-line-soft py-2 text-left text-xs hover:bg-studio-hover'
              >
                <span className='shrink-0 font-semibold text-studio-ink-muted'>
                  {t('production.lettererTranslate.hitLabel', {
                    page: hit.pageNumber,
                    n: hit.order,
                  })}
                </span>
                <span className='truncate text-studio-ink-muted'>{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className='flex items-baseline justify-between gap-2'>
            <h2 className='text-xs font-bold text-studio-ink'>
              {t('production.lettererTranslate.groupTitle', {
                page: page.pageNumber,
                lang: langName,
              })}
            </h2>
          </div>
          {cells.length === 0 && (
            <p className='text-xs text-studio-ink-subtle'>
              {t('production.lettererTranslate.emptyPage')}
            </p>
          )}
          {(needle || statusFilter !== 'all') && visible.length === 0 && cells.length > 0 && (
            <p className='text-xs text-studio-ink-subtle'>
              {t('production.lettererTranslate.noResults')}
            </p>
          )}
          <ol>
            {visible.map((cell) => {
              const value = drafts[cell.key] ?? cell.element.text ?? '';
              return (
                <TranslationCellItem
                  key={cell.key}
                  cell={cell}
                  value={value}
                  fit={fits.get(cell.key)}
                  conflict={conflicts[cell.key]}
                  selected={selectedKey === cell.key}
                  readOnly={readOnly}
                  speaker={props.speakerName(cell)}
                  memory={value.trim() ? null : props.memoryFor(cell)}
                  canSuggest={canSuggest}
                  suggestion={suggestions[cell.key]}
                  isSuggesting={Boolean(suggesting[cell.key])}
                  serverOverflow={page.warnings.find(
                    (w) => w.elementId === cell.element.elementId && w.code === TEXT_OVERFLOW,
                  )}
                  lang={props.lang ?? 'en'}
                  originalLang={props.originalLang ?? 'vi'}
                  pageHeight={page.heightPx || 1800}
                  handlers={handlers}
                  requests={balloonRequests?.get(cell.key)}
                  disposition={dispositionDraft?.key === cell.key ? dispositionDraft.kind : ''}
                  onCloseDisposition={closeDisposition}
                />
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
};

interface ItemProps {
  cell: TranslationCell;
  value: string;
  fit?: CellFit;
  conflict?: CellConflict;
  selected: boolean;
  readOnly: boolean;
  speaker: string | null;
  memory: { text: string; pageNumber: number } | null;
  canSuggest: boolean;
  suggestion?: string;
  isSuggesting: boolean;
  serverOverflow?: ElementWarningDto;
  lang: string;
  originalLang: string;
  pageHeight: number;
  handlers: TranslationCellHandlers;
  requests?: EditionBalloonChangeRequestDto[];
  /** Cách xử lý đang chọn từ thanh công cụ bóng, chờ nhập lý do. */
  disposition: DispositionDraft | '';
  onCloseDisposition: () => void;
}

const TranslationCellItem = memo(function TranslationCellItem({
  cell,
  value,
  fit,
  conflict,
  selected,
  readOnly,
  speaker,
  memory,
  canSuggest,
  suggestion,
  isSuggesting,
  serverOverflow,
  lang,
  originalLang,
  pageHeight,
  handlers,
  requests,
  disposition,
  onCloseDisposition,
}: ItemProps) {
  const {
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
    onResolveConflict,
  } = handlers;
  const { t } = useTranslation();
  const el = cell.element;
  const [reason, setReason] = useState('');
  const isEmpty = !value.trim() && el.disposition !== 'NotApplicable';
  const source = cell.source;
  const reshaped = isReshaped(cell);
  const suggestionFit = suggestion !== undefined ? measureCell(suggestion, el) : null;
  const fontSize = fit?.fontSize ?? 0;
  const label = speaker
    ? t('production.lettererTranslate.cellAria', { n: cell.order, speaker })
    : t('production.lettererTranslate.cellAriaNoSpeaker', { n: cell.order });

  const meter = isEmpty
    ? { text: t('production.lettererTranslate.meterEmpty'), tone: 'todo' as const }
    : fit?.overflow
      ? {
          text: t('production.lettererTranslate.meterOverflow', {
            lines: fit.lines,
            capacity: fit.capacity,
          }),
          tone: 'warn' as const,
        }
      : cell.isSfx
        ? { text: t('production.lettererTranslate.meterSfx'), tone: 'ok' as const }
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
        'border-b border-studio-line-soft px-2 py-3 cursor-pointer space-y-1',
        selected && 'cursor-auto space-y-1.5 p-2.5',
        selected
          ? 'border-l-4 border-studio-ink bg-studio-hover'
          : conflict
            ? 'border-l-4 border-studio-accent'
            : requests
              ? 'border-l-4 border-studio-danger/30'
              : fit?.overflow
                ? 'border-l-4 border-studio-line-control'
                : 'border-studio-line-soft/80',
      )}
    >
      <div
        className={cn('flex items-center gap-1.5 text-xs', selected && 'flex-wrap')}
        title={
          el.providerUsed
            ? t('production.lettererTranslate.providerTitle', { provider: el.providerUsed })
            : undefined
        }
      >
        <span className='rounded-none bg-studio-ink px-1.5 font-bold text-studio-paper-pure'>
          {t('production.lettererTranslate.kCode', { n: cell.order })}
        </span>
        {speaker && <span className='font-semibold text-studio-ink'>{speaker}</span>}
        {!selected && (
          <span className='min-w-0 flex-1 truncate text-studio-ink-subtle'>
            {el.sourceText ?? t('production.lettererTranslate.addedBalloon')}
          </span>
        )}
        {cell.isSfx && (
          <span className='font-medium text-studio-ink-muted'>
            {t('production.lettererTranslate.sfxChip')}
          </span>
        )}
        {reshaped && (
          <span className='font-medium text-studio-ink-muted'>
            {t('production.lettererTranslate.reshaped')}
          </span>
        )}
        {el.isFallbackUsed && <span>{t('production.lettererTranslate.fallbackUsed')}</span>}
        {el.isHumanEdited && <span>{t('production.lettererTranslate.humanEdited')}</span>}
        {(el.disposition === 'KeepOriginal' || el.disposition === 'NotApplicable') && (
          <span title={el.dispositionReason ?? undefined}>
            {t(`production.lettererTranslate.disposition.${el.disposition}`)}
          </span>
        )}
      </div>
      {selected && (
        <p className='text-xs text-studio-ink-subtle'>
          {el.sourceText ?? t('production.lettererTranslate.addedBalloon')}
        </p>
      )}
      {requests && (
        <div
          data-testid={`translation-row-request-${cell.key}`}
          className='rounded-none border-l-2 border-studio-line-control px-2 py-1 text-xs text-studio-danger'
        >
          <p className='font-semibold'>
            {t('production.lettererTranslate.balloonRequests.rowTitle')}
          </p>
          {requests.map((r) => (
            <p key={r.id} className='whitespace-pre-wrap'>
              {r.comment}
            </p>
          ))}
        </div>
      )}

      {el.isSourceChanged && (
        <div className='rounded-none border-l-2 border-studio-line-control px-2 py-1 text-xs text-studio-accent-text'>
          <p className='font-semibold'>{t('production.lettererTranslate.staleTitle')}</p>
          <p>{t('production.lettererTranslate.staleNew', { text: source?.text ?? '—' })}</p>
        </div>
      )}
      {selected && !readOnly && disposition && (
        <div
          className='flex flex-wrap items-center gap-2 text-xs'
          data-testid='translation-disposition-reason'
        >
          <span className='font-semibold text-studio-ink-muted'>
            {t(`production.lettererTranslate.disposition.${disposition}`)}
          </span>
          <Input
            className='min-w-24 flex-1 rounded-none max-sm:min-h-10 text-xs'
            maxLength={500}
            value={reason}
            autoFocus
            aria-label={t('production.lettererTranslate.disposition.reason')}
            placeholder={t('production.lettererTranslate.disposition.reason')}
            onChange={(event) => setReason(event.currentTarget.value)}
          />
          <Button
            size='sm'
            variant='secondary'
            disabled={!reason.trim()}
            onClick={() => {
              handlers.onDisposition?.(cell, disposition, reason.trim());
              onCloseDisposition();
              setReason('');
            }}
          >
            {t('production.lettererTranslate.disposition.apply')}
          </Button>
          <Button
            size='sm'
            variant='ghost'
            onClick={() => {
              onCloseDisposition();
              setReason('');
            }}
          >
            {t('production.lettererTranslate.cancel')}
          </Button>
        </div>
      )}

      {selected && memory && !readOnly && (
        <p className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-subtle'>
          {t('production.lettererTranslate.memory', { page: memory.pageNumber, text: memory.text })}
          <Button size='sm' variant='ghost' onClick={() => onUseMemory(cell, memory.text)}>
            {t('production.lettererTranslate.use')}
          </Button>
        </p>
      )}

      {conflict && (
        <Alert
          className='rounded-none flex-wrap'
          tone='danger'
          title={t('production.lettererTranslate.conflictTitle')}
          action={
            !readOnly && (
              <div className='flex flex-wrap gap-1'>
                <Button size='sm' variant='danger' onClick={() => onResolveConflict(cell, 'mine')}>
                  {t('production.lettererTranslate.conflictUseMine')}
                </Button>
                <Button size='sm' variant='ghost' onClick={() => onResolveConflict(cell, 'server')}>
                  {t('production.lettererTranslate.conflictUseServer')}
                </Button>
              </div>
            )
          }
        >
          <p className='whitespace-pre-wrap'>
            {t('production.lettererTranslate.conflictServer', { text: el.text ?? '—' })}
          </p>
          <p className='whitespace-pre-wrap'>
            {t('production.lettererTranslate.conflictMine', {
              text: (conflict.mine.text ?? value) || '—',
            })}
          </p>
        </Alert>
      )}

      {selected && suggestion !== undefined && !readOnly && (
        <div className='space-y-1 rounded-none border-t border-studio-line-soft py-3 text-xs'>
          <p className='flex flex-wrap items-center gap-1.5'>
            <span className='font-medium text-studio-ink-muted'>
              {t('production.lettererTranslate.mtChip')}
            </span>
            {suggestionFit && (
              <span
                className={cn(
                  'font-medium',
                  suggestionFit.overflow ? 'text-studio-danger' : 'text-studio-ink-muted',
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
          <p className='whitespace-pre-wrap text-studio-ink'>{suggestion}</p>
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

      {selected ? (
        <>
          {readOnly ? (
            <div
              data-testid={`translation-readonly-text-${cell.key}`}
              className='w-full text-sm text-studio-ink whitespace-pre-wrap break-words'
            >
              {value || (
                <span className='italic text-studio-ink-subtle'>
                  {t('production.lettererTranslate.untranslatedMark')}
                </span>
              )}
            </div>
          ) : (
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
              className='w-full rounded-none border border-studio-line-soft/80 p-2 text-sm'
            />
          )}

          <p className='flex flex-wrap items-center justify-between gap-2 text-xs'>
            <span
              className={
                meter.tone === 'warn' ? 'text-studio-accent-text' : 'text-studio-ink-muted'
              }
            >
              {meter.text}
            </span>
            {!isEmpty && selected && (
              <span className='text-studio-ink-subtle'>
                {t('production.lettererTranslate.meterDetail', {
                  chars: fit?.chars ?? 0,
                  size: fontSize,
                })}
              </span>
            )}
          </p>
        </>
      ) : (
        <>
          {!isEmpty && (
            <p
              data-testid={`translation-row-preview-${cell.key}`}
              className={cn(
                'whitespace-pre-wrap text-sm text-studio-ink',
                !readOnly && 'line-clamp-2',
              )}
            >
              {value}
            </p>
          )}
          <p className='flex flex-wrap items-center justify-between gap-1.5 text-xs'>
            <span className='flex flex-wrap items-center gap-1.5'>
              <span
                className={
                  meter.tone === 'warn' ? 'text-studio-accent-text' : 'text-studio-ink-muted'
                }
              >
                {meter.text}
              </span>
              {suggestion !== undefined && !readOnly && (
                <span className='font-medium text-studio-ink-muted'>
                  {t('production.lettererTranslate.mtChip')}
                </span>
              )}
            </span>
            {!readOnly && fit?.overflow && !cell.isSfx && (
              <button
                type='button'
                data-testid={`translation-row-fit-${cell.key}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handlers.onFit(cell);
                }}
                className='inline-flex items-center gap-1 rounded-none border-l-2 border-studio-line-control px-1.5 py-0.5 text-xs font-medium text-studio-accent-text hover:bg-studio-hover'
              >
                <Wand2 className='h-3 w-3' aria-hidden='true' />
                {t('production.lettererTranslate.fit')}
              </button>
            )}
          </p>
        </>
      )}

      {selected && !readOnly && cell.isSfx && handlers.onSfx && (
        <SfxTranslationTools
          lang={lang}
          text={value}
          fontFamily={cellStyle(el).fontFamily}
          fontSize={cellStyle(el).fontSize}
          pageHeight={pageHeight}
          onApply={(patch) => handlers.onSfx?.(cell, patch)}
        />
      )}

      {selected &&
        !readOnly &&
        cell.isSfx &&
        canSuggest &&
        el.sourceElementId &&
        handlers.onSuggestSfx && (
          <SfxAiSuggest
            key={`${cell.key}-${el.version}`}
            request={() => handlers.onSuggestSfx!(cell)}
            onUse={(text, token) => handlers.onUseSfxOption?.(cell, text, token)}
            onKeepWithGloss={(gloss) => handlers.onKeepSfxWithGloss?.(cell, gloss)}
          />
        )}

      {selected && !readOnly && cell.isSfx && handlers.onCopyShape && !sameShapeAsSource(cell) && (
        <Button
          size='sm'
          variant='ghost'
          data-testid='sfx-copy-shape'
          title={t('production.lettererTranslate.copyShapeHint')}
          leadingIcon={<Waves className='h-3.5 w-3.5' aria-hidden='true' />}
          onClick={() => handlers.onCopyShape?.(cell)}
        >
          {t('production.lettererTranslate.copyShape')}
        </Button>
      )}

      {selected &&
        !readOnly &&
        cell.isSfx &&
        el.disposition === 'KeepOriginal' &&
        handlers.onGloss && (
          <GlossInput
            key={`${cell.key}-${el.version}`}
            initial={el.gloss ?? ''}
            onCommit={(g) => handlers.onGloss?.(cell, g)}
          />
        )}

      {serverOverflow && (
        <div className='space-y-1 rounded-none bg-studio-hover p-2 text-xs text-studio-accent-text'>
          <p className='flex items-start gap-1'>
            <TriangleAlert className='mt-0.5 h-3.5 w-3.5 shrink-0' aria-hidden='true' />
            {serverOverflow.message}
          </p>
        </div>
      )}

      {selected && !readOnly && (
        <div className='flex items-center gap-1 border-t border-studio-line-soft/80 pt-2 text-xs'>
          {canSuggest && el.sourceElementId && el.sourceText && (
            <Button
              size='sm'
              variant='ghost'
              disabled={isSuggesting}
              leadingIcon={<Languages className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={() => onSuggest(cell)}
            >
              {isEmpty
                ? t('production.lettererTranslate.machine')
                : t('production.lettererTranslate.machineAgain')}
            </Button>
          )}
          {handlers.onDone && (
            <Button
              size='sm'
              variant='secondary'
              className='ml-auto'
              leadingIcon={<Check className='h-3.5 w-3.5' aria-hidden='true' />}
              data-testid={`translation-cell-done-${cell.key}`}
              onClick={(e) => {
                // Không để click nổi lên thẻ ô (thẻ ô sẽ chọn lại bóng)
                e.stopPropagation();
                handlers.onDone?.(cell);
              }}
            >
              {t('production.lettererTranslate.done')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
});

export const TranslationLoadAlert: React.FC<{
  title: string;
  message?: string;
  onRetry: () => void;
}> = ({ title, message, onRetry }) => {
  const { t } = useTranslation();
  return (
    <Alert
      className='rounded-none flex-wrap'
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
