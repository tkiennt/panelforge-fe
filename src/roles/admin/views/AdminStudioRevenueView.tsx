import React, { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  adminService,
  type AdminStudioRevenueResponseDto,
} from '@/services/admin.service';
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
} from '@/shared/ui';
import { DashboardErrorState, KpiCard, KpiRow } from '@/shared/ui/dashboard';
import { AdminToast } from './components/AdminUi';
import { useAdminToast } from './components/adminUiStyles';
import { useTranslation } from '@/lib/i18n';

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')} ₫`;
}

function defaultMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const AdminStudioRevenueView: React.FC = () => {
  const { t } = useTranslation('admin');
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  const [month, setMonth] = useState(defaultMonth);
  const [ownerId, setOwnerId] = useState('');
  const [data, setData] = useState<AdminStudioRevenueResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = async (m = month, o = ownerId) => {
    setLoading(true);
    setError(null);
    try {
      setData(await adminService.getAdminStudioRevenue(m, o));
    } catch (e: any) {
      setError(e?.message ?? t('overview.errorLoading'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [month, ownerId]);

  const owners = useMemo(() => {
    if (!data) return [];
    const seen = new Map<string, string>();
    for (const r of data.studios) {
      if (!seen.has(r.ownerId)) seen.set(r.ownerId, `${r.ownerName} (${r.ownerEmail})`);
    }
    return Array.from(seen.entries());
  }, [data]);

  const maxRev = useMemo(
    () => Math.max(...(data?.studios.map((s) => s.revenueVnd) ?? [0]), 1),
    [data],
  );

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await adminService.exportAdminStudioRevenueCsv(month, ownerId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `studio-revenue-${month}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Đã xuất CSV doanh thu Studio.');
    } catch (e: any) {
      showToast(e?.message ?? 'Không xuất được CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className='space-y-6'>
      <AdminToast toast={toast} onClose={clearToast} />
      <PageHeader
        title='Doanh thu Studio'
        actions={
          <Button
            variant='secondary'
            size='sm'
            onClick={handleExport}
            disabled={exporting || loading}
          >
            <Download className='size-4' aria-hidden='true' />
            <span>Xuất CSV</span>
          </Button>
        }
      />

      <div className='flex flex-wrap items-center gap-3'>
        <label className='flex items-center gap-2 text-xs text-admin-muted'>
          <span>Tháng</span>
          <input
            type='month'
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className='h-9 rounded-md border border-admin-line bg-admin-surface px-2.5 text-sm text-admin-ink tabular-nums'
          />
        </label>
        <div className='w-64'>
          <Select
            aria-label='Lọc chủ Studio'
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
          >
            <option value=''>Tất cả chủ Studio</option>
            {owners.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <KpiRow>
              <KpiCard label='Tổng lượt mua' value={data.totalUnlocks.toLocaleString('vi-VN')} />
              <KpiCard label='Tổng doanh thu chương' value={formatVnd(data.totalRevenueVnd)} />
              <KpiCard label='Studio có doanh thu' value={data.studios.length} />
            </KpiRow>
          )}

          {!loading && data?.studios.length === 0 ? (
            <EmptyState title='Chưa có dữ liệu' />
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <th>Studio</th>
                  <th>Chủ Studio</th>
                  <th>Lượt mua</th>
                  <th>Theo ngôn ngữ</th>
                  <th>Doanh thu chương</th>
                </tr>
              </thead>
              <tbody>
                {(data?.studios ?? []).map((r) => {
                  const pct = Math.min(100, Math.round((r.revenueVnd / maxRev) * 100));
                  return (
                    <tr key={r.workspaceId}>
                      <td className='font-medium text-admin-ink'>{r.workspaceName}</td>
                      <td>
                        <div className='text-xs'>
                          <div className='text-admin-ink'>{r.ownerName}</div>
                          <div className='text-admin-muted'>{r.ownerEmail}</div>
                        </div>
                      </td>
                      <td className='tabular-nums'>{r.unlockCount.toLocaleString('vi-VN')}</td>
                      <td>
                        <div className='flex flex-wrap gap-2 text-xs tabular-nums text-admin-muted'>
                          {r.byLanguage.map((l) => (
                            <span key={l.language}>
                              {l.language.toUpperCase()}: {formatVnd(l.revenueVnd)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div className='flex items-center gap-3 min-w-[180px]'>
                          <div className='h-2 flex-1 rounded-xs bg-admin-line/60 overflow-hidden'>
                            <div
                              className='h-full bg-[var(--color-admin-accent,#F97316)]'
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className='tabular-nums font-medium text-admin-ink'>
                            {formatVnd(r.revenueVnd)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          )}
        </>
      )}
    </div>
  );
};
