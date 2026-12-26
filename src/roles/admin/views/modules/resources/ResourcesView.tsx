import { StatusText } from '@/shared/ui/dashboard/StatusText';
import { Tabs } from '@/shared/ui';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { AdminResourceOverviewDto, formatBytes, quotaService } from '@/services/quota.service';
import { StorageReconcileCard } from '../StorageReconcileCard';
import { HBarList, Panel } from '@/shared/ui/dashboard';
import { Pagination, useClientPagination } from '@/shared/ui';
import { SummaryBand, Button, TableStateRow } from '@/shared/ui';
import {
  adminFieldClass,
  adminFocusRing,
  adminTable,
  useAdminToast,
} from '../../components/adminUiStyles';
import { HealthBadge, UsageBar } from './ResourceMeters';
import { useLocale } from './resourceFormat';
import { ResourcePolicyPanel } from './ResourcePolicyPanel';
import { UploadLimitsPanel } from './UploadLimitsPanel';
import { AI_IMAGE_STUDIO_QUOTA_UI_ENABLED } from '@/shared/features/ai-agents/aiImageFeature';

type View = 'allocation' | 'policy' | 'reconcile';
const VIEWS: View[] = ['allocation', 'policy', 'reconcile'];
type HealthFilter = 'all' | 'attention';
const COLS = 7;

