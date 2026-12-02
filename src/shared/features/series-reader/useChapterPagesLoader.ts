import { useCallback, useMemo, useRef, useState } from 'react';
import { pageService, type PageDto } from '@/services/page.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService, resolveArtworkUrl } from '@/services/artwork.service';
import type { AssetReferenceDto, TaskGridDto, TaskGridStageDto } from '@/types';

const LATEST_STAGE_KEY = '__latest__';
/** Khớp biên tái sử dụng link tải ngắn hạn 5 phút (BR-16) trong artwork.service.ts. */
const STAGE_CACHE_TTL_MS = 240_000;

export interface LoadedReaderPage {
  page: PageDto;
  imageUrl: string | null;
  assetReferenceId: string | null;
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

/** Chọn bản vẽ mới nhất của trang (ưu tiên ảnh cả trang), tuỳ chọn lọc theo stageId. */
export function pickLatestPageArtwork(
  artworks: AssetReferenceDto[],
  stageId?: string | null,
): AssetReferenceDto | null {
  if (!artworks || artworks.length === 0) return null;
  const scoped = stageId ? artworks.filter((a) => a.pipelineStageId === stageId) : artworks;
  if (scoped.length === 0) return null;
  const fullPage = scoped.filter((a) => !a.panelId);
  const pool = fullPage.length > 0 ? fullPage : scoped;
  return [...pool].sort((a, b) => {
    const vDiff = (b.versionNumber ?? 0) - (a.versionNumber ?? 0);
    if (vDiff !== 0) return vDiff;
    return Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '');
  })[0];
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
          meta = {
            pages: [...pagesRaw].sort((a, b) => a.pageNumber - b.pageNumber),
            taskGrid: grid,
          };
          metaByChapterRef.current = { ...metaByChapterRef.current, [chapterId]: meta };
          setMetaByChapter((prev) => ({ ...prev, [chapterId]: meta! }));
        }

        const resolvedPages: LoadedReaderPage[] = await Promise.all(
          meta.pages.map(async (page) => {
            const artworks = await (
              effectiveStageId
                ? artworkService.getArtworks(chapterId, page.id, effectiveStageId)
                : artworkService.getArtworks(chapterId, page.id)
            ).catch(() => []);
            const latest = pickLatestPageArtwork(artworks, effectiveStageId);
            let imageUrl: string | null = null;
            if (latest) {
              const access = await artworkService
                .getArtworkAccessLink(chapterId, latest.id)
                .catch(() => null);
              if (access?.url) {
                imageUrl = resolveArtworkUrl(access.url);
              }
            }
            const artworkStageId = latest?.pipelineStageId ?? null;
            return {
              page,
              imageUrl,
              assetReferenceId: latest?.id ?? null,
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
