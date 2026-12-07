import { translate } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import type { ChapterDto } from '@/services/chapter.service';
import type { BibleEntryDto } from '@/services/bible.service';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { FocusStageItem } from '@/app/FocusWorkspaceLayout';
import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getArtistStageKind } from '../utils/artistStage';
import { mapBibleCategory } from '@/shared/lib/bibleColoring';
export { mapBibleCategory };

export { getDeterministicColor } from '@/shared/features/lettering/deskScript';
import type { PageStage } from '../components/desk/ArtistPageSidebar';

export const getArtistChapterBlockKey = (chapter: ChapterDto): string | null => {
  const status = String(chapter.status);
  if (status === 'PreProduction' || status === '1') return 'chapterSelection.blockPreProduction';
  if (!chapter.isScriptFrozen) return 'chapterSelection.blockNotFrozen';
  return null;
};

export const DEFAULT_ARTIST_STAGES: FocusStageItem[] = [
  { id: 'stage-pencil', label: 'Pencil', key: 'pencil' },
  { id: 'stage-ink', label: 'Ink', key: 'ink' },
];

const DEFAULT_LETTER_STAGE: FocusStageItem = {
  id: 'stage-letter',
  label: 'Letter',
  key: 'lettering',
};

export function buildArtistFocusStages(
  stages: PipelineStageDto[],
  includeLettering = false,
): FocusStageItem[] {
  const enabled = [...stages]
    .filter((stage) => stage.isEnabled !== false)
    .sort((a, b) => a.stageOrder - b.stageOrder);
  const find = (kind: 'pencil' | 'ink' | 'color' | 'lettering') =>
    enabled.find((stage) => getArtistStageKind(stage) === kind);
  const pencil = find('pencil');
  const ink = find('ink');
  const color = find('color');
  const lettering = includeLettering
    ? find('lettering') ||
      enabled.find((stage) => {
        const name = stage.name.toLowerCase();
        return (
          stageKindOf(stage.name) === 'letter' ||
          name.includes('dialogue') ||
          name.includes('thoại')
        );
      })
    : undefined;

  return [
    { id: pencil?.id || 'stage-pencil', label: 'Pencil', key: 'pencil' },
    { id: ink?.id || 'stage-ink', label: 'Ink', key: 'ink' },
    ...(color ? [{ id: color.id, label: 'Color', key: 'color' }] : []),
    ...(includeLettering
      ? [{ ...DEFAULT_LETTER_STAGE, id: lettering?.id || DEFAULT_LETTER_STAGE.id }]
      : []),
  ];
}

// Placeholder sheets shown before a chapter's real pages load (B5 at 600 dpi).
export const DEFAULT_INITIAL_PAGES: PageDto[] = Array.from({ length: 6 }, (_, i) => ({
  id: `page-default-${i + 1}`,
  chapterId: 'chap-1',
  pageNumber: i + 1,
  layoutFormat: 'B5',
  widthPx: 1200,
  heightPx: 1800,
  dpi: 600,
  elementsCount: 0,
}));

export function localizeArtistStageLabel(stage: Pick<PipelineStageDto, 'name' | 'slug'>): string {
  const kind = getArtistStageKind(stage);
  if (kind === 'pencil') return 'Pencil';
  if (kind === 'ink') return 'Ink';
  if (kind === 'lettering') return 'Letter';

  const lower = `${stage.slug || ''} ${stage.name || ''}`.toLowerCase();
  if (lower.includes('letter') || lower.includes('dialogue') || lower.includes('thoại'))
    return 'Letter';
  if (lower.includes('ink') || lower.includes('mực') || lower.includes('nét')) return 'Ink';
  if (['pencil', 'chì', 'layout', 'bố cục', 'sketch'].some((k) => lower.includes(k)))
    return 'Pencil';

  const boardKind = stageKindOf(stage.name || '');
  if (boardKind === 'letter') return 'Letter';
  if (boardKind === 'ink') return 'Ink';
  if (boardKind === 'pencil') return 'Pencil';

  const cleaned = (stage.name || '').replace(/\s*\([A-Za-z0-9\s/-]+\)\s*/g, '').trim();
  return cleaned || 'Pencil';
}

export function resolveStageKey(stage: Pick<PipelineStageDto, 'name' | 'slug'>): PageStage {
  const kind = getArtistStageKind(stage);
  if (kind === 'ink' || kind === 'color') return 'ink';
  if (kind === 'lettering') return 'lettering';
  const boardKind = stageKindOf(stage.name || '');
  if (boardKind === 'letter') return 'lettering';
  if (boardKind === 'color') return 'ink';
  return 'pencil';
}

