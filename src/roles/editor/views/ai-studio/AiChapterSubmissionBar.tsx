import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { FileText, Languages, PencilLine, Send, Type } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDateTime } from '@/lib/format';
import { useToast } from '@/shared/context/ToastContext';
import { Button } from '@/shared/ui';
import { AiChapterSteps, aiChapterStepStatuses } from '@/shared/features/ai-agents/AiChapterSteps';
import { buildLettererDeskUrl, buildScriptReviewUrl } from '@/app/routePaths';
import type { ScriptStatus } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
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
  chapterStarted?: boolean;
  scriptStatus?: ScriptStatus;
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
  chapterStarted = true,
  scriptStatus,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workspaceId = '' } = useParams<{ workspaceId: string }>();
  const navigate = useNavigate();

  // Plan 19 §6.7: Producer mở bản dịch (giao Editor) thì Editor dịch ở bàn dịch của Letterer trước khi nộp chương.
  const editionsQuery = useQuery({
    queryKey: ['chapter-editions', chapterId],
    queryFn: () => chapterEditionService.getChapterEditions(chapterId),
    enabled: Boolean(chapterId),
    select: (editions) => editions.filter((e) => e.isOpened === true),
  });
  const openedLangs = (editionsQuery.data ?? []).map((e) => e.languageCode);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['chapter-editions', chapterId] });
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

  const statuses = aiChapterStepStatuses(submission.state, pages, chapterStarted);
  const editing = submission.state === 'Editing';
  const ready = pages.filter((p) => p.state === 'AwaitingReview' || p.state === 'Approved').length;
  const returned = pages.filter((p) => p.state === 'ChangesRequested').length;
  const canSubmit = editing && pages.length > 0 && ready === pages.length;

  const hint = !chapterStarted
    ? t('features.aiStudio.script.notStartedHint', {
        status: t(`features.aiStudio.script.status.${scriptStatus ?? 'Draft'}`),
      })
    : !editing
      ? submission.state === 'Returned'
        ? t('features.aiStudio.submission.returnedHint', { count: returned })
        : t('features.aiStudio.submission.submittedHint', {
            at: submission.submittedAt ? formatDateTime(submission.submittedAt) : '',
          })
      : canSubmit
        ? openedLangs.length > 0
          ? t('features.aiStudio.submission.readyHintTranslate', {
              langs: openedLangs.map((l) => l.toUpperCase()).join(', '),
            })
          : t('features.aiStudio.submission.readyHint')
        : t('features.aiStudio.submission.notReadyHint', { ready, total: pages.length });

  return (
    <AiChapterSteps
      statuses={statuses}
      showTranslate={openedLangs.length > 0}
      hint={hint}
      data-testid='ai-submission-bar'
      actions={
        !chapterStarted ? (
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<FileText className='h-3.5 w-3.5' aria-hidden='true' />}
            onClick={() => navigate(buildScriptReviewUrl(workspaceId, seriesId, chapterId))}
            data-testid='ai-submission-script-review'
          >
            {t('features.aiStudio.script.openReview')}
          </Button>
        ) : editing ? (
          <>
            <Button
              variant='secondary'
              size='sm'
              leadingIcon={<Type className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={() => navigate(buildLettererDeskUrl(workspaceId, seriesId, { chapterId }))}
              data-testid='ai-submission-text-desk'
            >
              {t('features.aiStudio.submission.openTextDesk')}
            </Button>
            {openedLangs.map((lang) => (
              <Button
                key={lang}
                variant='secondary'
                size='sm'
                leadingIcon={<Languages className='h-3.5 w-3.5' aria-hidden='true' />}
                onClick={() =>
                  navigate(buildLettererDeskUrl(workspaceId, seriesId, { chapterId, lang }))
                }
                data-testid={`ai-submission-translate-${lang}`}
              >
                {t('features.aiStudio.submission.openTranslateDesk', {
                  lang: lang.toUpperCase(),
                })}
              </Button>
            ))}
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
          </>
        ) : (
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
        )
      }
    />
  );
};
