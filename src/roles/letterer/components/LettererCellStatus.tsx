import React from 'react';
import { useTranslation } from '@/lib/i18n';

import { Button } from '@/shared/ui/Button';
import type { LetterPageState } from '@/roles/letterer/lib/letterPageState';

export interface LettererCellStatusProps {
  /** Trạng thái ô Chữ của tôi ở trang đang mở; `null` khi trang không có ô của tôi. */
  state: LetterPageState | null;
  pageNumber: number;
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

export const LettererCellStatus: React.FC<LettererCellStatusProps> = ({
  state,
  pageNumber,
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
      case 'locked':
      case 'done':
        return null;
      case 'ready':
        // Bàn chữ tự bắt đầu ô khi mở; chỉ còn nút Thử lại khi lần tự bắt đầu bị lỗi.
        return error ? (
          <Button size='sm' variant='secondary' loading={isBusy} onClick={onStart}>
            {t('production.retry', 'Thử lại')}
          </Button>
        ) : (
          <span className='text-xs text-studio-ink-muted'>
            {t(
              'production.lettererDesk.startingPage',
              { page: pageNumber },
              `Đang mở ô Chữ trang ${pageNumber}…`,
            )}
          </span>
        );
      case 'doing':
        return (
          <>
            {submitBlockedReason && (
              <span data-testid='letterer-submit-reason' className='text-xs text-studio-ink-muted'>
                {submitBlockedReason}
              </span>
            )}
            <Button
              size='sm'
              variant={submitBlockedReason ? 'secondary' : 'primary'}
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
            className='focus-ring cursor-pointer text-xs font-semibold underline underline-offset-2'
          >
            {t('production.lettererDesk.needsFix')}
          </button>
        );
    }
  })();

  if (!body && !error) return null;
  return (
    <div className='flex flex-wrap items-center gap-2'>
      {body}
      {error && (
        <span role='alert' title={error} className='max-w-64 truncate text-xs text-studio-danger'>
          {error}
        </span>
      )}
    </div>
  );
};
