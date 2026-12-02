import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button } from '@/shared/ui/Button';
import '@/styles/modules/lucian/lucian-090.css';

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
// The plug needs a moment on screen, or a fast retry would look like nothing happened.
const MIN_TRY_MS = 700;

/** Lucian #090: failed widget that counts down to an automatic retry and plugs back in. */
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
  const [waitFor, setWaitFor] = useState(autoRetrySeconds);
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
      setWaitFor(next);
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

  // Dot 0 is the original failed load; then one per retry.
  const dots = Array.from({ length: maxAutoRetries + 1 }, (_, i) => {
    if (i <= failures) return 'f';
    if (i === failures + 1 && phase === 'try') return 'cur';
    if (i === failures + 1 && phase === 'ok') return 'ok';
    return 'idle';
  });
  const dotClass: Record<string, string> = {
    f: 'bg-rose-500',
    cur: 'bg-amber-500',
    ok: 'bg-emerald-500',
    idle: 'bg-stone-200 dark:bg-stone-700',
  };

  let statusLine: string;
  if (phase === 'try') statusLine = t(`${KEY}.connecting`, 'Đang kết nối lại…');
  else if (phase === 'ok') statusLine = t(`${KEY}.connected`, 'Đã kết nối lại');
  else if (autoEnabled) statusLine = t(`${KEY}.retryIn`, { seconds: left });
  else statusLine = t(`${KEY}.retryManual`, 'Bấm thử lại khi sẵn sàng');

  return (
    <div
      className={cn('u090 flex flex-col items-center text-center px-4 py-6', className)}
      data-s={phase}
      data-zap={failures > 0}
      data-auto={autoEnabled}
      data-testid='dashboard-error-state'
    >
      <div key={failures} className='u090-err flex flex-col items-center'>
        <svg className='u090-plug h-[70px] w-[220px]' viewBox='0 0 220 70' aria-hidden='true'>
          <g className='u090-L'>
            <path className='u090-cord' d='M-14 54C24 54 40 35 72 35' />
            <path className='u090-pr' d='M100 28h14M100 42h14' />
            <rect className='u090-bd' x='68' y='19' width='34' height='32' rx='8' />
          </g>
          <g className='u090-spark'>
            <path d='M121 20l-2-7M129 24l5-5M113 24l-5-5M121 50l-2 7M129 46l5 5M113 46l-5 5' />
          </g>
          <g className='u090-R'>
            <rect className='u090-bd' x='124' y='17' width='38' height='36' rx='9' />
            <path className='u090-hole' d='M124 28h6M124 42h6' />
            <circle className='u090-led' cx='153' cy='25' r='3' />
            <path className='u090-cord' d='M162 35C188 35 194 16 236 16' />
          </g>
        </svg>
        <p className='mt-4 text-sm font-semibold text-stone-900 dark:text-stone-100'>
          {title ?? t(`${KEY}.title`, 'Không tải được dữ liệu')}
        </p>
        <p className='mt-1 text-xs text-stone-500 dark:text-stone-400'>
          {description ?? t(`${KEY}.description`, 'Lỗi này thường chỉ là tạm thời')}
        </p>
      </div>

      <div className='mt-3 flex items-center gap-2 text-xs font-medium text-stone-600 dark:text-stone-300 tabular-nums'>
        <span className='u090-dots flex gap-1' aria-hidden='true'>
          {dots.map((k, i) => (
            <i key={i} data-k={k} className={cn('h-1.5 w-[18px] rounded-full', dotClass[k])} />
          ))}
        </span>
        <span aria-live='polite' data-testid='dashboard-error-status'>
          {statusLine}
        </span>
      </div>

      {details && (
        <div className='mt-2 w-full max-w-sm'>
          <button
            type='button'
            className='u090-more inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 dark:hover:text-stone-100 [&_svg]:size-3.5'
            aria-expanded={showDetails}
            aria-controls={detailsId}
            onClick={() => setShowDetails((v) => !v)}
          >
            {t(`${KEY}.details`, 'Chi tiết')}
            <ChevronDown aria-hidden='true' />
          </button>
          <div id={detailsId} className='u090-det'>
            <div>
              <code className='mt-1.5 block rounded-xl bg-stone-100 dark:bg-stone-800 px-3 py-2.5 text-left font-mono text-xs text-stone-600 dark:text-stone-300 whitespace-pre-wrap break-all'>
                {details}
              </code>
            </div>
          </div>
        </div>
      )}

      <Button
        variant='secondary'
        className='u090-go mt-4'
        aria-disabled={phase === 'try'}
        onClick={() => {
          if (phase === 'wait') void attempt();
        }}
        leadingIcon={
          phase === 'ok' ? undefined : (
            <svg
              key={`${failures}-${phase}`}
              className='u090-ring'
              viewBox='0 0 20 20'
              aria-hidden='true'
              style={{ '--u090-sec': `${waitFor}s` } as React.CSSProperties}
            >
              <circle cx='10' cy='10' r='8' />
              <circle cx='10' cy='10' r='8' pathLength={100} />
            </svg>
          )
        }
      >
        {phase === 'try'
          ? t(`${KEY}.connectingShort`, 'Đang kết nối')
          : t(`${KEY}.retryNow`, 'Thử lại ngay')}
      </Button>
    </div>
  );
};
