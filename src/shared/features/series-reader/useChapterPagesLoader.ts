import { useCallback, useMemo, useRef, useState } from 'react';
import { pageService, type PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, PanelDto, TaskGridDto, TaskGridStageDto } from '@/types';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Kiểm tra điểm (x, y) có nằm trong (hoặc trên cạnh) đa giác hay không (ray-casting).
 * Dùng cho panel cắt chéo có `corners` chuẩn hoá 0–1 trong boundingBox.
 */
export function pointInPolygon(x: number, y: number, polygon: ReadonlyArray<Point2D>): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    // Điểm nằm ngay trên cạnh đa giác được tính là nằm trong
    const dx = xj - xi;
    const dy = yj - yi;
    const cross = (y - yi) * dx - (x - xi) * dy;
    if (
      Math.abs(cross) < 1e-6 &&
      x >= Math.min(xi, xj) - 1e-6 &&
      x <= Math.max(xi, xj) + 1e-6 &&
      y >= Math.min(yi, yj) - 1e-6 &&
      y <= Math.max(yi, yj) + 1e-6
    ) {
      return true;
    }

    const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Tìm Panel chứa điểm chuẩn hoá (nx, ny) ∈ [0, 1] trên trang, khớp quy ước `parseBoundingBox` + `corners`.
 * Khi các khung chồng nhau (vd khung lồng / inset), ưu tiên khung diện tích nhỏ hơn.
 */
