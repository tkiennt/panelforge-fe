import { Panel } from '@/shared/ui/dashboard/Panel';
import React, { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { adminService, type StorageUsageDto } from '@/services/admin.service';
import { quotaService } from '@/services/quota.service';
import { Alert, ConfirmDialog, EmptyState, Pagination, useClientPagination } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import { SummaryBand, Button } from '@/shared/ui';
import { adminTable, useAdminToast } from './components/adminUiStyles';
import { resolveLocale } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const abs = Math.abs(bytes);
  const sign = bytes < 0 ? '-' : '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(abs) / Math.log(1024)));
  return `${sign}${(abs / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export const AdminStorageUsageView: React.FC = () => {
  const { t } = useTranslation();
  const { show: showToast } = useAdminToast();
  const [data, setData] = useState<StorageUsageDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmOrphanOpen, setConfirmOrphanOpen] = useState(false);
  const [deletingOrphans, setDeletingOrphans] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminService.getStorageUsage());
    } catch (e: any) {
      setError(e?.message ?? t('admin.storageUsage.errors.load'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const next = await adminService.refreshStorageUsage();
      setData(next);
      showToast(t('admin.storageUsage.toasts.refreshed'));
    } catch (e: any) {
      showToast(e?.message ?? t('admin.storageUsage.errors.refresh'), 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteOrphans = async () => {
    setDeletingOrphans(true);
    try {
      const res = await quotaService.deleteOrphanFiles();
      showToast(
        t('admin.storageUsage.toasts.orphansDeleted', {
          files: res.deletedFiles,
          bytes: formatBytes(res.deletedBytes),
        }),
      );
      setConfirmOrphanOpen(false);
      await handleRefresh();
    } catch (e: any) {
      showToast(e?.message ?? t('admin.storageUsage.errors.deleteOrphans'), 'error');
    } finally {
      setDeletingOrphans(false);
    }
  };

  const measuredLabel = data?.measuredAtUtc
    ? t('admin.storageUsage.measuredAt', {
        date: new Date(data.measuredAtUtc).toLocaleString(resolveLocale()),
      })
    : t('admin.storageUsage.notMeasured');
  const {
    page,
    totalPages,
    pageItems: workspacePageItems,
    total,
    setPage,
  } = useClientPagination(data?.workspaces ?? [], 20);

  return (
    <div className='space-y-4'>
      <header className='flex flex-wrap items-center justify-end gap-2'>
        <h1 className='sr-only'>{t('admin.storageUsage.title')}</h1>
        <div className='flex flex-wrap items-center gap-2'>
          {(data?.orphanBytes ?? 0) > 0 && (
            <Button
              variant='danger'
              size='sm'
              onClick={() => setConfirmOrphanOpen(true)}
              disabled={deletingOrphans}
              leadingIcon={<Trash2 className='size-4' />}
            >
              {t('admin.storageUsage.actions.deleteOrphans')}
            </Button>
          )}
          <Button
            variant={confirmOrphanOpen ? 'secondary' : 'primary'}
            size='sm'
            onClick={handleRefresh}
            disabled={refreshing || data?.isRefreshing}
            loading={refreshing}
            leadingIcon={<RefreshCw className='size-4' />}
          >
            {t('admin.storageUsage.actions.refresh')}
          </Button>
        </div>
      </header>

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <SummaryBand
              className='admin-metrics'
              items={[
                {
                  visible: Boolean(data.totalBytes),
                  label: t('admin.storageUsage.metrics.totalStorage'),
                  value: formatBytes(data.totalBytes),
                  hint: measuredLabel,
                },
                {
                  visible: Boolean(data.objectCount),
                  label: t('admin.storageUsage.metrics.objectCount'),
                  value: data.objectCount.toLocaleString(resolveLocale()),
                },
                {
                  visible: Boolean(data.orphanBytes),
                  label: t('admin.storageUsage.metrics.orphanFiles'),
                  value: formatBytes(data.orphanBytes),
                },
                {
                  visible: Boolean(data.unattributedBytes),
                  label: t('admin.storageUsage.metrics.unattributed'),
                  value: formatBytes(data.unattributedBytes),
                },
              ].filter((item) => item.visible)}
            />
          )}

          {data && !data.totalBytes && (
            <p className='text-sm text-studio-ink-muted'>{measuredLabel}</p>
          )}
          {data?.lastError && (
            <Alert tone='danger'>
              {t('admin.storageUsage.lastError', { error: data.lastError })}
            </Alert>
          )}

          {!loading && (!data || data.workspaces.length === 0) ? (
            <EmptyState title={t('admin.storageUsage.empty')} />
          ) : (
            <Panel emphasis='frame' flush>
              <div className={adminTable.wrap}>
                <table className={`${adminTable.table} admin-rows`}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>{t('admin.storageUsage.table.studio')}</th>
                      <th className={adminTable.th}>{t('admin.storageUsage.table.onR2')}</th>
                      <th className={adminTable.th}>{t('admin.storageUsage.table.inSystem')}</th>
                      <th className={adminTable.th}>{t('admin.storageUsage.table.difference')}</th>
                      <th className={adminTable.th}>{t('admin.storageUsage.table.orphanFiles')}</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {workspacePageItems.map((r) => (
                      <tr key={r.workspaceId} className={adminTable.tr}>
                        <td className={`${adminTable.td} font-medium text-studio-ink`}>
                          {r.workspaceName}
                        </td>
                        <td
                          data-label={t('admin.storageUsage.table.onR2')}
                          className={`${adminTable.td} tabular-nums`}
                        >
                          {formatBytes(r.r2Bytes)}
                        </td>
                        <td
                          data-label={t('admin.storageUsage.table.inSystem')}
                          className={`${adminTable.td} tabular-nums text-studio-ink-subtle`}
                        >
                          {formatBytes(r.dbBytes)}
                        </td>
                        <td
                          data-label={t('admin.storageUsage.table.difference')}
                          className={`${adminTable.td} tabular-nums`}
                        >
                          {r.diffBytes === 0 ? '0 B' : formatBytes(r.diffBytes)}
                        </td>
                        <td
                          data-label={t('admin.storageUsage.table.orphanFiles')}
                          className={`${adminTable.td} tabular-nums`}
                        >
                          {formatBytes(r.orphanBytes)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  shown={workspacePageItems.length}
                  total={total}
                  unit={t('admin.storageUsage.paginationUnit')}
                  onPageChange={setPage}
                />
              )}
            </Panel>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={confirmOrphanOpen}
        variant='type-to-confirm'
        title={t('admin.storageUsage.dialog.title')}
        description={t('admin.storageUsage.dialog.description')}
        confirmationText={t('admin.storageUsage.dialog.confirmationText')}
        confirmationInputLabel={t('admin.storageUsage.dialog.confirmationInputLabel')}
        confirmLabel={t('admin.storageUsage.dialog.confirm')}
        cancelLabel={t('admin.storageUsage.dialog.cancel')}
        closeLabel={t('admin.storageUsage.dialog.close')}
        confirmDisabled={deletingOrphans}
        onConfirm={handleDeleteOrphans}
        onCancel={() => setConfirmOrphanOpen(false)}
      />
    </div>
  );
};
