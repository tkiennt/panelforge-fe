// src/roles/editor/views/scroll-review/ChapterAiMarksModal.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { Check, CheckCheck, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal } from '@/shared/ui';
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
    return new Date(ms).toLocaleString(lang === 'en' ? 'en-GB' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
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
      <div className='space-y-3 text-xs text-stone-900' data-testid='chapter-ai-marks-modal'>
        {error && (
          <div
            role='alert'
            data-testid='ai-marks-error'
            className='rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800'
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className='flex items-center justify-center gap-2 py-10 text-stone-500'>
            <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
          </div>
        ) : marks.length === 0 ? (
          <div
            data-testid='ai-marks-empty'
            className='rounded-xl border border-dashed border-stone-300 bg-stone-50 p-8 text-center text-stone-500'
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
                className='inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
              >
                {busyKey === 'ack-all' ? (
                  <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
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
                    className='rounded-xl border border-stone-200 bg-[#FAF9F5] p-3 space-y-2'
                  >
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <span className='inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800'>
                          <Sparkles className='h-3 w-3' aria-hidden='true' />
                          {mark.stageName}
                        </span>
                        <span className='font-bold text-stone-900'>
                          {mark.pageNumber != null
                            ? t('scrollReview.aiMarks.pageLabel', { number: mark.pageNumber })
                            : t('scrollReview.aiMarks.chapterScope')}
                        </span>
                        <span className='text-stone-500'>
                          · {resolveMemberName(mark.submittedByUserId)} ·{' '}
                          {formatTime(mark.submittedAt)}
                        </span>
                        {(mark.artworkReferenceIds?.length ?? 0) > 0 && (
                          <span className='rounded bg-stone-200/70 px-1.5 py-0.5 font-mono text-[10px] text-stone-700'>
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
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50'
                        >
                          {busyKey === `ack-${mark.submissionId}` ? (
                            <Loader2 className='h-3 w-3 animate-spin' aria-hidden='true' />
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
                          className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'
                        >
                          <RotateCcw className='h-3 w-3' aria-hidden='true' />
                          <span>{t('scrollReview.aiMarks.reopenBtn')}</span>
                        </button>
                      </div>
                    </div>

                    {isReopening && (
                      <div className='border-t border-stone-200 pt-2'>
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
