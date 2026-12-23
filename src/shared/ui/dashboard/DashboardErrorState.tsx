import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, RotateCw } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';

export interface DashboardErrorStateProps {
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Chi tiết kỹ thuật (mã lỗi, request id) giấu sau nút "Chi tiết". */
  details?: string;
  /**
   * Thử tải lại. Phải reject khi vẫn lỗi, ví dụ `() => query.refetch({ throwOnError: true })`;
   * resolve nghĩa là đã kết nối lại.
   */
  onRetry: () => unknown;
  /** Giây chờ trước lần tự thử đầu tiên; mỗi lần lỗi tiếp theo gấp đôi. 0 = chỉ thử khi bấm. */
  autoRetrySeconds?: number;
  /** Số lần tự thử tối đa; hết lượt thì chỉ còn nút "Thử lại ngay". */
  maxAutoRetries?: number;
  className?: string;
}

type Phase = 'wait' | 'try' | 'ok';

const KEY = 'dashboard.error';
// A retry that answers instantly would look like nothing happened; hold "connecting" briefly.
const MIN_TRY_MS = 700;

/**
 * Inline alert for a widget whose data failed to load. Retries on its own after a countdown that
 * doubles on every failure, and always offers a manual retry.
 */
export const DashboardErrorState: React.FC<DashboardErrorStateProps> = ({
  title,
  description,
  details,
  onRetry,
  autoRetrySeconds = 5,
  maxAutoRetries = 3,
  className,
}) => {
  const { t } = useTranslation('shared');
  const reduceMotion = useReducedMotion();
  const detailsId = useId();
  const [phase, setPhase] = useState<Phase>('wait');
  const [failures, setFailures] = useState(0);
  const [left, setLeft] = useState(autoRetrySeconds);
  const [showDetails, setShowDetails] = useState(false);

  const onRetryRef = useRef(onRetry);
  onRetryRef.current = onRetry;
  const busy = useRef(false);
  const mounted = useRef(false);
  // Set on every mount: StrictMode runs mount → cleanup → mount, so a cleanup-only effect would leave it false.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const autoEnabled = autoRetrySeconds > 0 && failures < maxAutoRetries;

  const attempt = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setPhase('try');
    const minWait = new Promise((resolve) => setTimeout(resolve, reduceMotion ? 0 : MIN_TRY_MS));
    try {
      await Promise.all([Promise.resolve().then(() => onRetryRef.current()), minWait]);
      if (mounted.current) setPhase('ok');
    } catch {
      if (!mounted.current) return;
      const next = autoRetrySeconds * 2 ** (failures + 1);
      setFailures((n) => n + 1);
      setLeft(next);
      setPhase('wait');
    } finally {
      busy.current = false;
    }
  }, [autoRetrySeconds, failures, reduceMotion]);

  useEffect(() => {
    if (phase !== 'wait' || !autoEnabled) return;
    const id = setTimeout(() => {
      if (left <= 1) void attempt();
      else setLeft(left - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [phase, left, autoEnabled, attempt]);

  let statusLine: string;
  if (phase === 'try') statusLine = t(`${KEY}.connecting`, 'Đang kết nối lại…');
  else if (phase === 'ok') statusLine = t(`${KEY}.connected`, 'Đã kết nối lại');
  else if (autoEnabled) statusLine = t(`${KEY}.retryIn`, { seconds: left });
  else statusLine = t(`${KEY}.retryManual`, 'Bấm thử lại khi sẵn sàng');

  return (
    <Alert
      tone={phase === 'ok' ? 'success' : 'danger'}
      title={title ?? t(`${KEY}.title`, 'Không tải được dữ liệu')}
      className={className}
      data-s={phase}
      data-zap={failures > 0}
      data-auto={autoEnabled}
      data-testid='dashboard-error-state'
      action={
        <>
          <Button
            variant='secondary'
            size='sm'
            aria-disabled={phase === 'try'}
            onClick={() => {
              if (phase === 'wait') void attempt();
            }}
            leadingIcon={
              <RotateCw
                aria-hidden='true'
                className={cn(phase === 'try' && 'motion-safe:animate-spin')}
              />
            }
          >
            {phase === 'try'
              ? t(`${KEY}.connectingShort`, 'Đang kết nối')
              : t(`${KEY}.retryNow`, 'Thử lại ngay')}
          </Button>
          <span
            aria-live='polite'
            className='text-xs text-studio-ink-muted tabular-nums'
            data-testid='dashboard-error-status'
          >
            {statusLine}
          </span>
        </>
      }
    >
      <p className='text-xs text-studio-ink-muted'>
        {description ?? t(`${KEY}.description`, 'Lỗi này thường chỉ là tạm thời')}
      </p>
      {details && (
        <div className='mt-1.5'>
          <button
            type='button'
            className='-ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs font-medium text-studio-ink-subtle hover:bg-studio-hover hover:text-studio-ink focus-visible:outline-2 focus-visible:outline-[var(--studio-focus-ring)] [&_svg]:size-3.5'
            aria-expanded={showDetails}
            aria-controls={detailsId}
            onClick={() => setShowDetails((v) => !v)}
          >
            {t(`${KEY}.details`, 'Chi tiết')}
            <ChevronDown
              aria-hidden='true'
              className={cn(
                'transition-transform motion-reduce:transition-none',
                showDetails && 'rotate-180',
              )}
            />
          </button>
          <code
            id={detailsId}
            hidden={!showDetails}
            className='mt-1.5 block rounded-[var(--studio-radius-md)] border border-studio-line-soft bg-studio-paper px-3 py-2 font-mono text-xs text-studio-ink-muted whitespace-pre-wrap break-all'
          >
            {details}
          </code>
        </div>
      )}
    </Alert>
  );
};
