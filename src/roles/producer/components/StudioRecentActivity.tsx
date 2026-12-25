import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { formatDateTime, formatRelativeTime } from '@/lib/format';
import { Button } from '@/shared/ui/Button';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import {
  auditActionKind,
  auditTime,
  type AuditEntry,
} from '@/shared/views/studio-overview/auditEntry';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';

const ROWS = 5;
/** Tải dư để gộp các dòng giống nhau liền kề mà vẫn đủ số dòng. */
const FETCH = 30;

interface StudioRecentActivityProps {
  workspaceId: string;
  /** Để hiện tên thay cho email người thực hiện. */
  members: readonly WorkspaceMemberDto[];
  onOpenAuditModal?: () => void;
}

/** Vài dòng mới nhất của nhật ký Studio trước khi mở bộ lọc nhật ký. */
export const StudioRecentActivity: React.FC<StudioRecentActivityProps> = ({
  workspaceId,
  members,
  onOpenAuditModal,
}) => {
  const { t, lang } = useTranslation('workspace');
  const [now] = useState(() => new Date());
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['workspace', workspaceId, 'audit-logs', 'recent'],
    queryFn: () =>
      workspaceService.getWorkspaceAuditLogs(workspaceId, { page: 1, pageSize: FETCH }),
    enabled: Boolean(workspaceId),
  });
  const logs: AuditEntry[] = Array.isArray(data) ? data : (data?.items ?? []);

  const actorOf = (log: AuditEntry) => {
    const email = log.userEmail?.toLowerCase();
    return (
      (email && members.find((m) => m.email?.toLowerCase() === email)?.fullName) ||
      log.actorName ||
      log.userName ||
      log.userEmail ||
      t('members.audit.systemActor')
    );
  };
  const verbOf = (log: AuditEntry) => {
    const raw = log.action || log.operation || '';
    const kind = auditActionKind(raw);
    if (kind === 'CREATE') return t('members.audit.actionCreate');
    if (kind === 'UPDATE') return t('members.audit.actionUpdate');
    if (kind === 'DELETE') return t('members.audit.actionDelete');
    return t(`members.audit.actions.${raw}`, raw.replaceAll('_', ' '));
  };
  const rows: Array<{ key: string; actor: string; text: string; at?: string; count: number }> = [];
  for (const log of logs) {
    const actor = actorOf(log);
    const entity = log.entityName
      ? t(`members.audit.entities.${log.entityName}`, log.entityName)
      : '';
    const text = `${verbOf(log)} ${entity}`.trim().toLocaleLowerCase(lang);
    const last = rows[rows.length - 1];
    if (last && last.actor === actor && last.text === text) last.count += 1;
    else if (rows.length === ROWS) break;
    else
      rows.push({ key: log.id ?? String(rows.length), actor, text, at: auditTime(log), count: 1 });
  }

  return (
    <Panel
      title={t('producerStudioOverview.activity.title')}
      loading={isPending}
      data-testid='studio-recent-activity'
      headerClassName='flex-wrap [&>div]:max-w-full'
      actions={
        onOpenAuditModal && (
          <Button variant='secondary' size='sm' onClick={onOpenAuditModal}>
            {t('workspace.governance.auditTrail')}
          </Button>
        )
      }
    >
      {isError ? (
        <InlineRetry
          message={t('producerStudioOverview.activity.loadError')}
          retryLabel={t('producerStudioOverview.kpi.retry')}
          onRetry={() => void refetch()}
          block
        />
      ) : rows.length === 0 ? (
        <p className='text-studio-ink-muted'>{t('members.audit.empty')}</p>
      ) : (
        <ul className='divide-y divide-studio-line'>
          {rows.map((row) => (
            <li
              key={row.key}
              className='flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0'
            >
              <p className='min-w-0 [overflow-wrap:anywhere] text-sm text-studio-ink'>
                <strong className='font-semibold'>{row.actor}</strong> {row.text}
                {row.count > 1 && (
                  <span className='text-studio-ink-muted'>
                    {' '}
                    {t('producerStudioOverview.activity.times', { count: row.count })}
                  </span>
                )}
              </p>
              {row.at && (
                <time
                  dateTime={row.at}
                  title={formatDateTime(row.at)}
                  className='shrink-0 font-mono text-xs text-studio-ink-muted'
                >
                  {formatRelativeTime(row.at, now)}
                </time>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};
