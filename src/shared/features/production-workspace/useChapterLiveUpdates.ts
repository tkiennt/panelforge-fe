import { useContext, useEffect, useRef } from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { productionHubService } from '@/services/productionHub.service';
import { notifyChapterHubChanged } from './useChapterProductionHub';

const chapterQueryFamilies = new Set([
  'chapter',
  'chapters',
  'chapter-readiness',
  'task-grid',
  'script-working-copy',
  'chapter-editions',
  'chapter-cast',
  'ai-submission',
  'translation-workspace',
  'edition-pages',
]);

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
  void queryClient.invalidateQueries({
    predicate: ({ queryKey: [family, first, second] }) => {
      const queryChapter = family === 'letterer-desk' ? second : first;
      return (
        typeof family === 'string' &&
        (family === 'letterer-desk' || chapterQueryFamilies.has(family)) &&
        typeof queryChapter === 'string' &&
        queryChapter.toLowerCase() === chapterKey
      );
    },
  });
}
