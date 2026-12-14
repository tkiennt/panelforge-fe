import React from 'react';
import type { AuditLogDto } from '@/services/admin.service';
import { formatActionLabel, formatEntityLabel } from '@/shared/utils/auditLogUtils';
import { useTranslation } from '@/lib/i18n';
import { Pagination, useClientPagination } from '@/shared/ui';
import { formatDateTime } from './detailFormat';

/** Recent system audit log list (reads from audit_logs, BR-18). */
export const ActivityList: React.FC<{
  items: AuditLogDto[];
  locale: string;
  emptyLabel: string;
  showActor?: boolean;
}> = ({ items, locale, emptyLabel, showActor }) => {
  const { t } = useTranslation('admin');
  const { page, totalPages, pageItems, total, setPage } = useClientPagination(items, 10);
  if (items.length === 0) return <p className='text-sm text-studio-ink-subtle'>{emptyLabel}</p>;
  return (
    <>
      <ol className='divide-y divide-studio-line/70'>
        {pageItems.map((log) => {
          const upperAction = log.action?.trim().toUpperCase() ?? '';
          const actionIncludesEntity =
            upperAction.startsWith('CREATE_') ||
            upperAction.startsWith('UPDATE_') ||
            upperAction.startsWith('DELETE_');
          return (
            <li key={log.id} className='py-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1'>
              <span className='text-xs text-studio-ink-subtle tabular-nums whitespace-nowrap'>
                {formatDateTime(log.timestampUtc ?? log.createdAt, locale)}
              </span>
              <span className='text-sm text-studio-ink-muted'>{formatActionLabel(log.action)}</span>
              {!actionIncludesEntity && (
                <span className='text-sm text-studio-ink-muted'>
                  {formatEntityLabel(log.entityName)}
                </span>
              )}
              {showActor && log.userEmail && (
                <span className='text-xs text-studio-ink-subtle break-all'>{log.userEmail}</span>
              )}
            </li>
          );
        })}
      </ol>
      {totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          shown={pageItems.length}
          total={total}
          unit={t('details.activityUnit')}
          onPageChange={setPage}
        />
      )}
    </>
  );
};