export const ResourcesView: React.FC<{ onOpenStudio?: (id: string) => void }> = ({
  onOpenStudio,
}) => {
  const { t } = useTranslation();
  const locale = useLocale();
  const [params, setParams] = useSearchParams();
  const viewParam = params.get('view') as View | null;
  const view: View = viewParam && VIEWS.includes(viewParam) ? viewParam : 'allocation';
  const healthFilter: HealthFilter = params.get('filter') === 'attention' ? 'attention' : 'all';

  const [overview, setOverview] = useState<AdminResourceOverviewDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const { show: showToast } = useAdminToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await quotaService.getResources());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    });

  const studios = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (overview?.studios ?? []).filter(
      (s) =>
        (healthFilter === 'all' || s.health !== 'Ok' || s.pendingRequestCount > 0) &&
        (!q ||
          s.name.toLowerCase().includes(q) ||
          s.ownerName.toLowerCase().includes(q) ||
          s.ownerEmail.toLowerCase().includes(q)),
    );
  }, [overview, search, healthFilter]);
  const {
    page,
    totalPages,
    pageItems: studioPageItems,
    total,
    setPage,
  } = useClientPagination(studios, 20, `${search}\u0000${healthFilter}`);

  const meters = (
    [
      ['storage', 'colStorage'],
      ['aiTokens', 'colTokens'],
      ['aiImages', 'colImages'],
      ['aiRequests', 'colRequests'],
    ] as const
  ).filter(([key]) => AI_IMAGE_STUDIO_QUOTA_UI_ENABLED || key !== 'aiImages');
  const warn = overview?.warningThresholdPercent ?? 80;
  const statValue = (v: string | number | undefined) => (overview ? v : loading ? '…' : '—');

  return (
    <>
      <header className='flex flex-wrap items-center justify-end gap-2'>
        <h1 className='sr-only'>{t('admin.resources.title')}</h1>
        <Button onClick={load} loading={loading} leadingIcon={<RefreshCw className='w-4 h-4' />}>
          {t('admin.resources.refresh')}
        </Button>
      </header>

      <SummaryBand
        className='admin-metrics'
        items={[
          {
            visible: Boolean(overview?.totalStorageUsedBytes),
            label: t('admin.resources.stats.storageUsed'),
            value: statValue(overview && formatBytes(overview.totalStorageUsedBytes, locale)),
          },
          {
            visible: Boolean(overview?.totalTokensUsedThisMonth),
            label: t('admin.resources.stats.tokensMonth'),
            value: statValue(overview?.totalTokensUsedThisMonth.toLocaleString(locale)),
            hint: overview ? t('admin.resources.stats.tokensMonthHint') : undefined,
          },
          {
            visible: Boolean(overview && (overview.nearLimitStudios || overview.exhaustedStudios)),
            label: t('admin.resources.stats.attention'),
            tone: 'warning' as const,
            value: statValue(
              overview &&
                (overview.nearLimitStudios + overview.exhaustedStudios).toLocaleString(locale),
            ),
            hint: (
              <StatusText tone={overview?.exhaustedStudios ? 'rework' : 'todo'}>
                {overview && overview.nearLimitStudios && overview.exhaustedStudios
                  ? t('admin.resources.stats.attentionHint', {
                      near: overview.nearLimitStudios,
                      exhausted: overview.exhaustedStudios,
                    })
                  : overview?.exhaustedStudios
                    ? t('admin.resources.health.Exhausted')
                    : t('admin.resources.health.NearLimit')}
              </StatusText>
            ),
          },
        ].filter((item) => item.visible)}
      />

      <Tabs
        idPrefix='resources'
        aria-label={t('admin.resources.tabsAria')}
        value={view}
        onChange={(next) => setParam('view', next === 'allocation' ? null : next)}
        items={VIEWS.map((v) => ({
          id: v,
          label: t(`admin.resources.tabs.${v}`),
        }))}
      />
      <div role='tabpanel' id={`resources-panel-${view}`} aria-labelledby={`resources-tab-${view}`}>
        {view === 'policy' && (
          <div className='space-y-4'>
            <ResourcePolicyPanel onSaved={(m) => showToast(m)} />
            <UploadLimitsPanel onSaved={(m) => showToast(m)} />
          </div>
        )}

        {view === 'reconcile' && <StorageReconcileCard onApplied={load} />}

        {view === 'allocation' && (
          <div className='border border-studio-ink bg-studio-paper-pure'>
            <div className='flex flex-wrap items-center gap-3 px-5 py-3 border-b border-studio-line'>
              <div className='relative w-full sm:max-w-xs'>
                <Search
                  className='w-4 h-4 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
                  aria-hidden
                />
                <input
                  type='search'
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('admin.resources.allocation.searchPlaceholder')}
                  aria-label={t('admin.resources.allocation.searchPlaceholder')}
                  className={cn(adminFieldClass, 'pl-9')}
                />
              </div>
              <select
                value={healthFilter}
                onChange={(e) =>
                  setParam('filter', e.target.value === 'all' ? null : e.target.value)
                }
                aria-label={t('admin.resources.allocation.filterAria')}
                className={cn(adminFieldClass, 'w-auto')}
              >
                <option value='all'>{t('admin.resources.allocation.filterAll')}</option>
                <option value='attention'>{t('admin.resources.allocation.filterAttention')}</option>
              </select>
              {Boolean(overview?.studios.length) && (
                <span className='text-sm text-studio-ink-subtle sm:ml-auto tabular-nums'>
                  {t('admin.resources.allocation.count', {
                    filtered: studios.length,
                    total: overview?.studios.length ?? 0,
                  })}
                </span>
              )}
            </div>
            <div className='grid gap-4 p-4 empty:hidden xl:grid-cols-2 xl:[&>*:only-child]:col-span-2'>
              {studios.length > 5 &&
                meters.map(([key, label]) => {
                  const items = studios
                    .flatMap((studio) => {
                      const meter = studio[key];
                      if (
                        !meter ||
                        meter.isUnlimited ||
                        meter.percentUsed == null ||
                        meter.percentUsed < warn
                      )
                        return [];
                      const value = meter.percentUsed;
                      return [
                        {
                          label: studio.name,
                          onClick: () =>
                            onOpenStudio
                              ? onOpenStudio(studio.workspaceId)
                              : setParam('studio', studio.workspaceId),
                          value,
                          max: Math.max(100, value),
                          countText: value.toFixed(1) + '%',
                        },
                      ];
                    })
                    .sort((a, b) => b.value - a.value)
                    .slice(0, 5);
                  return items.length ? (
                    <Panel
                      key={key}
                      title={t('admin.resources.allocation.' + label)}
                      note={'≥ ' + warn + '% · Top 5'}
                    >
                      <HBarList items={items} />
                    </Panel>
                  ) : null;
                })}
            </div>
            <div className={adminTable.wrap}>
              <table className={`${adminTable.table} admin-rows`}>
                <thead className={adminTable.thead}>
                  <tr>
                    <th className={adminTable.th}>{t('admin.resources.allocation.colStudio')}</th>
                    <th className={adminTable.th}>{t('admin.resources.allocation.colStorage')}</th>
                    <th className={adminTable.th}>{t('admin.resources.allocation.colTokens')}</th>
                    {AI_IMAGE_STUDIO_QUOTA_UI_ENABLED && (
                      <th className={adminTable.th}>{t('admin.resources.allocation.colImages')}</th>
                    )}
                    <th className={adminTable.th}>{t('admin.resources.allocation.colRequests')}</th>
                    <th className={adminTable.th}>{t('admin.resources.allocation.colReset')}</th>
                    <th className={adminTable.th}>{t('admin.resources.allocation.colStatus')}</th>
                    <th className={`${adminTable.th} text-right`}>
                      {t('admin.resources.allocation.colActions')}
                    </th>
                  </tr>
                </thead>
                <tbody className={adminTable.tbody}>
                  {loading && !overview ? (
                    <TableStateRow
                      emptyTestId='admin-table-empty'
                      colSpan={COLS}
                      kind='loading'
                      message={t('admin.resources.loading')}
                    />
                  ) : error ? (
                    <TableStateRow
                      emptyTestId='admin-table-empty'
                      colSpan={COLS}
                      kind='error'
                      message={error}
                      action={
                        <Button size='sm' onClick={load}>
                          {t('admin.resources.retry')}
                        </Button>
                      }
                    />
                  ) : !overview?.studios.length ? (
                    <TableStateRow
                      emptyTestId='admin-table-empty'
                      colSpan={COLS}
                      kind='empty'
                      message={t('admin.resources.allocation.empty')}
                    />
                  ) : studios.length === 0 ? (
                    <TableStateRow
                      emptyTestId='admin-table-empty'
                      colSpan={COLS}
                      kind='no-results'
                      message={t('admin.resources.allocation.noResults')}
                      action={
                        <Button
                          size='sm'
                          onClick={() => {
                            setSearch('');
                            setParam('filter', null);
                          }}
                        >
                          {t('admin.resources.allocation.clearFilters')}
                        </Button>
                      }
                    />
                  ) : (
                    studioPageItems.map((s) => (
                      <tr key={s.workspaceId} className={adminTable.tr}>
                        <td className={cn(adminTable.td, 'max-w-[260px]')}>
                          <button
                            type='button'
                            onClick={() => setParam('studio', s.workspaceId)}
                            className={cn(
                              'block max-w-full font-semibold text-studio-ink truncate text-left hover:text-studio-accent-text hover:underline rounded-none',
                              adminFocusRing,
                            )}
                            title={t('admin.resources.allocation.openDetail', { name: s.name })}
                          >
                            {s.name}
                          </button>
                          <div
                            className='text-xs text-studio-ink-subtle truncate'
                            title={s.ownerEmail}
                          >
                            {s.ownerName || s.ownerEmail}
                          </div>
                          <div className='text-xs text-studio-ink-subtle tabular-nums'>
                            {t('admin.resources.allocation.membersSeries', {
                              members: s.memberCount,
                              series: s.seriesCount,
                            })}
                          </div>
                        </td>
                        <td
                          data-label={t('admin.resources.allocation.colStorage')}
                          className={adminTable.td}
                        >
                          <UsageBar
                            meter={s.storage}
                            type='Storage'
                            warningPercent={warn}
                            label={t('admin.resources.allocation.storageAria', { name: s.name })}
                          />
                        </td>
                        <td
                          data-label={t('admin.resources.allocation.colTokens')}
                          className={adminTable.td}
                        >
                          {s.aiTokens ? (
                            <>
                              <UsageBar
                                meter={s.aiTokens}
                                type='AiTokens'
                                warningPercent={warn}
                                label={t('admin.resources.allocation.tokensAria', { name: s.name })}
                              />
                              {s.sharedTokenPool && (
                                <div className='mt-1 text-xs text-studio-ink-subtle'>
                                  {t('admin.resources.allocation.sharedTokenPool')}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className='text-studio-ink-subtle text-sm'>—</span>
                          )}
                        </td>
                        {AI_IMAGE_STUDIO_QUOTA_UI_ENABLED && (
                          <td
                            data-label={t('admin.resources.allocation.colImages')}
                            className={adminTable.td}
                          >
                            {s.aiImages ? (
                              <UsageBar
                                meter={s.aiImages}
                                type='AiImages'
                                warningPercent={warn}
                                label={t('admin.resources.allocation.imagesAria', { name: s.name })}
                              />
                            ) : (
                              <span className='text-studio-ink-subtle text-sm'>—</span>
                            )}
                          </td>
                        )}
                        <td
                          data-label={t('admin.resources.allocation.colRequests')}
                          className={adminTable.td}
                        >
                          {s.aiRequests ? (
                            <>
                              <UsageBar
                                meter={s.aiRequests}
                                type='AiTokens'
                                warningPercent={warn}
                                label={t('admin.resources.allocation.requestsAria', {
                                  name: s.name,
                                })}
                              />
                              {!!s.requestsPerMinuteLimit && (
                                <div className='mt-1 text-xs text-studio-ink-subtle tabular-nums'>
                                  {t('admin.resources.allocation.perMinute', {
                                    count: s.requestsPerMinuteLimit,
                                  })}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className='text-studio-ink-subtle text-sm'>—</span>
                          )}
                        </td>
                        <td
                          data-label={t('admin.resources.allocation.colReset')}
                          className={`${adminTable.td} text-sm tabular-nums whitespace-nowrap`}
                        >
                          {new Date(s.aiNextResetAt).toLocaleDateString(locale)}
                        </td>
                        <td
                          data-label={t('admin.resources.allocation.colStatus')}
                          className={adminTable.td}
                        >
                          <HealthBadge health={s.health} />
                        </td>
                        <td className={`${adminTable.td} text-right`}>
                          <Button
                            size='sm'
                            onClick={() =>
                              onOpenStudio
                                ? onOpenStudio(s.workspaceId)
                                : setParam('studio', s.workspaceId)
                            }
                          >
                            {t('admin.resources.detail')}
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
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
          </div>
        )}
      </div>
    </>
  );
};