export function getBibleCategoryTag(cat: string | number, subtitle?: string | null): string {
  if (subtitle?.trim()) return subtitle.trim();
  const s = String(cat).toLowerCase();
  if (s.includes('char') || s === '0' || s === '1')
    return translate('artist.bibleCategory.character');
  if (s.includes('loc') || s === '2') return translate('artist.bibleCategory.location');
  if (s.includes('style') || s === '4') return translate('artist.bibleCategory.style');
  if (s.includes('prop') || s === '3') return translate('artist.bibleCategory.prop');
  return translate('artist.bibleCategory.world');
}

const ATTRIBUTE_LABEL_KEYS: Record<string, string> = {
  appearance: 'artist.bibleAttributes.appearance',
  costume: 'artist.bibleAttributes.costume',
  hair: 'artist.bibleAttributes.hair',
  eyes: 'artist.bibleAttributes.eyes',
  height: 'artist.bibleAttributes.height',
  weapon: 'artist.bibleAttributes.weapon',
  distinguishingMarks: 'artist.bibleAttributes.distinguishingMarks',
  personality: 'artist.bibleAttributes.personality',
  role: 'artist.bibleAttributes.role',
  atmosphere: 'artist.bibleAttributes.atmosphere',
  architecture: 'artist.bibleAttributes.architecture',
};

const parseJsonObject = (raw?: string | null): Record<string, any> | null => {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

export function extractBibleVisualDetails(entry: BibleEntryDto): {
  visualNotes: string[];
  gallery?: Array<{ url: string; label?: string }>;
} {
  const notes: string[] = [];
  let gallery: Array<{ url: string; label?: string }> | undefined;

  // Unlocked entries keep details on the entry; locked ones only on the effective revision snapshot.
  let details = parseJsonObject(entry.detailsJson);
  if (!details && entry.effectiveRevision?.snapshotJson) {
    const snap = parseJsonObject(entry.effectiveRevision.snapshotJson);
    details = parseJsonObject(snap?.DetailsJson || snap?.detailsJson) || snap;
  }
  if (!details) return { visualNotes: notes };

  if (Array.isArray(details.visualNotes)) {
    details.visualNotes.forEach((n: unknown) => {
      if (typeof n === 'string' && n.trim()) notes.push(n.trim());
    });
  }

  if (details.attributes && typeof details.attributes === 'object') {
    Object.entries(details.attributes).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        const label = ATTRIBUTE_LABEL_KEYS[k] ? translate(ATTRIBUTE_LABEL_KEYS[k]) : k;
        notes.push(`${label}: ${v.trim()}`);
      } else if (Array.isArray(v)) {
        v.forEach((item) => {
          if (typeof item === 'string' && item.trim()) notes.push(item.trim());
        });
      }
    });
  }

  if (Array.isArray(details.turnaroundGallery)) {
    const mapped = details.turnaroundGallery
      .filter((g: any) => g && typeof g.url === 'string' && g.url.trim())
      .map((g: any) => ({ url: g.url, label: g.label || g.angle || undefined }));
    if (mapped.length > 0) gallery = mapped;
  }

  return { visualNotes: notes, gallery };
}

export interface PageMissingPanelInfo {
  isMissing: boolean;
  noPanels: boolean;
  missingCount: number;
}

/**
 * Checks whether a page has panels and artwork for every panel in stages that require complete artwork.
 */
export function getPageMissingPanelInfo(
  pageId: string | null | undefined,
  stageKey: string | undefined,
  panelsByPageId: Record<string, Array<{ id: string }>>,
  panelArtworksByPageId: Record<string, Record<string, unknown>>,
): PageMissingPanelInfo {
  const requiresCompletePageArtwork =
    stageKey === 'pencil' || stageKey === 'ink' || stageKey === 'color';
  if (!requiresCompletePageArtwork || !pageId) {
    return { isMissing: false, noPanels: false, missingCount: 0 };
  }
  const pagePanels = panelsByPageId[pageId] ?? [];
  if (pagePanels.length === 0) {
    return { isMissing: true, noPanels: true, missingCount: 0 };
  }
  const pageArtworks = panelArtworksByPageId[pageId] ?? {};
  const missingCount = pagePanels.filter((panel) => !pageArtworks[panel.id]).length;
  return {
    isMissing: missingCount > 0,
    noPanels: false,
    missingCount,
  };
}
