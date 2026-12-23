import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import type { LetterPageState } from '@/roles/letterer/lib/letterPageState';

export interface LettererCellStatusProps {
  /** Trạng thái ô Chữ của tôi ở trang đang mở; `null` khi trang không có ô của tôi. */
  state: LetterPageState | null;
  pageNumber: number;
  placed: number;
  total: number;
  /** Lý do chưa nộp được (còn lời chưa đặt, bóng lệch kịch bản…); `null` khi nộp được. */
  submitBlockedReason: string | null;
  canWithdraw: boolean;
  isBusy: boolean;
  error: string | null;
  /** Thử bắt đầu lại ô khi lần tự bắt đầu lúc mở trang bị lỗi. */
  onStart: () => void;
  onSubmit: () => void;
  onWithdraw: () => void;
  onOpenChanges: () => void;
}

const Chip: React.FC<{ tone: DashboardTone; children: React.ReactNode }> = ({ tone, children }) => (
  <span
    data-testid='letterer-desk-cell-status'
    className={cn(
      'rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
      toneTokens[tone].chip,
    )}
  >
    {children}
  </span>
);

/** Cụm trạng thái ô Chữ trên header bàn chữ (L09, mock `headR`). */
export const LettererCellStatus: React.FC<LettererCellStatusProps> = ({
  state,
  pageNumber,
  placed,
  total,
  submitBlockedReason,
  canWithdraw,
  isBusy,
  error,
  onStart,
  onSubmit,
  onWithdraw,
  onOpenChanges,
}) => {
  const { t } = useTranslation();

  const body = (() => {
    switch (state) {
      case null:
        return <Chip tone='muted'>{t('production.lettererDesk.viewOnly', 'Chỉ xem')}</Chip>;
      case 'locked':
        return (
          <Chip tone='todo'>
            {t('production.lettererLetter.lockedTitle', 'Chờ Editor duyệt bố cục')}
          </Chip>
        );
      case 'ready':
        // Bàn chữ tự bắt đầu ô khi mở; chỉ còn nút Thử lại khi lần tự bắt đầu bị lỗi.
        return error ? (
          <Button size='sm' variant='secondary' loading={isBusy} onClick={onStart}>
            {t('production.retry', 'Thử lại')}
          </Button>
        ) : (
          <Chip tone='doing'>
            {t(
              'production.lettererDesk.startingPage',
              { page: pageNumber },
              `Đang mở ô Chữ trang ${pageNumber}…`,
            )}
          </Chip>
        );
      case 'doing':
        return (
          <>
            <span
              data-testid='letterer-submit-reason'
              className={cn(
                'text-xs whitespace-nowrap',
                submitBlockedReason
                  ? 'font-medium text-studio-accent-text'
                  : 'text-studio-ink-muted',
              )}
            >
              {submitBlockedReason ?? t('production.lettererDesk.placedCount', { placed, total })}
            </span>
            <Button
              size='sm'
              variant='primary'
              loading={isBusy}
              disabled={Boolean(submitBlockedReason)}
              title={submitBlockedReason ?? undefined}
              onClick={onSubmit}
            >
              {t('production.lettererDesk.submit')}
            </Button>
          </>
        );
      case 'review':
        return (
          <>
            <Chip tone='warn'>
              {t('production.lettererDesk.waitingEditor', 'Chờ Editor duyệt')}
            </Chip>
            {canWithdraw && (
              <Button size='sm' variant='secondary' loading={isBusy} onClick={onWithdraw}>
                {t('production.lettererDesk.withdraw', 'Rút lại để sửa')}
              </Button>
            )}
          </>
        );
      case 'fix':
        return (
          <button
            type='button'
            onClick={onOpenChanges}
            className={cn(
              'cursor-pointer rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
              toneTokens.bad.chip,
            )}
            data-testid='letterer-desk-cell-status'
          >
            {t('production.lettererDesk.needsFix')}
          </button>
        );
      case 'done':
        return <Chip tone='ok'>{t('production.lettererLetter.state.done', 'Đã duyệt')}</Chip>;
    }
  })();

  return (
    <div className='flex flex-wrap items-center gap-2'>
      {body}
      {error && (
        <span
          role='alert'
          title={error}
          className={cn('max-w-64 truncate text-xs', toneTokens.bad.text)}
        >
          {error}
        </span>
      )}
    </div>
  );
};
