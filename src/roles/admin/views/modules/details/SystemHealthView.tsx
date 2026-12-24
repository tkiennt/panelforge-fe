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
import { Badge, Button, Card, PageHeader, TableStateRow } from '@/shared/ui';
import { useLocale } from '../resources/resourceFormat';
import { formatDateTime } from './detailFormat';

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
const STATUS_STYLE: Record<HealthStatus, { border: string; icon: string; text: string }> = {
  Healthy: {
    border: 'border-l-emerald-400',
    icon: 'bg-studio-mint-soft text-studio-success',
    text: 'text-studio-success',
  },
  Degraded: {
    border: 'border-l-studio-warning',
    icon: 'bg-studio-warning-soft text-studio-warning',
    text: 'text-studio-warning',
  },
  Down: {
    border: 'border-l-studio-danger',
    icon: 'bg-studio-danger-soft text-studio-danger',
    text: 'text-studio-danger',
  },
};

// Thành phần hỏng lên đầu danh sách để Admin thấy ngay việc cần xử lý.
const STATUS_ORDER: Record<HealthStatus, number> = { Down: 0, Degraded: 1, Healthy: 2 };

// Ngưỡng màu cho thời gian phản hồi: dưới 300 ms nhanh, dưới 1 giây chấp nhận được, còn lại chậm.
const latencyText = (ms: number) => (ms < 1000 ? 'text-studio-ink-subtle' : 'text-studio-warning');

export const HealthStatusBadge: React.FC<{ status: HealthStatus }> = ({ status }) => {
  const { t } = useTranslation();
  const Icon = STATUS_ICON[status];
  return (
    <Badge radius='md' wrap tone={STATUS_TONE[status]}>
      <Icon className='w-3.5 h-3.5' aria-hidden />
      {t(`admin.health.status.${status}`)}
    </Badge>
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
      <PageHeader
        accentRule={false}
        title={t('admin.health.title')}
        actions={
          <Button
            radius='xl'
            density='comfortable'
            onClick={() => refetch()}
            loading={isFetching}
            leadingIcon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.health.recheck')}
          </Button>
        }
      />

      {isLoading || error || !data ? (
        <table className='w-full'>
          <tbody>
            <TableStateRow
              emptyTestId='admin-table-empty'
              colSpan={1}
              kind={isLoading ? 'loading' : 'error'}
              message={isLoading ? t('admin.details.loading') : (error as Error)?.message}
              action={
                !isLoading && (
                  <Button radius='xl' density='comfortable' size='sm' onClick={() => refetch()}>
                    {t('admin.details.retry')}
                  </Button>
                )
              }
            />
          </tbody>
        </table>
      ) : (
        <>
          <Card
            radius='2xl'
            title={
              <span className={cn('flex items-center gap-3', STATUS_STYLE[data.status].text)}>
                <span className='size-3 shrink-0 rounded-full bg-current' aria-hidden />
                {t(`admin.health.summary.${data.status}`)}
              </span>
            }
            description={
              <span className='flex flex-wrap gap-x-3 gap-y-0.5 text-xs'>
                <span>
                  {t('admin.health.checkedAt', { time: formatDateTime(data.checkedAt, locale) })}
                </span>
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
              </span>
            }
            bodyClassName='p-0'
          >
            <ul className='divide-y divide-studio-line' aria-label={t('admin.health.title')}>
              {[...data.dependencies]
                .sort((x, y) => STATUS_ORDER[x.status] - STATUS_ORDER[y.status])
                .map((d) => {
                  const Icon = DEP_ICON[d.key] ?? Database;
                  const style = STATUS_STYLE[d.status];
                  return (
                    <li
                      key={d.key}
                      className={cn(
                        'flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 px-5 py-3',
                        d.status === 'Healthy' ? 'border-l-transparent' : style.border,
                      )}
                    >
                      <span
                        className={cn(
                          'inline-flex size-9 shrink-0 items-center justify-center rounded-xl',
                          style.icon,
                        )}
                        aria-hidden
                      >
                        <Icon className='w-4 h-4' />
                      </span>
                      <div className='min-w-0 flex-1 basis-48'>
                        <div className='font-medium text-studio-ink'>
                          {t(`admin.health.dependency.${d.key}`)}
                        </div>
                        <div className='text-xs text-studio-ink-subtle truncate' title={d.provider}>
                          {d.provider}
                        </div>
                        {d.reason && (
                          <p className={cn('mt-1 text-sm', style.text)}>
                            {d.key === 'email'
                              ? t(`admin.emailSettings.reason.${d.reason}`)
                              : t(`admin.health.reason.${d.reason}`)}
                          </p>
                        )}
                      </div>
                      <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-xs'>
                        {d.latencyMs != null && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 tabular-nums',
                              latencyText(d.latencyMs),
                            )}
                          >
                            <Clock3 className='w-3.5 h-3.5' aria-hidden />
                            <span className='sr-only'>{t('admin.health.latency')}: </span>
                            {d.latencyMs.toLocaleString(locale)} ms
                          </span>
                        )}
                        {d.queueDepth != null && (
                          <span className='tabular-nums text-studio-ink-subtle'>
                            {t('admin.health.queueDepth')}: {d.queueDepth.toLocaleString(locale)}
                          </span>
                        )}
                      </div>
                      <HealthStatusBadge status={d.status} />
                      {d.key === 'email' && d.status !== 'Healthy' && (
                        <Button
                          radius='xl'
                          density='comfortable'
                          size='sm'
                          variant='secondary'
                          onClick={() => onNavigate({ tab: 'email-settings' })}
                        >
                          {t('admin.health.openEmailSettings')}
                        </Button>
                      )}
                    </li>
                  );
                })}
            </ul>
          </Card>

          <Card radius='2xl' title={t('admin.health.signalsTitle')} bodyClassName='p-0'>
            {data.signals.length === 0 ? (
              <p className='p-5 text-sm text-studio-ink-subtle'>{t('admin.health.noSignals')}</p>
            ) : (
              <ul className='divide-y divide-studio-line'>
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
                            ? 'border-l-studio-warning'
                            : s.count > 0
                              ? 'border-l-blue-400'
                              : 'border-l-transparent',
                        )}
                      >
                        <Badge radius='md' wrap tone={tone}>
                          <Icon className='w-3.5 h-3.5' aria-hidden />
                          <span className='tabular-nums'>{s.count.toLocaleString(locale)}</span>
                        </Badge>
                        <div
                          className='min-w-0 flex-1 basis-60'
                          title={t(`admin.health.signal.${s.key}.hint`)}
                        >
                          <div
                            className={cn(
                              'font-medium',
                              s.count > 0 ? 'text-studio-ink' : 'text-studio-ink-subtle',
                            )}
                          >
                            {t(`admin.health.signal.${s.key}.label`)}
                          </div>
                        </div>
                        {s.oldestAt && (
                          <span className='text-xs text-studio-ink-subtle tabular-nums whitespace-nowrap'>
                            {t('admin.health.colOldest')}: {formatDateTime(s.oldestAt, locale)}
                          </span>
                        )}
                        {target && s.count > 0 && (
                          <Button
                            radius='xl'
                            density='comfortable'
                            size='sm'
                            variant='secondary'
                            aria-label={`${t('admin.health.open')}: ${t(`admin.health.signal.${s.key}.label`)}`}
                            title={t('admin.health.open')}
                            onClick={() => onNavigate(target)}
                          >
                            <ChevronRight className='w-4 h-4' aria-hidden />
                          </Button>
                        )}
                      </li>
                    );
                  })}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
};
