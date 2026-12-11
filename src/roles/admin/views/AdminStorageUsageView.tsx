import React, { useEffect, useState } from 'react';
import { AlertCircle, Files, HardDrive, HelpCircle, RefreshCw, Trash2 } from 'lucide-react';
import { adminService, type StorageUsageDto } from '@/services/admin.service';
import { quotaService } from '@/services/quota.service';
import { ConfirmDialog, EmptyState, Pagination, useClientPagination } from '@/shared/ui';
import { DashboardErrorState } from '@/shared/ui/dashboard';
import {
  AdminAnchorStrip,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminToast,
} from './components/AdminUi';
import { adminTable, useAdminToast } from './components/adminUiStyles';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const abs = Math.abs(bytes);
  const sign = bytes < 0 ? '-' : '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(abs) / Math.log(1024)));
  return `${sign}${(abs / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export const AdminStorageUsageView: React.FC = () => {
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
      setError(e?.message ?? 'Không tải được dữ liệu lưu trữ R2.');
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
      showToast('Đã đo lại dung lượng R2.');
    } catch (e: any) {
      showToast(e?.message ?? 'Không đo được dung lượng R2.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleDeleteOrphans = async () => {
    setDeletingOrphans(true);
    try {
      const res = await quotaService.deleteOrphanFiles();
      showToast(`Đã xoá ${res.deletedFiles} file mồ côi (${formatBytes(res.deletedBytes)}).`);
      setConfirmOrphanOpen(false);
      await handleRefresh();
    } catch (e: any) {
      showToast(e?.message ?? 'Không xoá được file mồ côi.', 'error');
    } finally {
      setDeletingOrphans(false);
    }
  };

  const measuredLabel = data?.measuredAtUtc
    ? `đo lúc ${new Date(data.measuredAtUtc).toLocaleString('vi-VN')}`
    : 'chưa đo';
  const {
    page,
    totalPages,
    pageItems: workspacePageItems,
    total,
    setPage,
  } = useClientPagination(data?.workspaces ?? [], 20);

  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clearToast} />
      <AdminPageHeader
        title='Lưu trữ R2'
        actions={
          <div className='flex items-center gap-2'>
            {(data?.orphanBytes ?? 0) > 0 && (
              <AdminButton
                variant='danger'
                size='sm'
                onClick={() => setConfirmOrphanOpen(true)}
                disabled={deletingOrphans}
                icon={<Trash2 className='size-4' />}
              >
                Xoá file mồ côi
              </AdminButton>
            )}
            <AdminButton
              variant='primary'
              size='sm'
              onClick={handleRefresh}
              disabled={refreshing || data?.isRefreshing}
              isLoading={refreshing}
              icon={<RefreshCw className='size-4' />}
            >
              Đo lại
            </AdminButton>
          </div>
        }
      />

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <AdminAnchorStrip
              items={[
                {
                  label: 'Tổng dung lượng',
                  value: formatBytes(data.totalBytes),
                  hint: measuredLabel,
                  icon: <HardDrive className='size-5' />,
                },
                {
                  label: 'Số object',
                  value: data.objectCount.toLocaleString('vi-VN'),
                  icon: <Files className='size-5' />,
                },
                {
                  label: 'File mồ côi',
                  value: formatBytes(data.orphanBytes),
                  tone: data.orphanBytes > 0 ? 'warning' : 'default',
                  icon: <AlertCircle className='size-5' />,
                },
                {
                  label: 'Chưa gán Studio',
                  value: formatBytes(data.unattributedBytes),
                  icon: <HelpCircle className='size-5' />,
                },
              ]}
            />
          )}

          {data?.lastError && (
            <div className='rounded-xl border border-red-200 bg-red-50/70 px-4 py-2.5 text-xs text-red-700'>
              Lỗi lần đo gần nhất: {data.lastError}
            </div>
          )}

          {!loading && (!data || data.workspaces.length === 0) ? (
            <EmptyState title='Chưa có dữ liệu' />
          ) : (
            <AdminCard bodyClassName='p-0'>
              <div className={adminTable.wrap}>
                <table className={adminTable.table}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>Studio</th>
                      <th className={adminTable.th}>Trên R2</th>
                      <th className={adminTable.th}>Trong hệ thống</th>
                      <th className={adminTable.th}>Chênh lệch</th>
                      <th className={adminTable.th}>File mồ côi</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {workspacePageItems.map((r) => (
                      <tr key={r.workspaceId} className={adminTable.tr}>
                        <td className={`${adminTable.td} font-medium text-admin-ink-strong`}>
                          {r.workspaceName}
                        </td>
                        <td className={`${adminTable.td} tabular-nums`}>
                          {formatBytes(r.r2Bytes)}
                        </td>
                        <td className={`${adminTable.td} tabular-nums text-admin-muted`}>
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
                  unit='Studio'
                  onPageChange={setPage}
                />
              )}
            </AdminCard>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={confirmOrphanOpen}
        variant='type-to-confirm'
        title='Xoá file mồ côi R2'
        description='Thao tác này xoá vĩnh viễn các file mồ côi cũ hơn 7 ngày trên bucket R2.'
        confirmationText='XOA'
        confirmationInputLabel='Nhập XOA để xác nhận'
        confirmLabel='Xoá vĩnh viễn'
        cancelLabel='Huỷ'
        closeLabel='Đóng'
        confirmDisabled={deletingOrphans}
        onConfirm={handleDeleteOrphans}
        onCancel={() => setConfirmOrphanOpen(false)}
      />
    </div>
  );
};
