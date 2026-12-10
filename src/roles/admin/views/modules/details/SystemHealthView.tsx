import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Cpu,
  Database,
  HardDrive,
  Mail,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import {
  adminDetailService,
  DependencyKey,
  HealthStatus,
  SignalKey,
} from '@/services/adminDetail.service';
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminTableState,
} from '../../components/AdminUi';
import { useLocale } from '../resources/resourceFormat';
import { formatDateTime } from './detailFormat';
import '@/styles/modules/lucian/lucian-238.css';

const STATUS_TONE: Record<HealthStatus, 'success' | 'warning' | 'danger'> = {
  Healthy: 'success',
  Degraded: 'warning',
  Down: 'danger',
};
const STATUS_ICON: Record<HealthStatus, React.FC<{ className?: string }>> = {
  Healthy: CheckCircle2,
  Degraded: AlertTriangle,
  Down: XCircle,
};
const DEP_ICON: Record<DependencyKey, React.FC<{ className?: string }>> = {
  database: Database,
  storage: HardDrive,
  ai: Cpu,
  email: Mail,
};

/** Một việc nền kẹt hay lỗi thì Admin mở màn nào để xử lý. */
export const SIGNAL_TARGET: Partial<Record<SignalKey, Record<string, string>>> = {
  aiCallsFailed24h: { tab: 'ai-config', view: 'usage' },
  aiRunsFailed24h: { tab: 'ai-config', view: 'usage' },
  aiRunsStuck: { tab: 'ai-config', view: 'usage' },
  aiRoutesMissing: { tab: 'ai-config', view: 'routes' },
  aiAuthFailing: { tab: 'ai-config', view: 'providers' },
  aiFallback24h: { tab: 'ai-config', view: 'routes' },
  emailsFailed24h: { tab: 'email-logs', result: 'failed' },
  paymentExceptions: { tab: 'payments', view: 'exceptions' },
  paymentDisputes: { tab: 'payments', view: 'exceptions' },
  sepayReconciliationMismatch: { tab: 'payments', view: 'reconciliation' },
};

/** Màu theo trạng thái: xanh lá ổn, vàng suy giảm, đỏ hỏng. */
const STATUS_STYLE: Record<
  HealthStatus,
  { strip: string; icon: string; panel: string; text: string }
> = {
  Healthy: {
    strip: 'bg-emerald-500',
    icon: 'bg-emerald-50 text-emerald-700',
    panel: 'border-emerald-200 bg-emerald-50/70',
    text: 'text-emerald-800',
  },
  Degraded: {
    strip: 'bg-amber-500',
    icon: 'bg-amber-50 text-amber-700',
    panel: 'border-amber-200 bg-amber-50/70',
    text: 'text-amber-800',
  },
  Down: {
    strip: 'bg-rose-500',
    icon: 'bg-rose-50 text-rose-700',
    panel: 'border-rose-200 bg-rose-50/70',
    text: 'text-rose-800',
  },
};

// Ngưỡng màu cho thời gian phản hồi: dưới 300 ms nhanh, dưới 1 giây chấp nhận được, còn lại chậm.
const latencyText = (ms: number) => (ms < 1000 ? 'text-admin-muted' : 'text-amber-700');

export const HealthStatusBadge: React.FC<{ status: HealthStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const Icon = STATUS_ICON[status];
  return (
    <AdminBadge tone={STATUS_TONE[status]}>
      <Icon className='w-3.5 h-3.5' aria-hidden />
      {t(`admin.health.status.${status}`)}
    </AdminBadge>
  );
};

/**
 * Admin → System Health (OPS-32): gọi thử DB, kho file, service AI, xem cấu hình email và đếm việc nền bị kẹt / lỗi.
 * Mỗi lần mở trang hoặc bấm "Kiểm tra lại" là một lần đo thật; tự làm mới mỗi phút khi đang mở.
 */
