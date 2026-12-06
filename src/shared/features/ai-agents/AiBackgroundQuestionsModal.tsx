// src/shared/features/ai-agents/AiBackgroundQuestionsModal.tsx
/**
 * TASK-425.38 (BE TASK-425.29): Khi Artist nộp bài ở bước dùng ảnh đã tải từ bước AI trước,
 * hỏi từng khung "Bản này có giữ nền AI không?" để gửi kèm `aiBackgroundAnswers` khi submit.
 */
import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Modal, Spinner } from '@/shared/ui';
import type { AiBackgroundAnswerDto, AiBackgroundQuestionDto } from '@/types/pipeline';

export interface AiBackgroundQuestionsModalProps {
  isOpen: boolean;
  questions: AiBackgroundQuestionDto[];
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (answers: AiBackgroundAnswerDto[]) => void | Promise<void>;
}

export const AiBackgroundQuestionsModal: React.FC<AiBackgroundQuestionsModalProps> = ({
  isOpen,
  questions,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const [answersByPanel, setAnswersByPanel] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isOpen) {
      setAnswersByPanel({});
    }
  }, [isOpen, questions]);

  const allAnswered =
    questions.length > 0 && questions.every((q) => typeof answersByPanel[q.panelId] === 'boolean');

  const handleConfirm = () => {
    if (!allAnswered || busy) return;
    const answers: AiBackgroundAnswerDto[] = questions.map((q) => ({
      panelId: q.panelId,
      kept: answersByPanel[q.panelId],
    }));
    void onConfirm(answers);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onCancel}
      dismissible={!busy}
      size='md'
      closeLabel={t('common.actions.close')}
      title='Xác nhận giữ nền AI trước khi nộp bài'
      footer={
        <>
          <button
            type='button'
            disabled={busy}
            data-testid='ai-bg-questions-cancel-btn'
            onClick={onCancel}
            className='cursor-pointer rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50'
          >
            Huỷ
          </button>
          <button
            type='button'
            disabled={!allAnswered || busy}
            data-testid='ai-bg-questions-submit-btn'
            onClick={handleConfirm}
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50'
          >
            {busy && <Spinner size='sm' tone='current' />}
            <span>Xác nhận &amp; nộp bài</span>
          </button>
        </>
      }
    >
      <div className='space-y-4 text-xs text-stone-800' data-testid='ai-background-questions-modal'>
        <div className='flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50/70 p-3 text-violet-950'>
          <Sparkles className='mt-0.5 h-4 w-4 shrink-0 text-violet-700' aria-hidden='true' />
          <p className='leading-relaxed'>
            Các khung dưới đây có liên quan đến ảnh AI từ bước trước. Vui lòng cho biết bản nộp hiện
            tại có còn giữ phần nền AI không để Editor và Producer có thông tin chính xác.
          </p>
        </div>

        <div className='max-h-72 space-y-2.5 overflow-y-auto pr-1'>
          {questions.map((q) => {
            const val = answersByPanel[q.panelId];
            return (
              <div
                key={`${q.taskId}-${q.panelId}`}
                data-testid={`ai-bg-question-${q.panelId}`}
                className='rounded-lg border border-stone-200 bg-white p-3 space-y-2'
              >
                <div className='flex flex-wrap items-center justify-between gap-2'>
                  <span className='font-semibold text-stone-900'>
                    Trang {q.pageNumber} · Khung #{q.panelNumber}
                  </span>
                  <span className='text-xs font-medium text-stone-600'>
                    Bản này có giữ nền AI không?
                  </span>
                </div>
                <div className='flex flex-wrap items-center gap-2'>
                  <button
                    type='button'
                    disabled={busy}
                    data-testid={`ai-bg-q-yes-${q.panelId}`}
                    onClick={() => setAnswersByPanel((prev) => ({ ...prev, [q.panelId]: true }))}
                    aria-pressed={val === true}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      val === true
                        ? 'border-violet-600 bg-violet-600 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Có, giữ nền AI
                  </button>
                  <button
                    type='button'
                    disabled={busy}
                    data-testid={`ai-bg-q-no-${q.panelId}`}
                    onClick={() => setAnswersByPanel((prev) => ({ ...prev, [q.panelId]: false }))}
                    aria-pressed={val === false}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      val === false
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    Không, đã vẽ lại
                  </button>
                </div>
              </div>
            );
          })}
        </div>

      </div>
    </Modal>
  );
};
