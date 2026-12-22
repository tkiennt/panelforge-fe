import React, { useEffect, useState } from 'react';
import { AlertCircle, Files, HardDrive, HelpCircle, RefreshCw, Trash2 } from 'lucide-react';
import { adminService, type StorageUsageDto } from '@/services/admin.service';
import { quotaService } from '@/services/quota.service';
import { ConfirmDialog, EmptyState, Pagination, useClientPagination } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import { SummaryBand, Button, Card, PageHeader, ToastPortal } from '@/shared/ui';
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
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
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
    <div className='space-y-6'>
      <ToastPortal className='pf-admin' toast={toast} onClose={clearToast} />
      <PageHeader
        accentRule={false}
        title={t('admin.storageUsage.title')}
        actions={
          <div className='flex items-center gap-2'>
            {(data?.orphanBytes ?? 0) > 0 && (
              <Button
                radius='xl'
                density='comfortable'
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
              radius='xl'
              density='comfortable'
              variant='primary'
              size='sm'
              onClick={handleRefresh}
              disabled={refreshing || data?.isRefreshing}
              loading={refreshing}
              leadingIcon={<RefreshCw className='size-4' />}
            >
              {t('admin.storageUsage.actions.refresh')}
            </Button>
          </div>
        }
      />

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <SummaryBand
              layout='anchor'
              items={[
                {
                  label: t('admin.storageUsage.metrics.totalStorage'),
                  value: formatBytes(data.totalBytes),
                  hint: measuredLabel,
                  icon: <HardDrive className='size-5' />,
                },
                {
                  label: t('admin.storageUsage.metrics.objectCount'),
                  value: data.objectCount.toLocaleString(resolveLocale()),
                  icon: <Files className='size-5' />,
                },
                {
                  label: t('admin.storageUsage.metrics.orphanFiles'),
                  value: formatBytes(data.orphanBytes),
                  tone: data.orphanBytes > 0 ? 'warning' : 'default',
                  icon: <AlertCircle className='size-5' />,
                },
                {
                  label: t('admin.storageUsage.metrics.unattributed'),
                  value: formatBytes(data.unattributedBytes),
                  icon: <HelpCircle className='size-5' />,
                },
              ]}
            />
          )}

          {data?.lastError && (
            <div className='rounded-xl border border-studio-danger/40 bg-studio-danger-soft px-4 py-2.5 text-xs text-studio-danger'>
              {t('admin.storageUsage.lastError', { error: data.lastError })}
            </div>
          )}

          {!loading && (!data || data.workspaces.length === 0) ? (
            <EmptyState title={t('admin.storageUsage.empty')} />
          ) : (
            <Card radius='2xl' bodyClassName='p-0'>
              <div className={adminTable.wrap}>
                <table className={adminTable.table}>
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
                        <td className={`${adminTable.td} tabular-nums`}>
                          {formatBytes(r.r2Bytes)}
                        </td>
                        <td className={`${adminTable.td} tabular-nums text-studio-ink-subtle`}>
                          {formatBytes(r.dbBytes)}
                        </td>
                        <td className={`${adminTable.td} tabular-nums`}>
                          {r.diffBytes === 0 ? '0 B' : formatBytes(r.diffBytes)}
                        </td>
                        <td className={`${adminTable.td} tabular-nums`}>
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
            </Card>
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
