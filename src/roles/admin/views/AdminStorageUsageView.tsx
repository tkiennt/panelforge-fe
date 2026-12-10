import React, { useEffect, useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { adminService, type StorageUsageDto } from '@/services/admin.service';
import { quotaService } from '@/services/quota.service';
import { Button, ConfirmDialog, DataTable, EmptyState, PageHeader } from '@/shared/ui';
import { DashboardErrorState, KpiCard, KpiRow } from '@/shared/ui/dashboard';
import { AdminToast } from './components/AdminUi';
import { useAdminToast } from './components/adminUiStyles';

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

  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clearToast} />
      <PageHeader
        title='Lưu trữ R2'
        actions={
          <div className='flex items-center gap-2'>
            {(data?.orphanBytes ?? 0) > 0 && (
              <Button
                variant='danger'
                size='sm'
                onClick={() => setConfirmOrphanOpen(true)}
                disabled={deletingOrphans}
              >
                <Trash2 className='size-4' aria-hidden='true' />
                <span>Xoá file mồ côi</span>
              </Button>
            )}
            <Button
              variant='primary'
              size='sm'
              onClick={handleRefresh}
              disabled={refreshing || data?.isRefreshing}
            >
              <RefreshCw
                className={`size-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden='true'
              />
              <span>Đo lại</span>
            </Button>
          </div>
        }
      />

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <KpiRow>
              <KpiCard
                label='Tổng dung lượng'
                value={formatBytes(data.totalBytes)}
                subLine={measuredLabel}
              />
              <KpiCard label='Số object' value={data.objectCount.toLocaleString('vi-VN')} />
              <KpiCard label='File mồ côi' value={formatBytes(data.orphanBytes)} />
              <KpiCard label='Chưa gán Studio' value={formatBytes(data.unattributedBytes)} />
            </KpiRow>
          )}

          {data?.lastError && (
            <div className='rounded-md border border-admin-line bg-admin-surface px-4 py-2 text-xs text-admin-ink'>
              Lỗi lần đo gần nhất: {data.lastError}
            </div>
          )}

          {!loading && (!data || data.workspaces.length === 0) ? (
            <EmptyState title='Chưa có dữ liệu' />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Studio</th>
                  <th>Trên R2</th>
                  <th>Trong hệ thống</th>
                  <th>Chênh lệch</th>
                  <th>File mồ côi</th>
                </tr>
              </thead>
              <tbody>
                {(data?.workspaces ?? []).map((r) => (
                  <tr key={r.workspaceId}>
                    <td className='font-medium text-admin-ink'>{r.workspaceName}</td>
                    <td className='tabular-nums'>{formatBytes(r.r2Bytes)}</td>
                    <td className='tabular-nums text-admin-muted'>{formatBytes(r.dbBytes)}</td>
                    <td className='tabular-nums'>
                      {r.diffBytes === 0 ? '0 B' : formatBytes(r.diffBytes)}
                    </td>
                    <td className='tabular-nums'>{formatBytes(r.orphanBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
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
