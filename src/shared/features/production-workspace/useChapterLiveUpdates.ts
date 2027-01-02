import { useContext, useEffect, useRef } from 'react';
import { QueryClientContext, type Query, type QueryClient } from '@tanstack/react-query';
import { productionHubService } from '@/services/productionHub.service';
import { notifyChapterHubChanged } from './useChapterProductionHub';

const chapterQueryFamilies = new Set([
  'chapter',
  'chapter-readiness',
  'task-grid',
  'script-working-copy',
  'chapter-editions',
  'chapter-cast',
  'ai-submission',
  'translation-workspace',
  'edition-pages',
  'stage-task-submissions',
  'consistency-findings',
  'script-comments',
  'chapter-script-versions',
  'member-script',
  'chapter-storyboard',
  'chapter-review',
]);

const sameId = (value: unknown, expectedLower: string): boolean =>
  typeof value === 'string' && value.toLowerCase() === expectedLower;

const addLowerId = (target: Set<string>, value: unknown) => {
  if (typeof value === 'string' && value) target.add(value.toLowerCase());
};

const collectPagesFromList = (target: Set<string>, items: unknown) => {
  if (!Array.isArray(items)) return;
  for (const item of items) {
    if (item && typeof item === 'object') {
      addLowerId(target, (item as { id?: unknown }).id);
    }
  }
};

const hasChapterId = (items: unknown, chapterKey: string): boolean =>
  Array.isArray(items) &&
  items.some(
    (item) => item && typeof item === 'object' && sameId((item as { id?: unknown }).id, chapterKey),
  );

const hasChapterItem = (items: unknown, chapterKey: string): boolean =>
  Array.isArray(items) &&
  items.some(
    (item) =>
      item &&
      typeof item === 'object' &&
      sameId((item as { chapterId?: unknown }).chapterId, chapterKey),
  );

const hasSeriesItem = (items: unknown, seriesIds: Set<string>): boolean =>
  seriesIds.size > 0 &&
  Array.isArray(items) &&
  items.some(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof (item as { seriesId?: unknown }).seriesId === 'string' &&
      seriesIds.has((item as { seriesId: string }).seriesId.toLowerCase()),
  );

function collectChapterScope(queryClient: QueryClient, chapterKey: string) {
  const pageIds = new Set<string>();
  const seriesIds = new Set<string>();

  for (const query of queryClient.getQueryCache().getAll()) {
    const { queryKey, state } = query;
    const [family, first, second, third] = queryKey;
    const data = state.data;

    if (family === 'chapters' && sameId(first, chapterKey) && second === 'pages') {
      collectPagesFromList(pageIds, data);
    } else if (
      (family === 'task-grid' && sameId(first, chapterKey)) ||
      (family === 'chapters' && sameId(first, chapterKey) && second === 'taskGrid') ||
      (family === 'letterer-desk' && first === 'pages' && sameId(second, chapterKey))
    ) {
      if (data && typeof data === 'object') {
        collectPagesFromList(pageIds, (data as { pages?: unknown }).pages);
      }
    }

    if (
      (family === 'chapters' && queryKey.length === 2) ||
      (family === 'series' && queryKey.length === 4 && second === 'chapters' && third === 'all')
    ) {
      if (hasChapterId(data, chapterKey)) addLowerId(seriesIds, first);
    } else if (
      (family === 'chapter' || family === 'chapter-readiness') &&
      sameId(first, chapterKey)
    ) {
      if (data && typeof data === 'object') {
        addLowerId(seriesIds, (data as { seriesId?: unknown }).seriesId);
      }
    } else if (
      family === 'series-progress' ||
      (family === 'series' &&
        queryKey.length === 3 &&
        (second === 'progress' || second === 'reviewStats'))
    ) {
      if (
        data &&
        typeof data === 'object' &&
        hasChapterItem((data as { chapters?: unknown }).chapters, chapterKey)
      ) {
        addLowerId(seriesIds, first);
      }
    } else if (
      family === 'task-grid-review-queue' ||
      family === 'letterer-series-lots' ||
      family === 'author-series-lots'
    ) {
      if (hasChapterItem(data, chapterKey)) addLowerId(seriesIds, second);
    } else if (family === 'letterer-edition-tasks' && Array.isArray(data)) {
      for (const item of data) {
        if (
          item &&
          typeof item === 'object' &&
          sameId((item as { chapterId?: unknown }).chapterId, chapterKey)
        ) {
          addLowerId(seriesIds, (item as { seriesId?: unknown }).seriesId);
        }
      }
    }
  }

  return { pageIds, seriesIds };
}

const matchesScopedId = (query: Query, id: unknown, knownIds: Set<string>): boolean => {
  if (typeof id !== 'string' || !id) return false;
  return knownIds.size > 0 ? knownIds.has(id.toLowerCase()) : query.isActive();
};

export function useChapterLiveUpdates(chapterId?: string | null, onChange?: () => void) {
  // Some consumers (including the task board) load data outside TanStack Query.
  const queryClient = useContext(QueryClientContext);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const chapterKey = chapterId?.toLowerCase();
  useEffect(() => {
    if (!chapterKey) return;
    return productionHubService.subscribe(chapterKey, (clients, notify) => {
      if (queryClient && !clients.has(queryClient)) {
        clients.add(queryClient);
        invalidateChapterQueries(queryClient, chapterKey);
      }
      notify(() => notifyChapterHubChanged({ chapterId: chapterKey }));
      onChangeRef.current?.();
    });
  }, [chapterKey, queryClient]);
}

function invalidateChapterQueries(queryClient: QueryClient, chapterKey: string) {
  const { pageIds, seriesIds } = collectChapterScope(queryClient, chapterKey);

  void queryClient.invalidateQueries({
    predicate: (query) => {
      const { queryKey } = query;
      const [family, first, second, third] = queryKey;
      if (typeof family !== 'string') return false;

      if (family === 'letterer-desk') return sameId(second, chapterKey);
      if (chapterQueryFamilies.has(family)) return sameId(first, chapterKey);

      if (family === 'chapters') {
        return queryKey.length === 2
          ? matchesScopedId(query, first, seriesIds)
          : sameId(first, chapterKey);
      }

      if (family === 'series') {
        if (second === 'pageComments') return sameId(third, chapterKey);
        if (
          (queryKey.length === 4 && second === 'chapters' && third === 'all') ||
          (queryKey.length === 3 && (second === 'progress' || second === 'reviewStats'))
        ) {
          return matchesScopedId(query, first, seriesIds);
        }
        return false;
      }

      if (family === 'pages') {
        if (second === 'panels' || (second === 'elements' && third === 'review-overlay')) {
          return matchesScopedId(query, first, pageIds);
        }
        return false;
      }

      if (family === 'page-snapshot') return matchesScopedId(query, first, pageIds);
      if (family === 'series-progress') return matchesScopedId(query, first, seriesIds);

      if (
        family === 'task-grid-review-queue' ||
        family === 'letterer-series-lots' ||
        family === 'author-series-lots'
      ) {
        return (
          hasChapterItem(query.state.data, chapterKey) ||
          (typeof second === 'string' && second.length > 0
            ? matchesScopedId(query, second, seriesIds)
            : query.isActive())
        );
      }

      if (family === 'letterer-edition-tasks') {
        return (
          hasChapterItem(query.state.data, chapterKey) ||
          hasSeriesItem(query.state.data, seriesIds) ||
          query.isActive()
        );
      }

      return false;
    },
  });
}
