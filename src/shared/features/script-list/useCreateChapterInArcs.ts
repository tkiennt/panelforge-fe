import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';
import { chapterService, type CreateChapterRequest } from '@/services/chapter.service';
import { storyService } from '@/services/story.service';

/**
 * Tạo chương rồi xếp vào arc đã chọn. Xếp arc là lệnh riêng của API: nếu lệnh này lỗi thì chương
 * vẫn đã tạo, nên chỉ cảnh báo thay vì báo tạo thất bại.
 */
export function useCreateChapterInArcs() {
  const { t } = useTranslation('features');
  const toast = useToast();
  const queryClient = useQueryClient();
  return useCallback(
    async (seriesId: string, data: CreateChapterRequest, arcIds: string[] = []) => {
      const created = await chapterService.createChapter(seriesId, data);
      if (arcIds.length > 0) {
        try {
          const outline = await storyService.outline(seriesId);
          const chapter = outline.chapters.find((c) => c.id === created.id);
          if (!chapter) throw new Error('chapter missing from outline');
          await storyService.assign(seriesId, created.id, arcIds, chapter.rowVersion);
        } catch {
          toast.warning(
            t('scriptList.create.arcFailedTitle'),
            t('scriptList.create.arcFailedDesc'),
          );
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['story-outline', seriesId] });
      return created;
    },
    [queryClient, t, toast],
  );
}
