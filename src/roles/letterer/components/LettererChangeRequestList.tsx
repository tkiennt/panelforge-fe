import React, { useId, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { formatDate } from '@/shared/ui/dashboard/format';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';

export type LettererCrState = 'open' | 'objected' | 'resubmitted' | 'closed';

export interface LettererCrItem {
  key: string;
  /** Có khi là ChangeRequest thật; bỏ trống với nhận xét trả bài của ô lưới V3. */
  changeRequestId?: string;
  /** `v2`: CR gắn Assignment (nộp lại bằng resolveChangeRequest); `v3`: ô lưới (nộp lại ô). */
  kind: 'v2' | 'v3';
  pageNumber?: number | null;
  panelNumber?: number | null;
  description: string;
  state: LettererCrState;
  round?: number | null;
  createdAt?: string | null;
  objectionReason?: string | null;
  keepReason?: string | null;
  keptAt?: string | null;
  /** Người xem là người chịu trách nhiệm sửa. */
  isMine: boolean;
}

export interface LettererChangeRequestListProps {
  items: LettererCrItem[];
  onOpenPage: (pageNumber: number | null | undefined) => void;
  onObject?: (changeRequestId: string, reason: string) => Promise<void>;
  /** "Đã sửa, nộp lại" tại bàn chữ; không truyền thì nút chỉ mở trang trên bàn chữ. */
  onResubmit?: (item: LettererCrItem) => Promise<void> | void;
  /** Khoá nút nộp lại khi đang gửi. */
  isResubmitting?: boolean;
  emptyText?: string;
}

const STATE_TONE: Record<LettererCrState, DashboardTone> = {
  open: 'bad',
  objected: 'warn',
  resubmitted: 'warn',
  closed: 'todo',
};

const ObjectionForm: React.FC<{
  changeRequestId: string;
  onObject: (changeRequestId: string, reason: string) => Promise<void>;
}> = ({ changeRequestId, onObject }) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError(t('production.lettererCr.reasonRequired', 'Cần nhập lý do phản đối.'));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onObject(changeRequestId, trimmed);
      setReason('');
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t('production.lettererCr.objectFailed', 'Không gửi được phản đối.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className='mt-2 text-xs'>
      <summary className='cursor-pointer font-semibold text-studio-ink-muted hover:text-studio-ink'>
        {t('production.lettererCr.objectToggle', 'Phản đối yêu cầu này…')}
      </summary>
      <div className='mt-2 space-y-2'>
        <label htmlFor={fieldId} className='block font-semibold text-studio-ink-muted'>
          {t('production.lettererCr.reasonLabel', 'Lý do (bắt buộc)')}
        </label>
        <textarea
          id={fieldId}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
          rows={3}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${fieldId}-error` : undefined}
          className={cn(
            'w-full rounded-lg border bg-studio-paper-pure p-2 text-xs text-studio-ink focus:outline-hidden focus:ring-1',
            error
              ? 'border-studio-danger/30 focus:ring-studio-danger/40'
              : 'border-studio-line focus:ring-studio-accent',
          )}
        />
        {error && (
          <p id={`${fieldId}-error`} className={cn('text-xs', toneTokens.bad.text)}>
            {error}
          </p>
        )}
        <Button size='sm' variant='danger' loading={busy} onClick={() => void submit()}>
          {t('production.lettererCr.sendObjection', 'Gửi phản đối cho Editor')}
        </Button>
      </div>
    </details>
  );
};

/** Danh sách yêu cầu sửa của Letterer (L05, ghim trên cột phải bàn chữ — L11). */
export const LettererChangeRequestList: React.FC<LettererChangeRequestListProps> = ({
  items,
  onOpenPage,
  onObject,
  onResubmit,
  isResubmitting = false,
  emptyText,
}) => {
  const { t } = useTranslation();

  if (items.length === 0) {
    return (
      <p className='text-xs text-studio-ink-subtle'>
        {emptyText ?? t('production.lettererCr.empty', 'Không có yêu cầu sửa.')}
      </p>
    );
  }

  const stateLabel: Record<LettererCrState, string> = {
    open: t('production.lettererCr.state.open', 'Cần sửa'),
    objected: t('production.lettererCr.state.objected', 'Đã phản đối · chờ Editor'),
    resubmitted: t('production.lettererCr.state.resubmitted', 'Đã nộp lại · chờ Editor'),
    closed: t('production.lettererCr.state.closed', 'Đã đóng'),
  };

  return (
    <ul className='space-y-2.5'>
      {items.map((item) => (
        <li
          key={item.key}
          className={cn(
            'rounded-xl border p-3',
            item.isMine && item.state === 'open'
              ? 'border-studio-danger/30 bg-studio-danger-soft'
              : 'border-studio-line-card bg-studio-paper-pure',
          )}
        >
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <span className='text-xs font-semibold text-studio-ink'>
              {item.panelNumber != null
                ? t(
                    'production.lettererCr.panelLayer',
                    { panel: item.panelNumber },
                    `K${item.panelNumber} · Chữ`,
                  )
                : item.pageNumber != null
                  ? t(
                      'production.lettererCr.pageLayer',
                      { page: item.pageNumber },
                      `Tr.${item.pageNumber} · Chữ`,
                    )
                  : t('production.lettererCr.layer', 'Chữ')}
            </span>
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-xs font-semibold',
                toneTokens[STATE_TONE[item.state]].chip,
              )}
            >
              {stateLabel[item.state]}
            </span>
          </div>
          <p className='mt-1.5 whitespace-pre-line text-sm text-studio-ink'>{item.description}</p>
          <p className='mt-1 text-xs text-studio-ink-subtle'>
            {[
              item.round != null && item.round > 0
                ? t('production.lettererCr.round', { n: item.round }, `vòng ${item.round}`)
                : null,
              item.createdAt ? formatDate(item.createdAt) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {item.objectionReason && (
            <div className='mt-2 rounded-lg border border-studio-warning-line bg-studio-warning-soft px-2.5 py-1.5 text-xs text-studio-ink'>
              <span className='font-semibold'>
                {item.isMine
                  ? t('production.lettererCr.yourObjection', 'Bạn phản đối:')
                  : t('production.lettererCr.objection', 'Đã phản đối:')}
              </span>{' '}
              {item.objectionReason}
            </div>
          )}
          {item.keepReason && (
            <div className='mt-2 rounded-lg border border-studio-danger/30 bg-studio-danger-soft px-2.5 py-1.5 text-xs text-studio-ink'>
              <span className='font-semibold'>
                {t('production.lettererCr.keptByEditor', 'Editor giữ yêu cầu:')}
              </span>{' '}
              {item.keepReason}
              {item.keptAt && (
                <span className='text-studio-ink-subtle'> · {formatDate(item.keptAt)}</span>
              )}
            </div>
          )}
          {item.isMine && item.state === 'open' && (
            <div className='mt-2.5'>
              <Button
                size='sm'
                variant='primary'
                loading={Boolean(onResubmit) && isResubmitting}
                onClick={() => (onResubmit ? void onResubmit(item) : onOpenPage(item.pageNumber))}
              >
                {t('production.lettererCr.fixAndResubmit', 'Đã sửa, nộp lại')}
              </Button>
              {item.changeRequestId && onObject && (
                <ObjectionForm changeRequestId={item.changeRequestId} onObject={onObject} />
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
};