export const SystemHealthView: React.FC<{
  onNavigate: (params: Record<string, string>) => void;
}> = ({ onNavigate }) => {
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['adminSystemHealth'],
    queryFn: () => adminDetailService.getSystemHealth(),
    refetchInterval: 60_000,
  });

  return (
    <div className='space-y-6'>
      <AdminPageHeader
        title={t('admin.health.title')}
        actions={
          <AdminButton
            onClick={() => refetch()}
            isLoading={isFetching}
            icon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.health.recheck')}
          </AdminButton>
        }
      />

      {isLoading || error || !data ? (
        <table className='w-full'>
          <tbody>
            <AdminTableState
              colSpan={1}
              kind={isLoading ? 'loading' : 'error'}
              message={isLoading ? t('admin.details.loading') : (error as Error)?.message}
              action={
                !isLoading && (
                  <AdminButton size='sm' onClick={() => refetch()}>
                    {t('admin.details.retry')}
                  </AdminButton>
                )
              }
            />
          </tbody>
        </table>
      ) : (
        <>
          <section
            className={cn(
              'flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border px-5 py-4',
              STATUS_STYLE[data.status].panel,
            )}
            aria-label={t('admin.health.title')}
          >
            <div className={cn('flex items-center gap-3', STATUS_STYLE[data.status].text)}>
              {/* Lucian #238: the pulse says this banner is live; the page re-checks every minute. */}
              <span className='u238-pu' aria-hidden />
              <div>
                <div className='font-semibold'>{t(`admin.health.summary.${data.status}`)}</div>
                <div className='text-xs opacity-80'>
                  {t('admin.health.checkedAt', { time: formatDateTime(data.checkedAt, locale) })}
                </div>
              </div>
            </div>
            <div className='flex flex-wrap gap-2'>
              {(['Healthy', 'Degraded', 'Down'] as HealthStatus[]).map((status) => {
                const count = data.dependencies.filter((d) => d.status === status).length;
                if (count === 0) return null;
                const Icon = STATUS_ICON[status];
                return (
                  <AdminBadge key={status} tone={STATUS_TONE[status]}>
                    <Icon className='w-3.5 h-3.5' aria-hidden />
                    {count} {t(`admin.health.status.${status}`).toLowerCase()}
                  </AdminBadge>
                );
              })}
            </div>
            <div className='ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-admin-muted'>
              <span>
                {t('admin.health.startedAt', {
                  time: formatDateTime(data.serverStartedAt, locale),
                })}
              </span>
              {data.version && (
                <span className='font-mono' title={data.version}>
                  {t('admin.health.version', { version: data.version.split('+')[0] })}
                </span>
              )}
            </div>
          </section>

          <div className='grid gap-4 grid-cols-1 md:grid-cols-2 2xl:grid-cols-4'>
            {data.dependencies.map((d) => {
              const Icon = DEP_ICON[d.key] ?? Database;
              const style = STATUS_STYLE[d.status];
              return (
                <article
                  key={d.key}
                  className='relative flex flex-col overflow-hidden rounded-2xl border border-admin-line bg-admin-card p-5 shadow-xs'
                >
                  <span className={cn('absolute inset-x-0 top-0 h-1', style.strip)} aria-hidden />
                  <div className='flex items-start justify-between gap-3'>
                    <div className='flex items-center gap-3 min-w-0'>
                      <span
                        className={cn(
                          'inline-flex size-9 shrink-0 items-center justify-center rounded-xl',
                          style.icon,
                        )}
                        aria-hidden
                      >
                        <Icon className='w-4 h-4' />
                      </span>
                      <div className='min-w-0'>
                        <h3 className='font-semibold text-admin-ink-strong'>
                          {t(`admin.health.dependency.${d.key}`)}
                        </h3>
                        <div className='text-xs text-admin-muted truncate' title={d.provider}>
                          {d.provider}
                        </div>
                      </div>
                    </div>
                    <HealthStatusBadge status={d.status} />
                  </div>
                  <div className='mt-4 flex flex-wrap items-center gap-2 text-xs'>
                    {d.latencyMs != null && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 tabular-nums',
                          latencyText(d.latencyMs),
                        )}
                      >
                        <Clock3 className='w-3.5 h-3.5' aria-hidden />
                        {t('admin.health.latency')}: {d.latencyMs.toLocaleString(locale)} ms
                      </span>
                    )}
                    {d.queueDepth != null && (
                      <span className='tabular-nums text-admin-muted'>
                        {t('admin.health.queueDepth')}: {d.queueDepth.toLocaleString(locale)}
                      </span>
                    )}
                  </div>
                  {d.reason && (
                    <p
                      className={cn(
                        'mt-3 rounded-xl border px-3 py-2 text-sm',
                        style.panel,
                        style.text,
                      )}
                    >
                      {d.key === 'email'
                        ? t(`admin.emailSettings.reason.${d.reason}`)
                        : t(`admin.health.reason.${d.reason}`)}
                    </p>
                  )}
                  {d.key === 'email' && d.status !== 'Healthy' && (
                    <div className='mt-auto pt-3'>
                      <AdminButton
                        size='sm'
                        variant='secondary'
                        onClick={() => onNavigate({ tab: 'email-settings' })}
                      >
                        {t('admin.health.openEmailSettings')}
                      </AdminButton>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <AdminCard title={t('admin.health.signalsTitle')} bodyClassName='p-0'>
            {data.signals.length === 0 ? (
              <p className='p-5 text-sm text-admin-muted'>{t('admin.health.noSignals')}</p>
            ) : (
              <ul className='divide-y divide-admin-line'>
                {[...data.signals]
                  // Việc đang có vấn đề lên đầu, việc sạch xuống cuối.
                  .sort((x, y) => Number(y.count > 0) - Number(x.count > 0))
                  .map((s) => {
                    const target = SIGNAL_TARGET[s.key];
                    const tone = s.warning ? 'warning' : s.count > 0 ? 'info' : 'success';
                    const Icon = s.warning ? AlertTriangle : s.count > 0 ? Clock3 : CheckCircle2;
                    return (
                      <li
                        key={s.key}
                        className={cn(
                          'flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 px-5 py-3',
                          s.warning
                            ? 'border-l-amber-400'
                            : s.count > 0
                              ? 'border-l-blue-400'
                              : 'border-l-transparent',
                        )}
                      >
                        <AdminBadge tone={tone}>
                          <Icon className='w-3.5 h-3.5' aria-hidden />
                          <span className='tabular-nums'>{s.count.toLocaleString(locale)}</span>
                        </AdminBadge>
                        <div
                          className='min-w-0 flex-1 basis-60'
                          title={t(`admin.health.signal.${s.key}.hint`)}
                        >
                          <div
                            className={cn(
                              'font-medium',
                              s.count > 0 ? 'text-admin-ink-strong' : 'text-admin-muted',
                            )}
                          >
                            {t(`admin.health.signal.${s.key}.label`)}
                          </div>
                        </div>
                        {s.oldestAt && (
                          <span className='text-xs text-admin-muted tabular-nums whitespace-nowrap'>
                            {t('admin.health.colOldest')}: {formatDateTime(s.oldestAt, locale)}
                          </span>
                        )}
                        {target && s.count > 0 && (
                          <AdminButton
                            size='sm'
                            variant='secondary'
                            onClick={() => onNavigate(target)}
                            icon={<ChevronRight className='w-4 h-4' />}
                          >
                            {t('admin.health.open')}
                          </AdminButton>
                        )}
                      </li>
                    );
                  })}
              </ul>
            )}
          </AdminCard>
        </>
      )}
    </div>
  );
};
