import { Panel } from '@/shared/ui/dashboard/Panel';
import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { adminDetailService } from '@/services/adminDetail.service';
import { quotaService } from '@/services/quota.service';
import { Button, PageHeader, TableStateRow } from '@/shared/ui';
import { adminTable } from '../../components/adminUiStyles';
import { HealthBadge, UsageBar } from '../resources/ResourceMeters';
import { useLocale } from '../resources/resourceFormat';
import { BackButton, InfoRow, SummaryNumber } from '@/shared/ui';
import { ActivityList } from './AuditActivityList';
import { formatDateTime } from './detailFormat';
import { AI_IMAGE_STUDIO_QUOTA_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

/**
 * Admin → Tài nguyên → Chi tiết Studio (OPS-31). Số tài nguyên cùng nguồn với bảng Tài nguyên; nút "Cấu hình tài nguyên"
 * mở đúng hộp thoại của bảng đó (bắt lý do, ghi Nhật ký). Series chỉ hiện tên và số chương, không mở nội dung (BR-07).
 */
export const AdminStudioDetailView: React.FC<{
  workspaceId: string;
  onPolicy?: () => void;
  onBack: () => void;
  onOpenUser: (userId: string) => void;
}> = ({ workspaceId, onBack, onOpenUser, onPolicy }) => {
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['adminStudioDetail', workspaceId],
    queryFn: () => adminDetailService.getWorkspace(workspaceId),
  });
  const { data: policy } = useQuery({
    queryKey: ['adminQuotaPolicy'],
    queryFn: () => quotaService.getPolicy(),
  });

  if (isLoading || error || !data) {
    return (
      <div className='space-y-4'>
        <BackButton label={t('admin.details.studio.back')} onClick={onBack} />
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
      </div>
    );
  }

  const r = data.resources;
  const warn = policy?.warningThresholdPercent ?? 80;
  const n = (v: number) => v.toLocaleString(locale);
  const minutes = (v: number | null) =>
    v == null
      ? t('admin.details.studio.defaultPolicy')
      : t('admin.details.studio.minutes', { n: v });

  return (
    <div className='space-y-4'>
      <BackButton label={t('admin.details.studio.back')} onClick={onBack} />
      <PageHeader
        accentRule={false}
        title={r.name}
        description={t('admin.details.studio.owner', { name: r.ownerName || r.ownerEmail })}
        actions={
          <>
            {onPolicy && <Button onClick={onPolicy}>{t('admin.nav.items.sessionPolicy')}</Button>}
            <Button
              onClick={() => refetch()}
              loading={isFetching}
              leadingIcon={<RefreshCw className='w-4 h-4' />}
            >
              {t('admin.details.refresh')}
            </Button>
          </>
        }
      />

      <Panel
        emphasis='frame'
        title={t('admin.details.studio.resources')}
        actions={r.health !== 'Ok' && <HealthBadge health={r.health} />}
      >
        <div className='grid gap-4 grid-cols-1 md:grid-cols-2 xl:grid-cols-4'>
          <div>
            <div className='text-sm font-semibold mb-2'>{t('admin.details.studio.storage')}</div>
            <UsageBar
              meter={r.storage}
              type='Storage'
              warningPercent={warn}
              label={t('admin.details.studio.storage')}
            />
          </div>
          <div>
            <div className='text-sm font-semibold mb-2'>{t('admin.details.studio.aiTokens')}</div>
            {r.aiTokens ? (
              <UsageBar
                meter={r.aiTokens}
                type='AiTokens'
                warningPercent={warn}
                label={t('admin.details.studio.aiTokens')}
              />
            ) : (
              <span className='text-sm text-studio-ink-subtle'>
                {t('admin.details.studio.noAi')}
              </span>
            )}
          </div>
          {AI_IMAGE_STUDIO_QUOTA_UI_ENABLED && (
            <div>
              <div className='text-sm font-semibold mb-2'>{t('admin.details.studio.aiImages')}</div>
              {r.aiImages ? (
                <UsageBar
                  meter={r.aiImages}
                  type='AiImages'
                  warningPercent={warn}
                  label={t('admin.details.studio.aiImages')}
                />
              ) : (
                <span className='text-sm text-studio-ink-subtle'>
                  {t('admin.details.studio.noAi')}
                </span>
              )}
            </div>
          )}
          <div>
            <div className='text-sm font-semibold mb-2'>{t('admin.details.studio.aiRequests')}</div>
            {r.aiRequests ? (
              // Lượt gọi là số đếm như token nên định dạng giống AiTokens (OPS-24).
              <UsageBar
                meter={r.aiRequests}
                type='AiTokens'
                warningPercent={warn}
                label={t('admin.details.studio.aiRequests')}
              />
            ) : (
              <span className='text-sm text-studio-ink-subtle'>
                {t('admin.details.studio.noAi')}
              </span>
            )}
          </div>
        </div>
      </Panel>

      {(data.aiLast30Days.calls > 0 ||
        data.aiLast30Days.tokens > 0 ||
        data.aiLast30Days.failedCalls > 0 ||
        data.aiLast30Days.failedWorkflowRuns > 0) && (
        <Panel emphasis='frame' title={t('admin.details.studio.ai30Title')}>
          <div className='flex flex-wrap gap-4'>
            {data.aiLast30Days.tokens > 0 && (
              <SummaryNumber
                label={t('admin.details.studio.ai30Tokens')}
                value={n(data.aiLast30Days.tokens)}
              />
            )}
            {data.aiLast30Days.calls > 0 && (
              <SummaryNumber
                label={t('admin.details.studio.ai30Calls')}
                value={n(data.aiLast30Days.calls)}
              />
            )}
            {data.aiLast30Days.failedCalls > 0 && (
              <SummaryNumber
                label={t('admin.details.studio.ai30Failed')}
                value={n(data.aiLast30Days.failedCalls)}
              />
            )}
            {data.aiLast30Days.failedWorkflowRuns > 0 && (
              <SummaryNumber
                label={t('admin.details.studio.ai30FailedRuns')}
                value={n(data.aiLast30Days.failedWorkflowRuns)}
              />
            )}
          </div>
        </Panel>
      )}

      <div className='grid gap-4 grid-cols-1 xl:grid-cols-2'>
        <Panel emphasis='frame' title={t('admin.details.studio.settings')}>
          <dl className='divide-y divide-studio-line/70'>
            <InfoRow label={t('admin.details.studio.tokenSource')}>
              {r.sharedTokenPool
                ? t('admin.details.studio.tokenSourcePool')
                : t('admin.details.studio.tokenSourceMonthly')}
            </InfoRow>
            <InfoRow label={t('admin.details.studio.aiProvider')}>{data.aiProvider || '—'}</InfoRow>
            <InfoRow label={t('admin.details.studio.requestsPerMinute')}>
              {r.requestsPerMinuteLimit
                ? n(r.requestsPerMinuteLimit)
                : t('admin.resources.unlimited')}
            </InfoRow>
            <InfoRow label={t('admin.details.studio.aiReset')}>
              <span className='tabular-nums'>{formatDateTime(r.aiNextResetAt, locale)}</span>
            </InfoRow>
            <InfoRow label={t('admin.details.studio.sessionLifetime')}>
              {minutes(data.sessionLifetimeMinutes)}
            </InfoRow>
            <InfoRow label={t('admin.details.studio.sessionIdle')}>
              {minutes(data.sessionIdleTimeoutMinutes)}
            </InfoRow>
            <InfoRow label={t('admin.details.studio.maxSessions')}>
              {data.maxConcurrentSessions ?? t('admin.details.studio.defaultPolicy')}
            </InfoRow>
            <InfoRow label={t('admin.details.studio.createdAt')}>
              <span className='tabular-nums'>{formatDateTime(r.createdAt, locale)}</span>
            </InfoRow>
          </dl>
        </Panel>

        <Panel
          emphasis='frame'
          title={t('admin.details.studio.members', { n: data.members.length })}
          flush
        >
          {data.members.length === 0 ? (
            <p className='p-5 text-sm text-studio-ink-subtle'>
              {t('admin.details.studio.noMembers')}
            </p>
          ) : (
            <ul className='divide-y divide-studio-line/70'>
              {data.members.map((m) => (
                <li key={m.userId} className='flex flex-wrap items-center gap-3 px-5 py-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='font-semibold text-studio-ink truncate'>
                      {m.fullName || m.email}
                    </div>
                    <div className='text-xs text-studio-ink-subtle break-all'>{m.email}</div>
                  </div>
                  <span className='text-sm text-studio-ink-muted'>
                    {t(`workspace.roles.${m.role.toLowerCase()}`)}
                    {m.userId === data.ownerId && ` · ${t('workspace.owner')}`}
                  </span>
                  {m.status !== 'Active' && (
                    <StatusText tone='todo'>
                      {t(`admin.details.memberStatus.${m.status}`)}
                    </StatusText>
                  )}
                  {!m.userIsActive && (
                    <StatusText tone='rework'>{t('admin.details.user.locked')}</StatusText>
                  )}
                  <Button size='sm' variant='secondary' onClick={() => onOpenUser(m.userId)}>
                    {t('admin.details.studio.openUser')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel
        emphasis='frame'
        title={t('admin.details.studio.series', { n: data.series.length })}
        flush
      >
        {data.series.length === 0 ? (
          <p className='px-5 py-4 text-sm text-studio-ink-subtle'>
            {t('admin.details.studio.noSeries')}
          </p>
        ) : (
          <div className={adminTable.wrap}>
            <table className={`${adminTable.table} admin-rows`}>
              <thead className={adminTable.thead}>
                <tr>
                  <th className={adminTable.th}>{t('admin.details.studio.colTitle')}</th>
                  <th className={adminTable.th}>{t('admin.details.studio.colChapters')}</th>
                  <th className={adminTable.th}>{t('admin.details.studio.colPublished')}</th>
                  <th className={adminTable.th}>{t('admin.details.studio.colStatus')}</th>
                  <th className={adminTable.th}>{t('admin.details.studio.colCreated')}</th>
                </tr>
              </thead>
              <tbody className={adminTable.tbody}>
                {data.series.map((s) => (
                  <tr key={s.id} className={adminTable.tr}>
                    <td className={`${adminTable.td} font-semibold`}>{s.title}</td>
                    <td
                      data-label={t('admin.details.studio.colChapters')}
                      className={`${adminTable.td} tabular-nums`}
                    >
                      {n(s.chapterCount)}
                    </td>
                    <td
                      data-label={t('admin.details.studio.colPublished')}
                      className={`${adminTable.td} tabular-nums`}
                    >
                      {n(s.publishedChapterCount)}
                    </td>
                    <td data-label={t('admin.details.studio.colStatus')} className={adminTable.td}>
                      {t(
                        s.isCompleted
                          ? 'admin.details.studio.completed'
                          : 'admin.details.studio.ongoing',
                      )}
                    </td>
                    <td
                      data-label={t('admin.details.studio.colCreated')}
                      className={`${adminTable.td} tabular-nums whitespace-nowrap`}
                    >
                      {formatDateTime(s.createdAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel emphasis='frame' title={t('admin.details.recentActivity')}>
        <ActivityList
          items={data.recentActivity}
          locale={locale}
          emptyLabel={t('admin.details.noActivity')}
          showActor
        />
      </Panel>
    </div>
  );
};
