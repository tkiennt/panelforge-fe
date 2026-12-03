import { useMutation, useQueryClient } from '@tanstack/react-query';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';

/** Khoá cache bị ảnh hưởng khi một ấn bản đổi trạng thái bàn giao (danh sách ấn bản, readiness, lưới việc). */
export const editionHandoverQueryKeys = (chapterId: string) => [
  ['chapter-editions', chapterId],
  ['chapters', chapterId],
  ['chapter', chapterId, 'readiness'],
  ['chapter-readiness', chapterId],
  ['task-grid', chapterId],
];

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
      await Promise.all(
        editionHandoverQueryKeys(chapterId).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      );
      handlers.onSuccess?.(edition);
    },
    onError: handlers.onError,
  });
};