export function findPanelAtPoint(
  panels: ReadonlyArray<PanelDto>,
  nx: number,
  ny: number,
  pageWidth = 1200,
  pageHeight = 1800,
): PanelDto | null {
  if (!panels.length || nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
  let best: { panel: PanelDto; area: number; order: number } | null = null;

  for (let i = 0; i < panels.length; i++) {
    const panel = panels[i];
    const box = parseBoundingBox(panel.boundingBox, pageWidth, pageHeight);
    const bx = box.percentX / 100;
    const by = box.percentY / 100;
    const bw = box.percentW / 100;
    const bh = box.percentH / 100;
    if (bw <= 0 || bh <= 0) continue;
    if (nx < bx || nx > bx + bw || ny < by || ny > by + bh) continue;

    if (box.corners && box.corners.length >= 3) {
      const lx = (nx - bx) / bw;
      const ly = (ny - by) / bh;
      if (!pointInPolygon(lx, ly, box.corners)) continue;
    }

    const area = bw * bh;
    if (
      !best ||
      area < best.area - 1e-6 ||
      (Math.abs(area - best.area) <= 1e-6 && i > best.order)
    ) {
      best = { panel, area, order: i };
    }
  }

  return best?.panel ?? null;
}

const LATEST_STAGE_KEY = '__latest__';
/** Khớp biên tái sử dụng link tải ngắn hạn 5 phút (BR-16) trong artwork.service.ts. */
const STAGE_CACHE_TTL_MS = 240_000;

export interface LoadedReaderPage {
  page: PageDto;
  /** Danh sách Panel trên trang, xếp theo readingOrder (fallback panelNumber). */
  panels: PanelDto[];
  /** URL ảnh cả trang (chỉ lấy AssetReference không gắn panelId). */
  imageUrl: string | null;
  assetReferenceId: string | null;
  /** Bản artwork mới nhất cho từng panelId (đã lọc theo công đoạn đang chọn). */
  panelArtworks: Record<string, AssetReferenceDto>;
  /** URL ảnh từng panel đã nạp sẵn (dùng khi trang chỉ có ảnh panel, không có ảnh cả trang). */
  panelImageUrls: Record<string, string>;
  /** pipelineStageId của bản artwork đang hiển thị; null khi trang chưa có ảnh. */
  artworkStageId: string | null;
  /** Nhãn công đoạn của ảnh đang xem (hoặc công đoạn hiện tại ở chế độ "Mới nhất" khi chưa có ảnh). */
  currentStageName: string | null;
  /** Công đoạn hiện tại của trang trên lưới (thông tin phụ khi khung trống). */
  progressStageName: string | null;
}

export interface LoadedChapterData {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  pages: LoadedReaderPage[];
  taskGrid: TaskGridDto | null;
  error?: string;
}

interface ChapterMeta {
  pages: PageDto[];
  taskGrid: TaskGridDto | null;
  panelsByPageId: Record<string, PanelDto[]>;
}

interface StagePagesEntry {
  status: 'idle' | 'loading' | 'loaded' | 'error';
  pages: LoadedReaderPage[];
  loadedAt?: number;
  error?: string;
}

/** Lọc các công đoạn cấp Page đang bật của series, xếp theo stageOrder (không ghi cứng tên). */
export function getReadablePageStages(
  stages: TaskGridStageDto[] | null | undefined,
): TaskGridStageDto[] {
  if (!stages || stages.length === 0) return [];
  return [...stages]
    .filter((s) => s.isEnabled && s.granularity === 'Page')
    .sort((a, b) => a.stageOrder - b.stageOrder);
}

function compareArtworkRecency(
  a: AssetReferenceDto,
  b: AssetReferenceDto,
  stageOrderById?: ReadonlyMap<string, number>,
): number {
  if (stageOrderById) {
    const soDiff =
      (stageOrderById.get(b.pipelineStageId) ?? -1) - (stageOrderById.get(a.pipelineStageId) ?? -1);
    if (soDiff !== 0) return soDiff;
  }
  const vDiff = (b.versionNumber ?? 0) - (a.versionNumber ?? 0);
  if (vDiff !== 0) return vDiff;
  return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
}

/** Chọn bản vẽ cả trang mới nhất (`!panelId`), tuỳ chọn lọc theo stageId. Không lấy ảnh panel kéo giãn ra cả trang. */
export function pickLatestPageArtwork(
  artworks: AssetReferenceDto[],
  stageId?: string | null,
  stageOrderById?: ReadonlyMap<string, number>,
): AssetReferenceDto | null {
  if (!artworks || artworks.length === 0) return null;
  const scoped = stageId ? artworks.filter((a) => a.pipelineStageId === stageId) : artworks;
  const fullPage = scoped.filter((a) => !a.panelId);
  if (fullPage.length === 0) return null;
  return [...fullPage].sort((a, b) => compareArtworkRecency(a, b, stageOrderById))[0];
}

/** Chọn bản vẽ mới nhất của từng panel (`panelId != null`), tuỳ chọn lọc theo stageId. */
export function pickLatestPanelArtworks(
  artworks: AssetReferenceDto[],
  stageId?: string | null,
  stageOrderById?: ReadonlyMap<string, number>,
): Record<string, AssetReferenceDto> {
  const result: Record<string, AssetReferenceDto> = {};
  if (!artworks || artworks.length === 0) return result;
  const scoped = stageId ? artworks.filter((a) => a.pipelineStageId === stageId) : artworks;
  for (const art of scoped) {
    if (!art.panelId) continue;
    const prev = result[art.panelId];
    if (!prev || compareArtworkRecency(art, prev, stageOrderById) < 0) {
      result[art.panelId] = art;
    }
  }
  return result;
}

function resolveCurrentStageName(pageId: string, grid: TaskGridDto | null): string | null {
  if (!grid || grid.stages.length === 0) return null;
  const stageOrder = new Map(grid.stages.map((s) => [s.id, s]));
  const pageTasks = grid.tasks
    .filter((t) => t.pageId === pageId && t.status !== 'Cancelled')
    .sort((a, b) => {
      const sa = stageOrder.get(a.pipelineStageId)?.stageOrder ?? 0;
      const sb = stageOrder.get(b.pipelineStageId)?.stageOrder ?? 0;
      return sb - sa;
    });

  const active =
    pageTasks.find((t) =>
      ['InProgress', 'Submitted', 'UnderReview', 'ReworkRequired'].includes(String(t.status)),
    ) ??
    pageTasks.find((t) => String(t.status) === 'Approved') ??
    pageTasks[0];

  if (!active) return null;
  return stageOrder.get(active.pipelineStageId)?.name ?? null;
}

/** Tên công đoạn hiển thị ở góc trang — luôn khớp công đoạn của ảnh đang xem. */
export function resolveDisplayedStageName(
  artworkStageId: string | null,
  pageId: string,
  grid: TaskGridDto | null,
  selectedStageId: string | null,
): string | null {
  const stageById = new Map((grid?.stages ?? []).map((s) => [s.id, s.name]));
  if (artworkStageId) {
    return (
      stageById.get(artworkStageId) ??
      (selectedStageId
        ? (stageById.get(selectedStageId) ?? null)
        : resolveCurrentStageName(pageId, grid))
    );
  }
  if (selectedStageId) return null;
  return resolveCurrentStageName(pageId, grid);
}

export function useChapterPagesLoader(selectedStageId: string | null = null) {
  const [metaByChapter, setMetaByChapter] = useState<Record<string, ChapterMeta>>({});
  const [stageEntries, setStageEntries] = useState<Record<string, StagePagesEntry>>({});

  const metaByChapterRef = useRef<Record<string, ChapterMeta>>({});
  const stageEntriesRef = useRef<Record<string, StagePagesEntry>>({});
  const inFlightRef = useRef<Set<string>>(new Set());
  const selectedStageIdRef = useRef<string | null>(selectedStageId);
  selectedStageIdRef.current = selectedStageId;

  const loadChapter = useCallback(
    async (chapterId: string, force = false, stageIdOverride?: string | null) => {
      if (!chapterId) return;
      const effectiveStageId =
        stageIdOverride !== undefined ? stageIdOverride : selectedStageIdRef.current;
      const stageKey = effectiveStageId || LATEST_STAGE_KEY;
      const cacheKey = `${chapterId}::${stageKey}`;

      if (!force && inFlightRef.current.has(cacheKey)) return;
      if (!force) {
        const cached = stageEntriesRef.current[cacheKey];
        if (
          cached?.status === 'loaded' &&
          cached.loadedAt != null &&
          Date.now() - cached.loadedAt < STAGE_CACHE_TTL_MS
        ) {
          return;
        }
      }

      inFlightRef.current.add(cacheKey);
      setStageEntries((prev) => {
        const nextEntry: StagePagesEntry = {
          status: 'loading',
          pages: prev[cacheKey]?.pages ?? [],
        };
        const next = { ...prev, [cacheKey]: nextEntry };
        stageEntriesRef.current = next;
        return next;
      });

      try {
        let meta = !force ? metaByChapterRef.current[chapterId] : undefined;
        if (!meta) {
          const [pagesRaw, grid] = await Promise.all([
            pageService.getPagesByChapter(chapterId).catch(() => [] as PageDto[]),
            assignmentService.getTaskGrid(chapterId).catch(() => null),
          ]);
          const sortedPages = [...pagesRaw].sort((a, b) => a.pageNumber - b.pageNumber);
          const panelsPerPage = await Promise.all(
            sortedPages.map((pg) =>
              typeof panelService?.getPanelsByPage === 'function'
                ? panelService.getPanelsByPage(pg.id).catch(() => [] as PanelDto[])
                : Promise.resolve([] as PanelDto[]),
            ),
          );
          const panelsByPageId: Record<string, PanelDto[]> = {};
          sortedPages.forEach((pg, idx) => {
            panelsByPageId[pg.id] = [...panelsPerPage[idx]].sort(
              (a, b) => a.readingOrder - b.readingOrder || a.panelNumber - b.panelNumber,
            );
          });
          meta = {
            pages: sortedPages,
            taskGrid: grid,
            panelsByPageId,
          };
          metaByChapterRef.current = { ...metaByChapterRef.current, [chapterId]: meta };
          setMetaByChapter((prev) => ({ ...prev, [chapterId]: meta! }));
        }

        const stageOrderById = new Map(
          (meta.taskGrid?.stages ?? []).map((s) => [s.id, s.stageOrder]),
        );

        const resolvedPages: LoadedReaderPage[] = await Promise.all(
          meta.pages.map(async (page) => {
            const artworks = await (
              effectiveStageId
                ? artworkService.getArtworks(chapterId, page.id, effectiveStageId)
                : artworkService.getArtworks(chapterId, page.id)
            ).catch(() => []);
            const panels = meta.panelsByPageId[page.id] ?? [];
            const latestFullPage = pickLatestPageArtwork(
              artworks,
              effectiveStageId,
              stageOrderById,
            );
            const panelArtworks = pickLatestPanelArtworks(
              artworks,
              effectiveStageId,
              stageOrderById,
            );

            let imageUrl: string | null = null;
            const panelImageUrls: Record<string, string> = {};

            if (latestFullPage) {
              const access = await artworkService
                .getArtworkAccessLink(chapterId, latestFullPage.id)
                .catch(() => null);
              if (access?.url) {
                imageUrl = resolveArtworkUrl(access.url);
              }
            } else if (panels.length > 0 && Object.keys(panelArtworks).length > 0) {
              // Trang chỉ có ảnh panel, không có ảnh cả trang: nạp đủ ảnh panel để ghép theo boundingBox
              await Promise.all(
                panels.map(async (pnl) => {
                  const art = panelArtworks[pnl.id];
                  if (!art) return;
                  const access = await artworkService
                    .getArtworkAccessLink(chapterId, art.id)
                    .catch(() => null);
                  if (access?.url) {
                    panelImageUrls[pnl.id] = resolveArtworkUrl(access.url);
                  }
                }),
              );
            }

            const representativeArt =
              latestFullPage ??
              Object.keys(panelImageUrls)
                .map((pid) => panelArtworks[pid])
                .filter(Boolean)
                .sort((a, b) => compareArtworkRecency(a, b, stageOrderById))[0] ??
              null;
            const artworkStageId = representativeArt?.pipelineStageId ?? null;
            return {
              page,
              panels,
              imageUrl,
              assetReferenceId: representativeArt?.id ?? null,
              panelArtworks,
              panelImageUrls,
              artworkStageId,
              currentStageName: resolveDisplayedStageName(
                artworkStageId,
                page.id,
                meta.taskGrid,
                effectiveStageId,
              ),
              progressStageName: resolveCurrentStageName(page.id, meta.taskGrid),
            };
          }),
        );

        const loadedEntry: StagePagesEntry = {
          status: 'loaded',
          pages: resolvedPages,
          loadedAt: Date.now(),
        };
        setStageEntries((prev) => {
          const next = { ...prev, [cacheKey]: loadedEntry };
          stageEntriesRef.current = next;
          return next;
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load chapter pages';
        const errorEntry: StagePagesEntry = {
          status: 'error',
          pages: [],
          error: message,
        };
        setStageEntries((prev) => {
          const next = { ...prev, [cacheKey]: errorEntry };
          stageEntriesRef.current = next;
          return next;
        });
      } finally {
        inFlightRef.current.delete(cacheKey);
      }
    },
    [],
  );

  const refreshTaskGrid = useCallback(async (chapterId: string) => {
    if (!chapterId) return;
    const grid = await assignmentService.getTaskGrid(chapterId).catch(() => null);
    if (!grid) return;

    setMetaByChapter((prev) => {
      const existing = prev[chapterId];
      if (!existing) return prev;
      const updated = { ...existing, taskGrid: grid };
      const next = { ...prev, [chapterId]: updated };
      metaByChapterRef.current = next;
      return next;
    });

    setStageEntries((prev) => {
      let changed = false;
      const next = { ...prev };
      const prefix = `${chapterId}::`;
      for (const [key, entry] of Object.entries(prev)) {
        if (!key.startsWith(prefix)) continue;
        const stageKeyPart = key.slice(prefix.length);
        const entryStageId = stageKeyPart === LATEST_STAGE_KEY ? null : stageKeyPart;
        changed = true;
        next[key] = {
          ...entry,
          pages: entry.pages.map((p) => ({
            ...p,
            currentStageName: resolveDisplayedStageName(
              p.artworkStageId,
              p.page.id,
              grid,
              entryStageId,
            ),
            progressStageName: resolveCurrentStageName(p.page.id, grid),
          })),
        };
      }
      if (changed) stageEntriesRef.current = next;
      return changed ? next : prev;
    });
  }, []);

  const activeStageKey = selectedStageId || LATEST_STAGE_KEY;
  const chapterDataMap = useMemo<Record<string, LoadedChapterData>>(() => {
    const result: Record<string, LoadedChapterData> = {};
    const chapterIds = new Set<string>(Object.keys(metaByChapter));
    for (const key of Object.keys(stageEntries)) {
      const sep = key.indexOf('::');
      if (sep > 0) chapterIds.add(key.slice(0, sep));
    }
    for (const chapId of chapterIds) {
      const entry = stageEntries[`${chapId}::${activeStageKey}`];
      const meta = metaByChapter[chapId];
      if (!entry && !meta) continue;
      result[chapId] = {
        status: entry?.status ?? 'idle',
        pages: entry?.pages ?? [],
        taskGrid: meta?.taskGrid ?? null,
        error: entry?.error,
      };
    }
    return result;
  }, [metaByChapter, stageEntries, activeStageKey]);

  return {
    chapterDataMap,
    loadChapter,
    refreshTaskGrid,
  };
}
