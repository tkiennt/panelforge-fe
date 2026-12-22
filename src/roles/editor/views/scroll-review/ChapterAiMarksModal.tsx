// src/roles/editor/views/scroll-review/ChapterAiMarksModal.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckCheck, RotateCcw, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge, Modal, Spinner } from '@/shared/ui';
import { ReasonForm } from '@/shared/components/ReasonForm';
import { assignmentService, type AiMarkDto } from '@/services/assignment.service';

export interface ChapterAiMarksModalProps {
  isOpen: boolean;
  onClose: () => void;
  chapterId: string;
  chapterLabel?: string;
  memberNames?: ReadonlyMap<string, string> | Record<string, string>;
  onChanged?: () => void | Promise<void>;
  onShowToast?: (title: string, desc?: string) => void;
}

/** Nhận diện lỗi 409 khi duyệt cổng bị chặn vì còn dấu AI ở bước trước chưa xác nhận (TASK-425.22). */
export function isAiMarksBlockingConflict(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { status?: number; response?: { status?: number }; message?: string };
  const status = e.status ?? e.response?.status;
  if (status !== 409) return false;
  const msg = (e.message || '').toLowerCase();
  return (
    msg.includes('ai') && (msg.includes('dấu') || msg.includes('xác nhận') || msg.includes('mark'))
  );
}

