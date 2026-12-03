import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileText, Minus, MoreHorizontal, Plus, Search, Volume2 } from 'lucide-react';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import type { BibleEntityItem, ScriptLineItem } from './ArtistCanvaSidebar';
import type { ChapterPanelRef } from '@/shared/features/lettering/types';
import { displaySceneTitle, isDefaultVariant } from './scriptLabels';

export type { ChapterPanelRef };

type ScriptViewMode = 'current-page' | 'all';

export interface ArtistScriptReaderProps {
  scriptLines: ScriptLineItem[];
  chapterPanels?: ChapterPanelRef[];
  activePageNumber: number;
  isLoading?: boolean;
  bibleEntities: BibleEntityItem[];
  selectedPanelId?: string | null;
  selectedPanelNumber?: number | null;
  artworkPanelKeys: Set<string | number>;
  onSelectPanel?: (pageNumber: number, panelNumber: number) => void;
  width: number;
  onWidthChange: (width: number) => void;
}

interface PanelGroup {
  pageNumber: number;
  panelNumber: number;
  panelId?: string | null;
  direction?: string | null;
  lines: ScriptLineItem[];
}

const FONT_STEPS = [13, 14, 16] as const;
const FONT_STORAGE_KEY = 'pf.artist.scriptReader.fontStep';
const MIN_WIDTH = 320;
const MAX_WIDTH = 560;

function readFontStep(): number {
  try {
    const saved = localStorage.getItem(FONT_STORAGE_KEY);
    if (saved === null) return 1;
    const parsed = Number(saved);
    return Number.isInteger(parsed) && parsed >= 0 && parsed < FONT_STEPS.length ? parsed : 1;
  } catch {
    return 1;
  }
}

function formatNarrationMode(mode?: string, t?: (key: string) => string): string | null {
  if (!mode || mode === 'Present') return null;
  const lower = mode.toLowerCase();
  if (lower.includes('flashback')) return t ? t('scriptReader.narrationFlashback') : 'Hồi tưởng';
  if (lower.includes('inner') || lower.includes('monologue') || lower.includes('thought')) {
    return t ? t('scriptReader.narrationInner') : 'Độc thoại nội tâm';
  }
  if (lower.includes('voice') || lower.includes('narrat')) {
    return t ? t('scriptReader.narrationVoice') : 'Lời dẫn';
  }
  return null;
}

function lineKind(line: ScriptLineItem): 'sfx' | 'caption' | 'dialogue' | 'action' {
  const mode = (line.narrationMode || '').toLowerCase();
  if (mode.includes('sfx') || mode.includes('sound')) return 'sfx';
  if (mode.includes('caption') || mode.includes('narrat') || mode.includes('voice'))
    return 'caption';
  if (line.dialogueText) return 'dialogue';
  return 'action';
}

