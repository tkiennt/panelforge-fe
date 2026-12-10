import React, { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { BookOpen, Coins, Download, Layers, X } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  adminService,
  type AdminStudioRevenueResponseDto,
  type AdminStudioRevenueRowDto,
} from '@/services/admin.service';
import { EmptyState, Pagination, useClientPagination } from '@/shared/ui';
import { StatBarChart } from '@/shared/ui/charts/StatBarChart';
import { DashboardErrorState } from '@/shared/ui/dashboard';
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

const TOP_STUDIOS = 10;

const compactVnd = (n: number) =>
  new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

function defaultMonth(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const LANG_LABEL: Record<string, string> = { vi: 'Tiếng Việt', en: 'Tiếng Anh', ja: 'Tiếng Nhật' };
const LANG_COLOR = ['#F97316', '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B'];

const StudioLanguageCard: React.FC<{ studio: AdminStudioRevenueRowDto; onClose: () => void }> = ({
  studio,
  onClose,
}) => {
  const rows = [...studio.byLanguage].sort((a, b) => b.revenueVnd - a.revenueVnd);
  const total = rows.reduce((n, l) => n + l.revenueVnd, 0);
  const label = (code: string) => LANG_LABEL[code.toLowerCase()] ?? code.toUpperCase();
  return (
    <AdminCard
      title={`Ngôn ngữ · ${studio.workspaceName}`}
      className='h-full'
      actions={
        <AdminButton
          variant='ghost'
          size='sm'
          onClick={onClose}
          aria-label='Đóng'
          icon={<X className='size-4' />}
        />
      }
    >
      {total === 0 ? (
        <p className='text-sm text-admin-muted'>Chưa có doanh thu trong tháng.</p>
      ) : (
        <div className='grid items-center gap-4 sm:grid-cols-[10rem_minmax(0,1fr)]'>
          <div role='img' aria-label='Tỉ lệ doanh thu theo ngôn ngữ' className='h-40'>
            <ResponsiveContainer width='100%' height='100%'>
              <PieChart>
                <Pie
                  data={rows}
                  dataKey='revenueVnd'
                  nameKey='language'
                  innerRadius='55%'
                  outerRadius='95%'
                  paddingAngle={2}
                  stroke='none'
                  isAnimationActive={false}
                >
                  {rows.map((l, i) => (
                    <Cell key={l.language} fill={LANG_COLOR[i % LANG_COLOR.length]} />
                  ))}
                </Pie>
                <Tooltip
                  isAnimationActive={false}
                  formatter={(v, name) => [formatVnd(Number(v)), label(String(name))]}
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className='divide-y divide-admin-line text-sm'>
            {rows.map((l, i) => (
              <li key={l.language} className='flex items-center gap-3 py-2'>
                <span
                  aria-hidden
                  className='size-2.5 shrink-0 rounded-full'
                  style={{ background: LANG_COLOR[i % LANG_COLOR.length] }}
                />
                <span className='min-w-0 flex-1 truncate font-medium text-admin-ink-strong'>
                  {label(l.language)}
                </span>
                <span className='tabular-nums text-admin-muted'>{l.unlockCount} lượt</span>
                <span className='w-11 text-right font-semibold tabular-nums text-admin-ink-strong'>
                  {Math.round((l.revenueVnd / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </AdminCard>
  );
};

export const AdminStudioRevenueView: React.FC = () => {
  const { t } = useTranslation('admin');
  const { toast, show: showToast, clear: clearToast } = useAdminToast();
  const [month, setMonth] = useState(defaultMonth);
  const [ownerId, setOwnerId] = useState('');
  const [data, setData] = useState<AdminStudioRevenueResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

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

  // Nhiều Studio: giữ 10 Studio cao nhất, gộp phần còn lại thành một thanh; danh sách đầy đủ ở bảng dưới.
  const studioBars = useMemo(() => {
    const sorted = [...(data?.studios ?? [])].sort((a, b) => b.revenueVnd - a.revenueVnd);
    const top = sorted
      .slice(0, TOP_STUDIOS)
      .map((s) => ({ key: s.workspaceId, label: s.workspaceName, value: s.revenueVnd }));
    const rest = sorted.slice(TOP_STUDIOS);
    if (rest.length > 0)
      top.push({
        key: 'others',
        label: `${rest.length} Studio khác`,
        value: rest.reduce((n, s) => n + s.revenueVnd, 0),
      });
    return top;
  }, [data]);

  const selected = data?.studios.find((s) => s.workspaceId === selectedId) ?? null;
  const {
    page,
    totalPages,
    pageItems: studioPageItems,
    total,
    setPage,
  } = useClientPagination(data?.studios ?? [], 20);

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
              <div className={selected ? 'lg:col-span-7' : 'lg:col-span-12'}>
                <AdminCard title='Top Studio theo doanh thu'>
                  <StatBarChart
                    data={studioBars}
                    variant='ranked'
                    valueLabel='Doanh thu'
                    formatValue={compactVnd}
                    ariaLabel='Doanh thu chương theo Studio'
                  />
                </AdminCard>
              </div>
              {selected && (
                <div className='lg:col-span-5'>
                  <StudioLanguageCard studio={selected} onClose={() => setSelectedId(null)} />
                </div>
              )}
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
                      <th className={adminTable.th}>Doanh thu chương</th>
                    </tr>
                  </thead>
                  <tbody className={adminTable.tbody}>
                    {studioPageItems.map((r) => {
                      const pct = Math.min(100, Math.round((r.revenueVnd / maxRev) * 100));
                      return (
                        <tr
                          key={r.workspaceId}
                          className={cn(
                            adminTable.tr,
                            'cursor-pointer',
                            r.workspaceId === selectedId && 'bg-orange-50',
                          )}
                          onClick={() =>
                            setSelectedId(r.workspaceId === selectedId ? null : r.workspaceId)
                          }
                          aria-selected={r.workspaceId === selectedId}
                        >
                          <td className={`${adminTable.td} font-medium text-admin-ink-strong`}>
                            <button
                              type='button'
                              className='text-left hover:underline'
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedId(r.workspaceId === selectedId ? null : r.workspaceId);
                              }}
                            >
                              {r.workspaceName}
                            </button>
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
              {totalPages > 1 && (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  shown={studioPageItems.length}
                  total={total}
                  unit='Studio'
                  onPageChange={setPage}
                />
              )}
            </AdminCard>
          )}
        </>
      )}
    </div>
  );
};
