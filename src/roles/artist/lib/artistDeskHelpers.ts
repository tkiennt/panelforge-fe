import { translate } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import type { ChapterDto } from '@/services/chapter.service';
import type { BibleEntryDto } from '@/services/bible.service';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { FocusStageItem } from '@/app/FocusWorkspaceLayout';
import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import { getArtistStageKind } from '../utils/artistStage';
import { mapBibleCategory } from '@/shared/lib/bibleColoring';

export type PageStage = 'pencil' | 'ink' | 'lettering' | 'completed';
export { mapBibleCategory };

export { getDeterministicColor } from '@/shared/features/lettering/deskScript';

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

export interface PanelOverlayDisplayState {
  visible: boolean;
  showArtworksInPageMode: boolean;
  canSelectPanel: boolean;
}

/**
 * Quyết định hiển thị lớp khung PanelFrameOverlay trên bàn vẽ Artist.
 * Khi trang có khung và đã có ảnh cả trang, vẫn hiện nét viền khung (không che ảnh)
 * và cho phép chọn từng khung trừ bước Letter / vai Letterer hoặc khi trang chỉ đọc.
 */
export function resolvePanelOverlayDisplay(params: {
  panelCount: number;
  uploadMode: 'page' | 'panel';
  hasFullPageArtwork: boolean;
  isPageReadOnly: boolean;
  isLetterStage: boolean;
  isLettererRole: boolean;
}): PanelOverlayDisplayState {
  const {
    panelCount,
    uploadMode,
    hasFullPageArtwork,
    isPageReadOnly,
    isLetterStage,
    isLettererRole,
  } = params;
  if (panelCount <= 0) {
    return { visible: false, showArtworksInPageMode: false, canSelectPanel: false };
  }
  if (uploadMode === 'panel') {
    return {
      visible: true,
      showArtworksInPageMode: false,
      canSelectPanel: !isPageReadOnly,
    };
  }
  if (!hasFullPageArtwork) {
    // TASK-430: tab Cả trang khi chưa có ảnh nguyên trang -> ghép ảnh khung ở chế độ chỉ xem
    return {
      visible: true,
      showArtworksInPageMode: true,
      canSelectPanel: false,
    };
  }
  // Trang có khung + ảnh cả trang: giữ nguyên hành vi bước Letter / vai Letterer
  if (isLetterStage || isLettererRole) {
    return { visible: false, showArtworksInPageMode: false, canSelectPanel: false };
  }
  return {
    visible: true,
    showArtworksInPageMode: false,
    canSelectPanel: !isPageReadOnly,
  };
}

export type ArtworkVersionStripSlot = 'inspector' | 'bottom' | 'none';

/**
 * Chọn đúng một vị trí gắn ArtworkVersionStrip để không bao giờ hiện hai thanh cùng lúc.
 * Trang có khung vẫn hiện phiên bản cả trang khi chưa chọn khung nếu trang có bản vẽ cả trang.
 */
export function resolveArtworkVersionStripSlot(params: {
  hasChapterAndPage: boolean;
  isLettererRole: boolean;
  stageArtworks: ReadonlyArray<{ panelId?: string | null }>;
  panelCount: number;
  selectedPanelId: string | null;
  isSidebarDrawerOpen?: boolean;
}): ArtworkVersionStripSlot {
  const {
    hasChapterAndPage,
    isLettererRole,
    stageArtworks,
    panelCount,
    selectedPanelId,
    isSidebarDrawerOpen = false,
  } = params;
  if (!hasChapterAndPage || isLettererRole || stageArtworks.length === 0) {
    return 'none';
  }
  if (panelCount <= 0) {
    return 'bottom';
  }
  const hasPageLevelVersions = stageArtworks.some((v) => !v.panelId);
  if (!selectedPanelId && !hasPageLevelVersions) {
    return 'none';
  }
  return isSidebarDrawerOpen ? 'bottom' : 'inspector';
}

