import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { BookOpen, Coins, Download, Layers } from 'lucide-react';
import { adminService, type AdminStudioRevenueResponseDto } from '@/services/admin.service';
import { EmptyState } from '@/shared/ui';
import { DashboardErrorState, HBarList } from '@/shared/ui/dashboard';
import {
  AdminAnchorStrip,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminToast,
} from './components/AdminUi';
import { adminFieldClass, adminTable, useAdminToast } from './components/adminUiStyles';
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

  const studioBarItems = useMemo(
    () =>
      (data?.studios ?? []).slice(0, 6).map((s) => ({
        id: s.workspaceId,
        label: s.workspaceName,
        value: s.revenueVnd,
        max: maxRev,
        countText: formatVnd(s.revenueVnd),
        barClassName: 'bg-[var(--color-admin-accent,#F97316)]',
      })),
    [data, maxRev],
  );

  const languageBarItems = useMemo(() => {
    const totals = new Map<string, number>();
    for (const s of data?.studios ?? []) {
      for (const l of s.byLanguage) {
        const key = l.language.toUpperCase();
        totals.set(key, (totals.get(key) ?? 0) + l.revenueVnd);
      }
    }
    const entries = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
    const maxLang = Math.max(1, ...entries.map(([, v]) => v));
    return entries.map(([lang, rev]) => ({
      id: lang,
      label: lang,
      value: rev,
      max: maxLang,
      countText: formatVnd(rev),
      barClassName: 'bg-orange-400',
    }));
  }, [data]);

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
      <AdminPageHeader
        title='Doanh thu Studio'
        actions={
          <AdminButton
            variant='secondary'
            size='sm'
            onClick={handleExport}
            disabled={exporting || loading}
            icon={<Download className='size-4' />}
          >
            Xuất CSV
          </AdminButton>
        }
      />

      <div className='flex flex-wrap items-center gap-3'>
        <label className='flex items-center gap-2 text-xs text-admin-muted'>
          <span>Tháng</span>
          <input
            type='month'
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className={cn(adminFieldClass, 'w-auto tabular-nums')}
          />
        </label>
        <div className='w-64'>
          <select
            aria-label='Lọc chủ Studio'
            value={ownerId}
            onChange={(e) => setOwnerId(e.target.value)}
            className={adminFieldClass}
          >
            <option value=''>Tất cả chủ Studio</option>
            {owners.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <DashboardErrorState description={error} onRetry={() => load()} />
      ) : (
        <>
          {data && (
            <AdminAnchorStrip
              columns={3}
              items={[
                {
                  label: 'Tổng doanh thu chương',
                  value: formatVnd(data.totalRevenueVnd),
                  icon: <Coins className='size-5' />,
                },
                {
                  label: 'Tổng lượt mua',
                  value: data.totalUnlocks.toLocaleString('vi-VN'),
                  icon: <BookOpen className='size-5' />,
                },
                {
                  label: 'Studio có doanh thu',
                  value: data.studios.length.toLocaleString('vi-VN'),
                  icon: <Layers className='size-5' />,
                },
              ]}
            />
          )}

          {data && data.studios.length > 0 && (
            <div className='grid gap-6 grid-cols-1 lg:grid-cols-12'>
              <div className='lg:col-span-7'>
                <AdminCard title='Top Studio theo doanh thu' description='VNĐ trong tháng'>
                  <HBarList items={studioBarItems} />
                </AdminCard>
              </div>
              <div className='lg:col-span-5'>
                <AdminCard title='Doanh thu theo ngôn ngữ'>
                  {languageBarItems.length === 0 ? (
                    <div className='text-sm text-admin-muted py-2'>Chưa có dữ liệu</div>
                  ) : (
                    <HBarList items={languageBarItems} />
                  )}
                </AdminCard>
              </div>
            </div>
          )}

          {!loading && data?.studios.length === 0 ? (
            <EmptyState title='Chưa có dữ liệu' />
          ) : (
            <AdminCard bodyClassName='p-0'>
              <div className={adminTable.wrap}>
                <table className={adminTable.table}>
                  <thead className={adminTable.thead}>
                    <tr>
                      <th className={adminTable.th}>Studio</th>
                      <th className={adminTable.th}>Chủ Studio</th>
                      <th className={adminTable.th}>Lượt mua</th>
                      <th className={adminTable.th}>Theo ngôn ngữ</th>
                      <th className={adminTable.th}>Doanh thu chương</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {(data?.studios ?? []).map((r) => {
                      const pct = Math.min(100, Math.round((r.revenueVnd / maxRev) * 100));
                      return (
                        <tr key={r.workspaceId} className={adminTable.tr}>
                          <td className={`${adminTable.td} font-medium text-admin-ink-strong`}>
                            {r.workspaceName}
                          </td>
                          <td className={adminTable.td}>
                            <div className='text-xs'>
                              <div className='text-admin-ink'>{r.ownerName}</div>
                              <div className='text-admin-muted'>{r.ownerEmail}</div>
                            </div>
                          </td>
                          <td className={`${adminTable.td} tabular-nums`}>
                            {r.unlockCount.toLocaleString('vi-VN')}
                          </td>
                          <td className={adminTable.td}>
                            <div className='flex flex-wrap gap-2 text-xs tabular-nums text-admin-muted'>
                              {r.byLanguage.map((l) => (
                                <span key={l.language}>
                                  {l.language.toUpperCase()}: {formatVnd(l.revenueVnd)}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className={adminTable.td}>
                            <div className='flex items-center gap-3 min-w-[180px]'>
                              <div className='h-2 flex-1 rounded-xs bg-admin-line/60 overflow-hidden'>
                                <div
                                  className='h-full bg-[var(--color-admin-accent,#F97316)]'
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <span className='tabular-nums font-medium text-admin-ink-strong'>
                                {formatVnd(r.revenueVnd)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </AdminCard>
          )}
        </>
      )}
    </div>
  );
};
