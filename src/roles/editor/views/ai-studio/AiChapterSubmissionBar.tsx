import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { PencilLine, Send, Type } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDateTime } from '@/lib/format';
import { useToast } from '@/shared/context/ToastContext';
import { Alert, Button } from '@/shared/ui';
import { buildLettererDeskUrl } from '@/app/routePaths';
import {
  aiImageDraftsService,
  type AiChapterSubmissionDto,
  type AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';
import { aiSubmissionKey } from './aiStudioModel';

export interface AiChapterSubmissionBarProps {
  seriesId: string;
  chapterId: string;
  submission: AiChapterSubmissionDto | undefined;
  pages: AiPageReviewStateDto[];
}

/**
 * Plan 19 §6: Editor nộp cả chương ảnh AI cho Producer, và bấm "Chỉnh sửa" để rút về sửa. Nút nộp chỉ bật khi mọi trang đã đủ ảnh chốt;
 * server vẫn kiểm lại (ảnh đang sinh, trang bị trả sửa) và trả lỗi rõ ràng.
 */
export const AiChapterSubmissionBar: React.FC<AiChapterSubmissionBarProps> = ({
  seriesId,
  chapterId,
  submission,
  pages,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: aiSubmissionKey(chapterId) });
    void queryClient.invalidateQueries({ queryKey: ['ai-review', chapterId] });
    void queryClient.invalidateQueries({ queryKey: ['ai-progress', seriesId] });
  };
  const submitMutation = useMutation({
    mutationFn: () => aiImageDraftsService.submitAiChapter(chapterId),
    onSuccess: () => {
      toast.success(t('features.aiStudio.submission.submittedToast'));
      refresh();
    },
    onError: (e) =>
      toast.error(
        t('features.aiStudio.submission.failed'),
        e instanceof Error ? e.message : undefined,
      ),
  });
  const reopenMutation = useMutation({
    mutationFn: () => aiImageDraftsService.reopenAiChapter(chapterId),
    onSuccess: () => {
      toast.success(t('features.aiStudio.submission.reopenedToast'));
      refresh();
    },
    onError: (e) =>
      toast.error(
        t('features.aiStudio.submission.failed'),
        e instanceof Error ? e.message : undefined,
      ),
  });

  if (!submission) return null;

  if (submission.state !== 'Editing') {
    const returned = pages.filter((p) => p.state === 'ChangesRequested').length;
    return (
      <Alert
        tone={submission.state === 'Returned' ? 'warning' : 'info'}
        title={
          submission.state === 'Returned'
            ? t('features.aiStudio.submission.returnedTitle', { count: returned })
            : t('features.aiStudio.submission.submittedTitle')
        }
        data-testid='ai-submission-bar'
        action={
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<PencilLine className='h-3.5 w-3.5' aria-hidden='true' />}
            loading={reopenMutation.isPending}
            onClick={() => reopenMutation.mutate()}
            data-testid='ai-submission-reopen'
          >
            {t('features.aiStudio.submission.reopen')}
          </Button>
        }
      >
        {t('features.aiStudio.submission.lockedHint', {
          at: submission.submittedAt ? formatDateTime(submission.submittedAt) : '',
        })}
      </Alert>
    );
  }

  const ready = pages.filter((p) => p.state === 'AwaitingReview' || p.state === 'Approved').length;
  const canSubmit = pages.length > 0 && ready === pages.length;
  return (
    <Alert
      tone='neutral'
      title={t('features.aiStudio.submission.editingTitle', { ready, total: pages.length })}
      data-testid='ai-submission-bar'
      action={
        <div className='flex flex-wrap gap-2'>
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<Type className='h-3.5 w-3.5' aria-hidden='true' />}
            onClick={() => navigate(buildLettererDeskUrl(workspaceId, seriesId, { chapterId }))}
            data-testid='ai-submission-text-desk'
          >
            {t('features.aiStudio.submission.openTextDesk')}
          </Button>
          <Button
            variant='primary'
            size='sm'
            leadingIcon={<Send className='h-3.5 w-3.5' aria-hidden='true' />}
            disabled={!canSubmit}
            loading={submitMutation.isPending}
            onClick={() => submitMutation.mutate()}
            data-testid='ai-submission-submit'
          >
            {t('features.aiStudio.submission.submit')}
          </Button>
        </div>
      }
    >
      {canSubmit
        ? t('features.aiStudio.submission.readyHint')
        : t('features.aiStudio.submission.notReadyHint')}
    </Alert>
  );
};