function matchesSearch(line: ScriptLineItem, query: string): boolean {
  const haystack = [
    line.dialogueText,
    line.stageDirection,
    line.characterName,
    line.sceneTitle,
    line.sceneSlugline,
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('vi');
  return haystack.includes(query.toLocaleLowerCase('vi'));
}

function mentionedEntities(lines: ScriptLineItem[], entities: BibleEntityItem[]) {
  const text = lines
    .flatMap((line) => [line.characterName, line.dialogueText, line.stageDirection])
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('vi');
  return entities.filter((entity) => text.includes(entity.name.toLocaleLowerCase('vi')));
}

const EntityChip: React.FC<{ entity: BibleEntityItem }> = ({ entity }) => (
  <span className='group/entity inline-flex'>
    <span
      tabIndex={0}
      className='inline-flex items-center gap-1.5 rounded-full border border-[var(--sb-border)] bg-[var(--sb-surface)] py-0.5 pl-0.5 pr-2 text-xs font-semibold text-[var(--sb-text)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]'
    >
      {entity.imageUrl ? (
        <AuthenticatedImage
          src={entity.imageUrl}
          alt=''
          width={20}
          height={20}
          className='size-5 shrink-0 rounded-full object-cover'
        />
      ) : (
        <span className='size-5 shrink-0 rounded-full bg-[var(--sb-hover)]' aria-hidden='true' />
      )}
      {entity.name}
    </span>
    <span className='pointer-events-none invisible absolute left-0 top-full z-50 mt-1 w-56 rounded-lg border border-[var(--sb-border)] bg-[var(--sb-popover,var(--sb-bg))] p-2 opacity-0 shadow-xl transition-opacity group-hover/entity:visible group-hover/entity:opacity-100 group-focus-within/entity:visible group-focus-within/entity:opacity-100'>
      {entity.imageUrl && (
        <AuthenticatedImage
          src={entity.imageUrl}
          alt={`Model sheet ${entity.name}`}
          className='mb-2 h-28 w-full rounded-md object-cover'
        />
      )}
      <strong className='block text-xs text-[var(--sb-text)]'>{entity.name}</strong>
      {entity.visualNotes[0] && (
        <span className='mt-1 block text-xs leading-relaxed text-[var(--sb-muted)]'>
          {entity.visualNotes[0]}
        </span>
      )}
    </span>
  </span>
);

/** Gộp số khung liên tiếp: [2, 3, 4, 7] → "2–4, 7". */
function formatPanelRanges(numbers: number[]): string {
  const ranges: Array<[number, number]> = [];
  numbers.forEach((number) => {
    const last = ranges[ranges.length - 1];
    if (last && number === last[1] + 1) last[1] = number;
    else ranges.push([number, number]);
  });
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ');
}

const ScriptLine: React.FC<{ line: ScriptLineItem; fontSize: number }> = ({ line, fontSize }) => {
  const { t } = useTranslation('artist');
  const kind = lineKind(line);
  const narrationMode = formatNarrationMode(line.narrationMode, t);
  const speaker =
    kind === 'caption' ? narrationMode || t('scriptReader.narrationVoice') : line.characterName;
  return (
    <div data-testid={`script-line-${line.id}`} className='space-y-2' style={{ fontSize }}>
      {line.stageDirection && (
        <p className='leading-relaxed text-[var(--sb-text)]'>{line.stageDirection}</p>
      )}
      {line.dialogueText && kind === 'sfx' && (
        <p className='flex items-center gap-2 pl-4 font-bold uppercase tracking-wider text-[var(--sb-accent)]'>
          <Volume2 className='h-4 w-4 shrink-0' aria-hidden='true' />
          {line.dialogueText}
        </p>
      )}
      {line.dialogueText && kind !== 'sfx' && (
        <div className='border-l-2 border-[var(--sb-border)] pl-3'>
          {speaker && (
            <div className='flex flex-wrap items-center gap-1.5 text-xs text-[var(--sb-muted)]'>
              <strong className='text-[var(--sb-text)]'>{speaker}</strong>
              {kind === 'dialogue' && !isDefaultVariant(line.characterVariant) && (
                <span data-testid={`script-line-variant-${line.id}`}>{line.characterVariant}</span>
              )}
              {kind === 'dialogue' && narrationMode && <span>({narrationMode})</span>}
            </div>
          )}
          <p className='leading-relaxed text-[var(--sb-text)]'>“{line.dialogueText}”</p>
        </div>
      )}
    </div>
  );
};

export const ArtistScriptReader: React.FC<ArtistScriptReaderProps> = ({
  scriptLines,
  chapterPanels,
  activePageNumber,
  isLoading = false,
  bibleEntities,
  selectedPanelId = null,
  selectedPanelNumber = null,
  artworkPanelKeys,
  onSelectPanel,
  width,
  onWidthChange,
}) => {
  const { t } = useTranslation('artist');
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<ScriptViewMode>('current-page');
  const [fontStep, setFontStep] = useState(readFontStep);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const selectedCardRef = useRef<HTMLElement | null>(null);

  const groups = useMemo(() => {
    const normalizedQuery = query.trim();
    const visibleLines = scriptLines.filter(
      (line) =>
        (!normalizedQuery || matchesSearch(line, normalizedQuery)) &&
        (viewMode === 'all' || line.pageNumber === activePageNumber),
    );
    const panelMap = new Map<string, PanelGroup>();

    // 1. Khởi tạo danh sách Panel từ chapterPanels (Left-join mô hình khung xương từ DB)
    if (chapterPanels && chapterPanels.length > 0) {
      chapterPanels
        .filter(
          (p) =>
            typeof p.pageNumber === 'number' &&
            p.pageNumber > 0 &&
            (viewMode === 'all' || p.pageNumber === activePageNumber),
        )
        .forEach((p) => {
          const pageNumber = p.pageNumber!;
          const panelNumber = p.panelNumber && p.panelNumber > 0 ? p.panelNumber : 0;
          const key = `${pageNumber}:${panelNumber}`;
          panelMap.set(key, {
            pageNumber,
            panelNumber,
            panelId: p.id,
            direction: p.direction ?? null,
            lines: [],
          });
        });
    }

    // 2. Điền scriptLines vào từng panel
    visibleLines
      .filter((line) => typeof line.pageNumber === 'number' && line.pageNumber > 0)
      .forEach((line) => {
        const pageNumber = line.pageNumber!;
        const panelNumber = line.panelNumber && line.panelNumber > 0 ? line.panelNumber : 0;
        const key = `${pageNumber}:${panelNumber}`;
        const group = panelMap.get(key) || {
          pageNumber,
          panelNumber,
          panelId: line.panelId ?? null,
          direction: null,
          lines: [],
        };
        group.lines.push(line);
        if (line.panelId && !group.panelId) group.panelId = line.panelId;
        panelMap.set(key, group);
      });

    // Nếu query tìm kiếm đang có, chỉ giữ các panel có dòng khớp hoặc có direction khớp
    let panelValues = [...panelMap.values()];
    if (normalizedQuery) {
      panelValues = panelValues.filter(
        (g) =>
          g.lines.length > 0 ||
          (g.direction &&
            g.direction.toLocaleLowerCase('vi').includes(normalizedQuery.toLocaleLowerCase('vi'))),
      );
    }

    const panels = panelValues.sort(
      (a, b) =>
        a.pageNumber - b.pageNumber ||
        (a.panelNumber === 0 ? 1 : b.panelNumber === 0 ? -1 : a.panelNumber - b.panelNumber),
    );
    const unpaged = visibleLines.filter(
      (line) => typeof line.pageNumber !== 'number' || line.pageNumber <= 0,
    );
    return { panels, unpaged: viewMode === 'all' ? unpaged : [] };
  }, [activePageNumber, chapterPanels, query, scriptLines, viewMode]);

  useEffect(() => {
    if (typeof selectedCardRef.current?.scrollIntoView !== 'function') return;
    let reduceMotion = false;
    try {
      reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      reduceMotion = true;
    }
    selectedCardRef.current.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
    });
  }, [selectedPanelId, selectedPanelNumber, activePageNumber, viewMode]);

  const changeFontStep = (next: number) => {
    const clamped = Math.max(0, Math.min(FONT_STEPS.length - 1, next));
    setFontStep(clamped);
    try {
      localStorage.setItem(FONT_STORAGE_KEY, String(clamped));
    } catch {
      // Reading preferences remain usable for this session when storage is unavailable.
    }
  };

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    const onMove = (moveEvent: PointerEvent) => {
      onWidthChange(
        Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, startWidth + startX - moveEvent.clientX)),
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const fontSize = FONT_STEPS[fontStep];
  const hasArtworkFor = (group: PanelGroup) => {
    const panelId = group.panelId || group.lines.find((line) => line.panelId)?.panelId;
    return (
      group.pageNumber === activePageNumber &&
      Boolean((panelId && artworkPanelKeys.has(panelId)) || artworkPanelKeys.has(group.panelNumber))
    );
  };
  const isSelectedGroup = (group: PanelGroup) => {
    const panelId = group.panelId || group.lines.find((line) => line.panelId)?.panelId;
    return (
      group.pageNumber === activePageNumber &&
      group.panelNumber > 0 &&
      Boolean(
        (selectedPanelId && panelId === selectedPanelId) ||
        (!selectedPanelId && selectedPanelNumber === group.panelNumber),
      )
    );
  };

  const pageNumbers = [...new Set(groups.panels.map((group) => group.pageNumber))];

  const renderPanel = (group: PanelGroup, previous?: PanelGroup) => {
    const selected = isSelectedGroup(group);
    const first = group.lines[0];
    const sceneTitle = displaySceneTitle(first?.sceneTitle);
    const showScene =
      Boolean(sceneTitle || first?.sceneSlugline) &&
      (!previous || first?.sceneId !== previous.lines[0]?.sceneId);
    const title =
      group.panelNumber > 0
        ? t('scriptReader.panelLabel', { number: group.panelNumber })
        : t('scriptReader.unassignedPanel');
    return (
      <React.Fragment key={`${group.pageNumber}:${group.panelNumber}`}>
        {showScene && (
          <div className='pt-2 text-xs text-[var(--sb-muted)]'>
            {sceneTitle && <p className='font-semibold'>{sceneTitle}</p>}
            {first?.sceneSlugline && <p>{first.sceneSlugline}</p>}
          </div>
        )}
        <section
          ref={selected ? selectedCardRef : undefined}
          className={`-mx-2 space-y-3 rounded-lg px-2 py-2 ${selected ? 'bg-[var(--sb-hover)]' : ''}`}
        >
          <button
            type='button'
            disabled={group.panelNumber <= 0 || !onSelectPanel}
            aria-current={selected ? 'true' : undefined}
            onClick={() => onSelectPanel?.(group.pageNumber, group.panelNumber)}
            data-testid={`script-panel-section-${group.pageNumber}-${group.panelNumber}`}
            className='focus-ring flex items-center gap-1.5 rounded text-sm font-bold text-[var(--sb-accent)] enabled:cursor-pointer enabled:hover:underline'
          >
            {title}
            {hasArtworkFor(group) && (
              <>
                <CheckCircle2 className='h-3.5 w-3.5' aria-hidden='true' />
                <span className='sr-only'>{t('scriptReader.hasArtwork')}</span>
              </>
            )}
          </button>
          {group.direction && (
            <p className='leading-relaxed text-[var(--sb-text)]' style={{ fontSize }}>
              {group.direction}
            </p>
          )}
          {group.lines.map((line) => (
            <ScriptLine key={line.id} line={line} fontSize={fontSize} />
          ))}
        </section>
      </React.Fragment>
    );
  };

  const renderPage = (pageNumber: number) => {
    const panels = groups.panels.filter((group) => group.pageNumber === pageNumber);
    const written = panels.filter((group) => group.direction || group.lines.length > 0);
    const blank = panels.filter((group) => !written.includes(group) && group.panelNumber > 0);
    const entities = mentionedEntities(
      panels.flatMap((group) => group.lines),
      bibleEntities,
    );
    return (
      <div key={pageNumber} className='space-y-2 pb-6'>
        <h3 className='text-base font-bold text-[var(--sb-text)]'>
          {t('scriptReader.pageHeading', { page: pageNumber })}
        </h3>
        {entities.length > 0 && (
          <div className='relative flex flex-wrap gap-1.5'>
            {entities.map((entity) => (
              <EntityChip key={entity.id} entity={entity} />
            ))}
          </div>
        )}
        {written.map((group, index) =>
          renderPanel(
            group,
            written
              .slice(0, index)
              .reverse()
              .find((other) => other.lines.length > 0),
          ),
        )}
        {blank.length > 0 && (
          <p
            data-testid={`script-blank-panels-${pageNumber}`}
            className='text-xs text-[var(--sb-muted)]'
          >
            {t('scriptReader.blankPanels', {
              panels: formatPanelRanges(blank.map((group) => group.panelNumber)),
            })}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      data-testid='canva-drawer-script'
      className='relative flex h-full flex-col overflow-hidden'
    >
      <div
        role='separator'
        aria-label={t('scriptReader.resizeAriaLabel')}
        aria-orientation='vertical'
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startResize}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          onWidthChange(
            Math.max(
              MIN_WIDTH,
              Math.min(MAX_WIDTH, width + (event.key === 'ArrowLeft' ? 16 : -16)),
            ),
          );
        }}
        className='absolute inset-y-0 left-0 z-40 w-2 cursor-ew-resize border-l border-transparent hover:border-[var(--sb-accent)] focus-visible:border-[var(--sb-accent)] focus-visible:outline-none'
      />

      <div className='shrink-0 space-y-2 border-b border-[var(--sb-border)] bg-[var(--sb-surface)] p-3 pl-4'>
        <div className='flex items-center gap-1.5'>
          <div className='mr-auto inline-flex rounded-lg bg-[var(--sb-bg)] p-0.5'>
            {(['current-page', 'all'] as const).map((mode) => (
              <button
                key={mode}
                type='button'
                data-testid={
                  mode === 'all' ? 'canva-script-mode-all' : 'canva-script-mode-current-page'
                }
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                  viewMode === mode
                    ? 'bg-[var(--sb-accent)] text-[var(--sb-bg)]'
                    : 'text-[var(--sb-muted)] hover:text-[var(--sb-text)]'
                }`}
              >
                {mode === 'all' ? t('scriptReader.allChapter') : t('scriptReader.currentPage')}
              </button>
            ))}
          </div>
          <button
            type='button'
            aria-label={t('scriptReader.searchLabel')}
            aria-expanded={searchOpen || Boolean(query)}
            data-testid='canva-script-search-toggle'
            onClick={() => {
              const isOpen = searchOpen || Boolean(query);
              if (isOpen) setQuery('');
              setSearchOpen(!isOpen);
            }}
            className={`rounded-md p-1.5 hover:bg-[var(--sb-hover)] ${searchOpen || query ? 'text-[var(--sb-accent)]' : 'text-[var(--sb-text)]'}`}
          >
            <Search className='h-4 w-4' aria-hidden='true' />
          </button>
          <button
            type='button'
            aria-label={t('scriptReader.moreOptions')}
            aria-expanded={menuOpen}
            data-testid='canva-script-more'
            onClick={() => setMenuOpen((open) => !open)}
            className={`rounded-md p-1.5 hover:bg-[var(--sb-hover)] ${menuOpen ? 'text-[var(--sb-accent)]' : 'text-[var(--sb-text)]'}`}
          >
            <MoreHorizontal className='h-4 w-4' aria-hidden='true' />
          </button>
        </div>

        {menuOpen && (
          <div className='flex items-center justify-between gap-2 rounded-md border border-[var(--sb-border)] bg-[var(--sb-bg)] px-2.5 py-1'>
            <span className='text-xs font-semibold text-[var(--sb-muted)]'>
              {t('scriptReader.fontSize')}
            </span>
            <span className='flex items-center'>
              <button
                type='button'
                aria-label={t('scriptReader.decreaseFontAriaLabel')}
                disabled={fontStep === 0}
                onClick={() => changeFontStep(fontStep - 1)}
                className='p-1.5 text-[var(--sb-text)] disabled:opacity-35'
              >
                <Minus className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
              <span className='text-xs font-bold text-[var(--sb-muted)]'>A</span>
              <button
                type='button'
                aria-label={t('scriptReader.increaseFontAriaLabel')}
                disabled={fontStep === FONT_STEPS.length - 1}
                onClick={() => changeFontStep(fontStep + 1)}
                className='p-1.5 text-[var(--sb-text)] disabled:opacity-35'
              >
                <Plus className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
            </span>
          </div>
        )}

        {(searchOpen || query) && (
          <label className='relative block'>
            <span className='sr-only'>{t('scriptReader.searchLabel')}</span>
            <Search
              className='absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sb-muted)]'
              aria-hidden='true'
            />
            <input
              type='search'
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setQuery('');
                  setSearchOpen(false);
                }
              }}
              placeholder={t('scriptReader.searchPlaceholder')}
              data-testid='canva-input-search-script'
              className='w-full rounded-lg border border-[var(--sb-border)] bg-[var(--sb-bg)] py-1.5 pl-8 pr-3 text-sm text-[var(--sb-text)] outline-none placeholder:text-[var(--sb-muted)] focus-visible:ring-2 focus-visible:ring-[var(--sb-accent)]'
            />
          </label>
        )}
      </div>

      <div
        data-testid='canva-script-manuscript-flow'
        className='custom-scrollbar flex-1 overflow-y-auto bg-[var(--sb-bg)] p-4'
      >
        {isLoading && (
          <p className='pb-2 text-xs text-[var(--sb-muted)]'>{t('scriptReader.loading')}</p>
        )}
        {groups.panels.length === 0 && groups.unpaged.length === 0 ? (
          <div className='py-10 text-center text-sm text-[var(--sb-muted)]'>
            <FileText className='mx-auto mb-2 h-6 w-6' aria-hidden='true' />
            <p>
              {query
                ? t('scriptReader.noMatch')
                : t('scriptReader.noScriptForPage', { page: activePageNumber })}
            </p>
            {viewMode === 'current-page' && !query && scriptLines.length > 0 && (
              <button
                type='button'
                onClick={() => setViewMode('all')}
                className='mt-3 font-semibold text-[var(--sb-accent)] underline-offset-2 hover:underline'
              >
                {t('scriptReader.viewAllChapter')}
              </button>
            )}
          </div>
        ) : (
          pageNumbers.map(renderPage)
        )}

        {groups.unpaged.length > 0 && (
          <section
            data-testid='script-unpaged-scenes'
            className='border-t border-[var(--sb-border)] pt-4'
          >
            <h3 className='mb-3 text-base font-bold text-[var(--sb-text)]'>
              {t('scriptReader.unpagedScenes')}
            </h3>
            <div className='space-y-3'>
              {groups.unpaged.map((line) => (
                <React.Fragment key={line.id}>
                  {displaySceneTitle(line.sceneTitle) && (
                    <div className='text-xs font-bold text-[var(--sb-accent)]'>
                      {displaySceneTitle(line.sceneTitle)}
                    </div>
                  )}
                  <ScriptLine line={line} fontSize={fontSize} />
                </React.Fragment>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