/**
 * Luật mặc định chọn tab 'page' hay 'panel' khi Artist chưa tự bấm chọn chế độ cho trang.
 * Trang có ảnh cả trang cùng công đoạn với createdAt >= mọi ảnh khung (và không có ảnh khung chờ lưu)
 * mặc định hiện ảnh cả trang để khớp bản Backend chọn khi phát hành.
 */
export function resolveDefaultArtworkUploadMode(params: {
  stageArtworks: ReadonlyArray<{ panelId?: string | null; createdAt?: string | null }>;
  hasPersistedPanels: boolean;
  hasPendingPanelUpload: boolean;
}): 'page' | 'panel' {
  const { stageArtworks, hasPersistedPanels, hasPendingPanelUpload } = params;
  if (!hasPersistedPanels) return 'page';
  if (hasPendingPanelUpload || stageArtworks.length === 0) return 'panel';

  let latestPageCreatedAt: number | null = null;
  let latestPanelCreatedAt: number | null = null;

  for (const art of stageArtworks) {
    const ts = art.createdAt ? Date.parse(art.createdAt) : Number.NaN;
    if (!art.panelId) {
      if (latestPageCreatedAt === null || (!Number.isNaN(ts) && ts > latestPageCreatedAt)) {
        latestPageCreatedAt = Number.isNaN(ts) ? Number.NEGATIVE_INFINITY : ts;
      }
    } else if (latestPanelCreatedAt === null || (!Number.isNaN(ts) && ts > latestPanelCreatedAt)) {
      latestPanelCreatedAt = Number.isNaN(ts) ? Number.NEGATIVE_INFINITY : ts;
    }
  }

  if (latestPageCreatedAt === null) return 'panel';
  if (latestPanelCreatedAt === null) return 'page';
  if (!Number.isFinite(latestPageCreatedAt)) return 'panel';
  if (!Number.isFinite(latestPanelCreatedAt)) return 'page';
  return latestPageCreatedAt >= latestPanelCreatedAt ? 'page' : 'panel';
}

interface StageArtworkRef {
  id: string;
  panelId?: string | null;
  versionNumber: number;
  createdAt?: string | null;
}

/**
 * Cảnh báo Vision chấm trên ảnh đã bị thay: trang có ảnh cả trang mới hơn, hoặc khung có phiên bản mới hơn.
 * Backend không tự chuyển các cảnh báo này sang Stale nên FE suy ra từ artwork của công đoạn đang xem.
 */
export function isDeviationOnReplacedArtwork(
  deviation: { panelId?: string | null; assetReferenceId?: string | null; detectedAt: string },
  stageArtworks: ReadonlyArray<StageArtworkRef>,
): boolean {
  if (!deviation.assetReferenceId) return false;
  const pageIsCurrent =
    resolveDefaultArtworkUploadMode({
      stageArtworks,
      hasPersistedPanels: true,
      hasPendingPanelUpload: false,
    }) === 'page';
  const scope = pageIsCurrent ? null : (deviation.panelId ?? null);
  const current = stageArtworks
    .filter((art) => (art.panelId ?? null) === scope)
    .reduce<StageArtworkRef | null>(
      (best, art) => (!best || art.versionNumber > best.versionNumber ? art : best),
      null,
    );
  if (!current || current.id === deviation.assetReferenceId) return false;
  return (
    stageArtworks.some((art) => art.id === deviation.assetReferenceId) ||
    Date.parse(current.createdAt ?? '') > Date.parse(deviation.detectedAt)
  );
}

interface VersionScopeRef {
  id: string;
  panelId?: string | null;
  versionNumber: number;
}

/**
 * Phiên bản nào đang hiện trong cột phải: `scoped` là dãy chính (mới nhất trước) của cả trang hoặc của
 * `scopePanelId`; `replaced` là ảnh riêng của khung đã bị ảnh cả trang thay.
 */
