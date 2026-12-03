import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { invalidateChapterProduction } from '@/shared/lib/chapterQueryKeys';

/** IMP-6.1: Producer bàn giao một ấn bản (theo mã ngôn ngữ) cho Publisher. */
export const useHandOverEdition = (
  chapterId: string,
  handlers: {
    onSuccess?: (edition: ChapterEditionDto) => void;
    onError?: (err: Error) => void;
  } = {},
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (lang: string) => chapterEditionService.handOverEdition(chapterId, lang),
    onSuccess: async (edition) => {
      await invalidateChapterProduction(queryClient, chapterId);
      handlers.onSuccess?.(edition);
    },
    onError: handlers.onError,
  });
};
