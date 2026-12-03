import { useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { HandoverReason, HandoverTakeover } from '@/types/pipeline';

export interface HandoverCandidate {
  userId: string;
  label: string;
  /** Số ô đang mở (đã giao, chưa duyệt) của người này trong chương: để chọn người còn rảnh. */
  openCells: number;
}

export interface HandoverValues {
  userId: string;
  brief: string;
  dueDate: string;
  reason: HandoverReason | null;
  note: string;
  takeover: HandoverTakeover;
}

/** Kết quả chạy thử khi chuyển cả lô: số ô đổi ngay / cần xác nhận / bỏ qua vì khoá. */
export interface HandoverSummary {
  change: number;
  confirm: number;
  locked: number;
}

interface Props {
  testId: string;
  candidates: HandoverCandidate[];
  currentAssigneeId?: string | null;
  /** Số ô đang làm dở trong lần chuyển này; > 0 thì bắt buộc lý do và chọn cách tiếp nhận. */
  startedCount: number;
  summary?: HandoverSummary | null;
  initialBrief?: string;
  initialDueDate?: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (values: HandoverValues) => void;
}

const REASONS: HandoverReason[] = ['Absent', 'Slow', 'Quality', 'Other'];
const fieldCls =
  'block w-full min-w-0 rounded border border-studio-line bg-studio-paper-pure px-2 py-1.5 text-xs text-studio-ink';

/**
 * ASG-11: form đổi người / bàn giao ô. Ô chưa bắt đầu chỉ cần người mới; ô đang làm dở cần lý do (Khác kèm ghi chú)
 * và cách tiếp nhận: làm tiếp bản đang có (mặc định) hoặc làm lại từ bản đã duyệt của công đoạn trước.
 */
export const HandoverForm = ({
  testId,
  candidates,
  currentAssigneeId,
  startedCount,
  summary,
  initialBrief = '',
  initialDueDate = '',
  busy,
  onCancel,
  onConfirm,
}: Props) => {
  const { t } = useTranslation('pipeline');
  const [userId, setUserId] = useState(
    () => candidates.find((c) => c.userId !== currentAssigneeId)?.userId ?? '',
  );
  const [brief, setBrief] = useState(initialBrief);
  const [dueDate, setDueDate] = useState(initialDueDate);
  const [reason, setReason] = useState<HandoverReason | ''>('');
  const [note, setNote] = useState('');
  const [takeover, setTakeover] = useState<HandoverTakeover>('Continue');
  const isHandover = startedCount > 0;
  const missingReason = isHandover && !reason;
  const missingNote = reason === 'Other' && !note.trim();
  const nothingToMove = summary ? summary.change + summary.confirm === 0 : false;
  const canSubmit =
    Boolean(userId) &&
    userId !== currentAssigneeId &&
    !missingReason &&
    !missingNote &&
    !nothingToMove &&
    !busy;

  return (
    <div
      data-testid={`reassign-task-form-${testId}`}
      className='w-full min-w-0 box-border rounded-lg border border-studio-accent-border bg-studio-accent-soft/80 p-3 space-y-2'
    >
      <div className='text-xs font-bold text-studio-ink'>
        {isHandover ? t('taskGridV3.handover.title') : t('taskGridV3.reassignTitle')}
      </div>

      {summary && (
        <p data-testid={`handover-summary-${testId}`} className='text-xs text-studio-ink-muted'>
          {t('taskGridV3.handover.summary', {
            change: summary.change,
            confirm: summary.confirm,
            locked: summary.locked,
          })}
        </p>
      )}
      {isHandover && (
        <p className='text-xs text-amber-900'>
          {t('taskGridV3.handover.startedWarning', { count: startedCount })}
        </p>
      )}

      <select
        aria-label={t('taskGridV3.reassignSelectLabel')}
        data-testid={`handover-person-${testId}`}
        value={userId}
        onChange={(e) => setUserId(e.target.value)}
        className={fieldCls}
      >
        <option value=''>{t('taskGridV3.selectMemberPlaceholder')}</option>
        {candidates.map((c) => (
          <option key={c.userId} value={c.userId} disabled={c.userId === currentAssigneeId}>
            {c.label} · {t('taskGridV3.handover.workload', { count: c.openCells })}
            {c.userId === currentAssigneeId ? t('taskGridV3.currentAssigneeSuffix') : ''}
          </option>
        ))}
      </select>

      {isHandover && (
        <>
          <select
            aria-label={t('taskGridV3.handover.reasonLabel')}
            data-testid={`handover-reason-${testId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value as HandoverReason | '')}
            className={fieldCls}
          >
            <option value=''>{t('taskGridV3.handover.reasonPlaceholder')}</option>
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`taskGridV3.handover.reason${r}`)}
              </option>
            ))}
          </select>
          <fieldset className='space-y-1'>
            <legend className='text-xs font-semibold text-studio-ink-muted'>
              {t('taskGridV3.handover.takeoverLabel')}
            </legend>
            {(['Continue', 'Restart'] as HandoverTakeover[]).map((mode) => (
              <label key={mode} className='flex items-start gap-1.5 text-xs text-studio-ink'>
                <input
                  type='radio'
                  name={`handover-takeover-${testId}`}
                  data-testid={`handover-takeover-${mode}-${testId}`}
                  checked={takeover === mode}
                  onChange={() => setTakeover(mode)}
                  className='mt-0.5 accent-[#F97316]'
                />
                <span>{t(`taskGridV3.handover.takeover${mode}`)}</span>
              </label>
            ))}
          </fieldset>
        </>
      )}

      <textarea
        aria-label={t('taskGridV3.handover.noteLabel')}
        data-testid={`handover-note-${testId}`}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        rows={2}
        placeholder={
          missingNote
            ? t('taskGridV3.handover.noteRequired')
            : t('taskGridV3.handover.notePlaceholder')
        }
        className={fieldCls}
      />
      <input
        type='text'
        aria-label={t('taskGridV3.reassignBriefAria')}
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder={t('taskGridV3.reassignBriefPlaceholder')}
        className={fieldCls}
      />
      <input
        type='date'
        aria-label={t('taskGridV3.reassignDueDateAria')}
        value={dueDate}
        onChange={(e) => setDueDate(e.target.value)}
        className={fieldCls}
      />

      <div className='flex flex-wrap items-center justify-end gap-1.5 pt-0.5'>
        <button
          type='button'
          onClick={onCancel}
          className='shrink-0 whitespace-nowrap rounded border border-studio-line bg-studio-paper-pure px-2.5 py-1 text-xs font-medium text-studio-ink-muted cursor-pointer'
        >
          {t('taskGridV3.cancelBtn')}
        </button>
        <button
          type='button'
          data-testid={`confirm-reassign-task-${testId}`}
          disabled={!canSubmit}
          onClick={() =>
            onConfirm({ userId, brief, dueDate, reason: reason || null, note, takeover })
          }
          className='shrink-0 whitespace-nowrap rounded bg-studio-accent-hover hover:bg-studio-accent-dark text-studio-accent-ink px-2.5 py-1 text-xs font-semibold disabled:opacity-50 cursor-pointer'
        >
          {busy ? t('taskGridV3.reassigningBtn') : t('taskGridV3.reassignConfirmBtn')}
        </button>
      </div>
    </div>
  );
};