export function resolveVersionScope<T extends VersionScopeRef>(params: {
  versions: ReadonlyArray<T>;
  selectedPanelId: string | null;
  panels: ReadonlyArray<{ id: string; panelNumber: number; readingOrder?: number }>;
  pageIsCurrent: boolean;
}): { scoped: T[]; scopePanelId: string | null; replaced: T[] } {
  const { versions, selectedPanelId, panels, pageIsCurrent } = params;
  const newestFirst = (list: T[]) => list.sort((a, b) => b.versionNumber - a.versionNumber);
  const pageVersions = newestFirst(versions.filter((v) => !v.panelId));
  const versionsOf = (panelId: string) =>
    newestFirst(versions.filter((v) => v.panelId === panelId));
  const orderedPanelIds = [...panels]
    .sort((a, b) => (a.readingOrder || a.panelNumber) - (b.readingOrder || b.panelNumber))
    .map((p) => p.id);

  if (selectedPanelId) {
    const own = versionsOf(selectedPanelId);
    if (own.length > 0 && !(pageIsCurrent && pageVersions.length > 0)) {
      return { scoped: own, scopePanelId: selectedPanelId, replaced: [] };
    }
    return { scoped: pageVersions, scopePanelId: null, replaced: pageVersions.length ? own : [] };
  }
  if (pageVersions.length > 0) {
    return {
      scoped: pageVersions,
      scopePanelId: null,
      replaced: pageIsCurrent ? orderedPanelIds.flatMap(versionsOf) : [],
    };
  }
  const fallbackId =
    orderedPanelIds.find((id) => versions.some((v) => v.panelId === id)) ??
    versions.find((v) => v.panelId)?.panelId ??
    null;
  return {
    scoped: fallbackId ? versionsOf(fallbackId) : [],
    scopePanelId: fallbackId,
    replaced: [],
  };
}

export const DEFAULT_CANVAS_WIDTH_PX = 1200;
export const DEFAULT_CANVAS_HEIGHT_PX = 1697;
export const DEFAULT_CANVAS_HEIGHT_OVER_WIDTH = 1.414;

export interface CanvasPageFrame {
  widthPx: number;
  heightPx: number;
  aspectRatio: string;
  heightOverWidth: number;
  heightCss: string;
}

/**
 * Tính tỉ lệ và kích thước khung trang canvas theo kích thước thật widthPx/heightPx;
 * thiếu hoặc không hợp lệ thì về tỉ lệ mặc định 1/1.414.
 */
export function resolveCanvasPageFrame(
  pageWidthPx?: number | null,
  pageHeightPx?: number | null,
): CanvasPageFrame {
  const valid =
    typeof pageWidthPx === 'number' &&
    Number.isFinite(pageWidthPx) &&
    pageWidthPx > 0 &&
    typeof pageHeightPx === 'number' &&
    Number.isFinite(pageHeightPx) &&
    pageHeightPx > 0;

  if (!valid) {
    return {
      widthPx: DEFAULT_CANVAS_WIDTH_PX,
      heightPx: DEFAULT_CANVAS_HEIGHT_PX,
      aspectRatio: `1 / ${DEFAULT_CANVAS_HEIGHT_OVER_WIDTH}`,
      heightOverWidth: DEFAULT_CANVAS_HEIGHT_OVER_WIDTH,
      heightCss: `min(calc(100cqh - 1rem), calc((100cqw - 1rem) * ${DEFAULT_CANVAS_HEIGHT_OVER_WIDTH}))`,
    };
  }

  const rawRatio = pageHeightPx / pageWidthPx;
  // Làm tròn xuống 6 chữ số thập phân để chiều rộng tính theo aspect-ratio không bao giờ tràn vùng xem.
  const heightOverWidth = Math.max(0.000001, Math.floor(rawRatio * 1_000_000) / 1_000_000);

  return {
    widthPx: pageWidthPx,
    heightPx: pageHeightPx,
    aspectRatio: `${pageWidthPx} / ${pageHeightPx}`,
    heightOverWidth,
    heightCss: `min(calc(100cqh - 1rem), calc((100cqw - 1rem) * ${heightOverWidth}))`,
  };
}
