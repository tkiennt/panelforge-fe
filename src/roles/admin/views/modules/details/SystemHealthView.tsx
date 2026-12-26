import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { adminDetailService, HealthStatus, SignalKey } from '@/services/adminDetail.service';
import { Button, Card, TableStateRow } from '@/shared/ui';
import { useLocale } from '../resources/resourceFormat';
import { formatDateTime } from './detailFormat';

const healthTone = (status: HealthStatus) =>
  status === 'Down' ? 'rework' : status === 'Degraded' ? 'todo' : 'done';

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

// Thành phần hỏng lên đầu danh sách để Admin thấy ngay việc cần xử lý.
const STATUS_ORDER: Record<HealthStatus, number> = { Down: 0, Degraded: 1, Healthy: 2 };

// Ngưỡng màu cho thời gian phản hồi: dưới 300 ms nhanh, dưới 1 giây chấp nhận được, còn lại chậm.
const latencyText = (ms: number) => (ms < 1000 ? 'text-studio-ink-subtle' : 'text-studio-warning');

export const HealthStatusBadge: React.FC<{ status: HealthStatus }> = ({ status }) => {
  const { t } = useTranslation();
  return <StatusText tone={healthTone(status)}> {t(`admin.health.status.${status}`)}</StatusText>;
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
    <div className='space-y-4'>
      <header className='flex flex-wrap items-center justify-end gap-2'>
        <h1 className='sr-only'>{t('admin.health.title')}</h1>
        <Button
          onClick={() => refetch()}
          loading={isFetching}
          leadingIcon={<RefreshCw className='w-4 h-4' />}
        >
          {t('admin.health.recheck')}
        </Button>
      </header>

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
                  <Button size='sm' onClick={() => refetch()}>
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
            className='admin-frame admin-frame-flush'
            title={
              <StatusText
                className='text-base font-bold text-studio-ink'
                tone={healthTone(data.status)}
              >
                {' '}
                {t(`admin.health.summary.${data.status}`)}
              </StatusText>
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
                  return (
                    <li
                      key={d.key}
                      className='flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3'
                    >
                      <div className='min-w-0 flex-1 basis-48'>
                        <div className='font-medium text-studio-ink'>
                          {t(`admin.health.dependency.${d.key}`)}
                        </div>
                        <div className='text-xs text-studio-ink-subtle truncate' title={d.provider}>
                          {d.provider}
                        </div>
                        {d.reason && (
                          <p
                            className={cn(
                              'mt-1 text-sm',
                              d.status === 'Down' ? 'text-studio-danger' : 'text-studio-ink-muted',
                            )}
                          >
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

          <Card
            className='admin-frame admin-frame-flush'
            title={t('admin.health.signalsTitle')}
            bodyClassName='p-0'
          >
            {!data.signals.some((s) => s.count > 0 || s.warning || s.oldestAt) ? (
              <p className='p-5 text-sm text-studio-ink-subtle'>{t('admin.health.noSignals')}</p>
            ) : (
              <ul className='divide-y divide-studio-line'>
                {data.signals
                  .filter((s) => s.count > 0 || s.warning || s.oldestAt)
                  .sort((x, y) => Number(y.count > 0) - Number(x.count > 0))
                  .map((s) => {
                    const target = SIGNAL_TARGET[s.key];

                    return (
                      <li
                        key={s.key}
                        className='flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3'
                      >
                        <StatusText
                          tone={
                            /fail|stuck|mismatch/i.test(s.key)
                              ? 'rework'
                              : s.warning
                                ? 'todo'
                                : 'waiting'
                          }
                        >
                          <span className='tabular-nums'>
                            {s.count > 0
                              ? s.count.toLocaleString(locale)
                              : s.warning
                                ? t('admin.health.warning')
                                : t('admin.health.waiting')}
                          </span>
                        </StatusText>
                        <div
                          className='min-w-0 flex-1 basis-36'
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