export const ChapterAiMarksModal: React.FC<ChapterAiMarksModalProps> = ({
  isOpen,
  onClose,
  chapterId,
  chapterLabel,
  memberNames,
  onChanged,
  onShowToast,
}) => {
  const { t, lang } = useTranslation('review');
  const [marks, setMarks] = useState<AiMarkDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reopeningTaskId, setReopeningTaskId] = useState<string | null>(null);

  const resolveMemberName = (userId: string): string => {
    if (memberNames instanceof Map) return memberNames.get(userId) || userId.slice(0, 8);
    if (memberNames && typeof memberNames === 'object' && memberNames[userId]) {
      return memberNames[userId];
    }
    return userId.slice(0, 8);
  };

  const formatTime = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    return new Intl.DateTimeFormat(lang, {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(ms);
  };

  const loadMarks = useCallback(async () => {
    if (!chapterId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await assignmentService.getChapterAiMarks(chapterId);
      setMarks(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('scrollReview.aiMarks.modalEmpty'));
    } finally {
      setLoading(false);
    }
  }, [chapterId, t]);

  useEffect(() => {
    if (!isOpen) return;
    setReopeningTaskId(null);
    void loadMarks();
  }, [isOpen, loadMarks]);

  const handleAcknowledge = async (submissionIds: string[], key: string) => {
    if (submissionIds.length === 0) return;
    setBusyKey(key);
    setError(null);
    try {
      await assignmentService.acknowledgeAiMarks(chapterId, submissionIds);
      const idSet = new Set(submissionIds);
      setMarks((prev) => prev.filter((m) => !idSet.has(m.submissionId)));
      onShowToast?.(
        t('scrollReview.aiMarks.acknowledgedToast', { count: submissionIds.length }),
        chapterLabel,
      );
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '');
    } finally {
      setBusyKey(null);
    }
  };

  const handleReopen = async (mark: AiMarkDto, reason: string) => {
    setBusyKey(`reopen-${mark.taskId}`);
    setError(null);
    try {
      await assignmentService.reopenStageTask(chapterId, mark.taskId, reason);
      setMarks((prev) => prev.filter((m) => m.taskId !== mark.taskId));
      setReopeningTaskId(null);
      onShowToast?.(
        t('scrollReview.aiMarks.reopenedToast'),
        mark.pageNumber != null
          ? `${t('scrollReview.aiMarks.pageLabel', { number: mark.pageNumber })} · ${mark.stageName}`
          : mark.stageName,
      );
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : '');
    } finally {
      setBusyKey(null);
    }
  };

  const title = chapterLabel
    ? `${t('scrollReview.aiMarks.modalTitle')} — ${chapterLabel}`
    : t('scrollReview.aiMarks.modalTitle');

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='lg'
      closeLabel={t('scrollReview.verify.closePopover')}
      title={title}
    >
      <div className='space-y-3 text-xs text-studio-ink' data-testid='chapter-ai-marks-modal'>
        {error && (
          <div
            role='alert'
            data-testid='ai-marks-error'
            className='rounded-lg border border-studio-danger/30 bg-studio-danger-soft px-3 py-2 text-studio-danger'
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className='flex items-center justify-center gap-2 py-10 text-studio-ink-subtle'>
            <Spinner />
          </div>
        ) : marks.length === 0 ? (
          <div
            data-testid='ai-marks-empty'
            className='rounded-xl border border-dashed border-studio-line-control bg-studio-hover p-8 text-center text-studio-ink-subtle'
          >
            {t('scrollReview.aiMarks.modalEmpty')}
          </div>
        ) : (
          <>
            <div className='flex flex-wrap items-center justify-end gap-2'>
              <button
                type='button'
                data-testid='ai-marks-acknowledge-all-btn'
                disabled={busyKey !== null}
                onClick={() =>
                  void handleAcknowledge(
                    marks.map((m) => m.submissionId),
                    'ack-all',
                  )
                }
                className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-studio-success px-3 py-1.5 text-xs font-semibold text-studio-paper-pure hover:opacity-90 disabled:opacity-50'
              >
                {busyKey === 'ack-all' ? (
                  <Spinner />
                ) : (
                  <CheckCheck className='h-3.5 w-3.5' aria-hidden='true' />
                )}
                <span>{t('scrollReview.aiMarks.acknowledgeAll', { count: marks.length })}</span>
              </button>
            </div>

            <ul className='space-y-2'>
              {marks.map((mark) => {
                const isReopening = reopeningTaskId === mark.taskId;
                return (
                  <li
                    key={mark.submissionId}
                    data-testid={`ai-mark-row-${mark.submissionId}`}
                    className='rounded-xl border border-studio-line-soft bg-[#FAF9F5] p-3 space-y-2'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <Badge tone='ai' size='sm' icon={<Sparkles aria-hidden='true' />}>
                          {mark.stageName}
                        </Badge>
                        <span className='font-bold text-studio-ink'>
                          {mark.pageNumber != null
                            ? t('scrollReview.aiMarks.pageLabel', { number: mark.pageNumber })
                            : t('scrollReview.aiMarks.chapterScope')}
                        </span>
                        <span className='text-studio-ink-subtle'>
                          · {resolveMemberName(mark.submittedByUserId)} ·{' '}
                          {formatTime(mark.submittedAt)}
                        </span>
                        {(mark.artworkReferenceIds?.length ?? 0) > 0 && (
                          <span className='rounded bg-studio-track px-1.5 py-0.5 font-mono text-xs text-studio-ink'>
                            {t('scrollReview.aiMarks.artworksCount', {
                              count: mark.artworkReferenceIds.length,
                            })}
                          </span>
                        )}
                      </div>

                      <div className='flex items-center gap-1.5'>
                        <button
                          type='button'
                          data-testid={`ai-mark-ack-${mark.submissionId}`}
                          disabled={busyKey !== null}
                          onClick={() =>
                            void handleAcknowledge([mark.submissionId], `ack-${mark.submissionId}`)
                          }
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md bg-studio-success px-2.5 py-1 text-xs font-semibold text-studio-paper-pure hover:opacity-90 disabled:opacity-50'
                        >
                          {busyKey === `ack-${mark.submissionId}` ? (
                            <Spinner size='xs' />
                          ) : (
                            <Check className='h-3 w-3' aria-hidden='true' />
                          )}
                          <span>{t('scrollReview.aiMarks.acknowledgeOne')}</span>
                        </button>
                        <button
                          type='button'
                          data-testid={`ai-mark-reopen-toggle-${mark.taskId}`}
                          disabled={busyKey !== null}
                          onClick={() =>
                            setReopeningTaskId((cur) => (cur === mark.taskId ? null : mark.taskId))
                          }
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-studio-danger/30 bg-studio-paper-pure px-2.5 py-1 text-xs font-semibold text-studio-danger hover:bg-studio-danger-soft disabled:opacity-50'
                        >
                          <RotateCcw className='h-3 w-3' aria-hidden='true' />
                          <span>{t('scrollReview.aiMarks.reopenBtn')}</span>
                        </button>
                      </div>
                    </div>

                    {isReopening && (
                      <div className='border-t border-studio-line-soft pt-2'>
                        <ReasonForm
                          tone='danger'
                          label={t('scrollReview.aiMarks.reopenReasonLabel')}
                          confirmLabel={t('scrollReview.aiMarks.reopenConfirm')}
                          busy={busyKey === `reopen-${mark.taskId}`}
                          onCancel={() => setReopeningTaskId(null)}
                          onConfirm={(reason) => void handleReopen(mark, reason)}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
};
