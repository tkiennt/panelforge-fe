import { StatusText } from '@/shared/ui/dashboard/StatusText';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AlertCircle, ChevronRight, Download, RefreshCw, Search } from 'lucide-react';
import {
  adminService,
  AuditLogDto,
  AuditLogFilterParams,
  downloadBlob,
} from '@/services/admin.service';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { formatActionLabel, formatEntityLabel, getActionTone } from '@/shared/utils/auditLogUtils';
import { Button, Modal, Pagination, TableStateRow, SurfaceTone } from '@/shared/ui';
import { adminFieldClass, adminTable, useAdminToast } from './components/adminUiStyles';

const ENTITY_OPTIONS = [
  { value: '', labelKey: 'admin.auditLog.entities.all' },
  { value: 'Session', labelKey: 'admin.auditLog.entities.session' },
  { value: 'User', labelKey: 'admin.auditLog.entities.user' },
  { value: 'Series', labelKey: 'admin.auditLog.entities.series' },
  { value: 'BibleEntry', labelKey: 'admin.auditLog.entities.bibleEntry' },
  { value: 'PipelineStage', labelKey: 'admin.auditLog.entities.pipelineStage' },
  { value: 'Workspace', labelKey: 'admin.auditLog.entities.workspace' },
];

const ACTION_OPTIONS = [
  { value: '', labelKey: 'admin.auditLog.actions.all' },
  { value: 'LOGIN', labelKey: 'admin.auditLog.actions.login' },
  { value: 'LOGOUT', labelKey: 'admin.auditLog.actions.logout' },
  { value: 'SESSIONS_REVOKED', labelKey: 'admin.auditLog.actions.sessionsRevoked' },
  { value: 'REVOKE_SESSION', labelKey: 'admin.auditLog.actions.revokeSession' },
  { value: 'CREATE', labelKey: 'admin.auditLog.actions.create' },
  { value: 'UPDATE', labelKey: 'admin.auditLog.actions.update' },
  { value: 'DELETE', labelKey: 'admin.auditLog.actions.delete' },
  { value: 'ASSIGN_PRODUCER', labelKey: 'admin.auditLog.actions.assignProducer' },
];

const actionTone = (act: string): SurfaceTone => getActionTone(act);

const logTime = (i: AuditLogDto) => new Date(i.timestampUtc || i.createdAt || '');

const formatJson = (raw?: string | null) => {
  if (!raw) return '';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
};

/** initialUserEmail: mở sẵn bộ lọc theo một tài khoản (từ trang chi tiết User, OPS-30). */
export const AdminAuditLogView: React.FC<{ initialUserEmail?: string }> = ({
  initialUserEmail = '',
}) => {
  const { t, lang } = useTranslation();
  const locale = lang === 'en' ? 'en-US' : 'vi-VN';
  const [logs, setLogs] = useState<AuditLogDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [userEmail, setUserEmail] = useState(initialUserEmail);
  const [entityName, setEntityName] = useState('');
  const [entityId, setEntityId] = useState('');
  const [action, setAction] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [hideSystemLogs, setHideSystemLogs] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [inspectLog, setInspectLog] = useState<AuditLogDto | null>(null);
  const { show: showToast } = useAdminToast();

  const requestId = useRef(0);
  const buildFilterParams = useCallback((): AuditLogFilterParams | null => {
    setDateError(null);
    let fromIso: string | undefined;
    let toIso: string | undefined;

    if (fromDate) fromIso = new Date(`${fromDate}T00:00:00Z`).toISOString();
    if (toDate) toIso = new Date(`${toDate}T23:59:59Z`).toISOString();

    if (fromIso && toIso && fromIso > toIso) {
      setDateError(t('admin.auditLog.errors.dateRange'));
      return null;
    }

    const params: AuditLogFilterParams = { page, pageSize };
    if (hideSystemLogs) params.hideSystemLogs = true;
    if (userEmail.trim()) params.userEmail = userEmail.trim();
    if (entityName) params.entityName = entityName;
    if (entityId.trim()) params.entityId = entityId.trim();
    if (action) params.action = action;
    if (fromIso) params.from = fromIso;
    if (toIso) params.to = toIso;
    return params;
  }, [
    hideSystemLogs,
    page,
    pageSize,
    userEmail,
    entityName,
    entityId,
    action,
    fromDate,
    toDate,
    t,
  ]);

  const fetchLogs = useCallback(async () => {
    const current = ++requestId.current;
    const params = buildFilterParams();
    if (!params) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(false);
    try {
      const res = await adminService.getAuditLogs(params);
      if (current !== requestId.current) return;
      setLogs(res.items || []);
      setTotalCount(res.totalCount || 0);
    } catch {
      if (current !== requestId.current) return;
      setLoadError(true);
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [buildFilterParams]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleApplyFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleResetFilter = () => {
    setUserEmail('');
    setEntityName('');
    setEntityId('');
    setAction('');
    setFromDate('');
    setToDate('');
    setHideSystemLogs(false);
    setDateError(null);
    setPage(1);
  };

  const isFiltered = !!(
    userEmail.trim() ||
    entityName ||
    entityId.trim() ||
    action ||
    fromDate ||
    toDate ||
    hideSystemLogs
  );

  const displayedLogs = logs;

  const handleExportCsv = async () => {
    const params = buildFilterParams();
    if (!params || exporting) return;

    setExporting(true);
    try {
      const result = await adminService.exportAuditLogs(params);
      downloadBlob(result.blob, result.fileName);
      if (result.isTruncated) {
        showToast(
          t('admin.auditLog.toast.exportTruncated', {
            count: result.rowCount.toLocaleString(locale),
          }),
          'warning',
        );
      } else {
        showToast(
          t('admin.auditLog.toast.exportSuccess', {
            count: result.rowCount.toLocaleString(locale),
          }),
          'success',
        );
      }
    } catch (err: any) {
      showToast(err.message || t('admin.auditLog.errors.exportFailed'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const COLS = 6;

  const actor = (item: AuditLogDto) =>
    item.userEmail ||
    (item.userId ? `ID ${item.userId.substring(0, 8)}…` : t('admin.auditLog.systemActor'));

  // Rows arrive newest first; a header row opens each new day so the time column only needs hh:mm:ss.
  const dayKey = (item: AuditLogDto) => logTime(item).toLocaleDateString(locale);
  const todayKey = new Date().toLocaleDateString(locale);
  const dayLabel = (item: AuditLogDto) =>
    dayKey(item) === todayKey
      ? t('admin.auditLog.table.today')
      : logTime(item).toLocaleDateString(locale, {
          weekday: 'long',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });

  const fieldSm = cn(adminFieldClass, 'min-h-9 py-1.5 text-sm');

  return (
    <>
      <header className='flex flex-wrap items-center justify-end gap-2'>
        <h1 className='sr-only'>{t('admin.auditLog.title')}</h1>
        <>
          <Button
            onClick={fetchLogs}
            loading={loading}
            leadingIcon={<RefreshCw className='w-4 h-4' />}
          >
            {t('admin.auditLog.refresh')}
          </Button>
          <Button
            onClick={handleExportCsv}
            loading={exporting}
            disabled={loading}
            leadingIcon={<Download className='w-4 h-4' />}
            title={t('admin.auditLog.exportTitle')}
          >
            {exporting ? t('admin.auditLog.exporting') : t('admin.auditLog.exportCsv')}
          </Button>
        </>
      </header>

      <div className='border border-studio-ink bg-studio-paper-pure'>
        <form
          onSubmit={handleApplyFilter}
          className='border-b border-studio-line-soft p-4 space-y-3'
          aria-label={t('admin.auditLog.filterAriaLabel')}
        >
          <div className='flex flex-wrap items-center gap-2'>
            <div className='relative min-w-[220px] flex-[2_1_220px]'>
              <label htmlFor='audit-email' className='sr-only'>
                {t('admin.auditLog.fields.actorEmail')}
              </label>
              <Search
                className='w-4 h-4 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none'
                aria-hidden
              />
              <input
                id='audit-email'
                type='search'
                placeholder={t('admin.auditLog.fields.actorEmail')}
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                className={cn(fieldSm, 'pl-9')}
              />
            </div>
            <label htmlFor='audit-entity' className='sr-only'>
              {t('admin.auditLog.fields.entity')}
            </label>
            <select
              id='audit-entity'
              value={entityName}
              onChange={(e) => setEntityName(e.target.value)}
              className={cn(fieldSm, 'w-auto flex-[1_1_150px]')}
            >
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
            <label htmlFor='audit-action' className='sr-only'>
              {t('admin.auditLog.fields.action')}
            </label>
            <select
              id='audit-action'
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className={cn(fieldSm, 'w-auto flex-[1_1_150px]')}
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
            <div className='flex flex-[1_1_280px] items-center gap-1.5'>
              <label htmlFor='audit-from' className='sr-only'>
                {t('admin.auditLog.fields.fromDate')}
              </label>
              <input
                id='audit-from'
                type='date'
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className={cn(fieldSm, 'min-w-0')}
              />
              <span className='text-studio-ink-subtle' aria-hidden>
                →
              </span>
              <label htmlFor='audit-to' className='sr-only'>
                {t('admin.auditLog.fields.toDate')}
              </label>
              <input
                id='audit-to'
                type='date'
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-invalid={!!dateError}
                aria-describedby={dateError ? 'audit-date-error' : undefined}
                className={cn(fieldSm, 'min-w-0', dateError && 'border-studio-danger/40')}
              />
            </div>
            <label htmlFor='audit-entity-id' className='sr-only'>
              {t('admin.auditLog.fields.entityId')}
            </label>
            <input
              id='audit-entity-id'
              type='text'
              placeholder={t('admin.auditLog.fields.entityId')}
              value={entityId}
              onChange={(e) => setEntityId(e.target.value)}
              className={cn(fieldSm, 'font-mono flex-[1_1_180px] w-auto')}
            />
          </div>
          {dateError && (
            <p id='audit-date-error' role='alert' className='text-xs text-studio-danger'>
              {dateError}
            </p>
          )}
          <div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
            <label
              htmlFor='audit-hide-system'
              className='inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-studio-ink-subtle hover:text-studio-ink-muted select-none'
              title={t('admin.auditLog.fields.hideSystemTitle')}
            >
              <input
                id='audit-hide-system'
                type='checkbox'
                checked={hideSystemLogs}
                onChange={(e) => {
                  setPage(1);
                  setHideSystemLogs(e.target.checked);
                }}
                className='size-4 rounded-none border border-studio-line accent-studio-accent'
              />
              <span>{t('admin.auditLog.fields.hideSystem')}</span>
            </label>
            <span className='text-xs text-studio-ink-subtle tabular-nums' aria-live='polite'>
              {totalCount.toLocaleString(locale)} {t('admin.auditLog.table.unit')}
            </span>
            <div className='ml-auto flex items-center gap-2'>
              {isFiltered && (
                <Button size='sm' variant='secondary' onClick={handleResetFilter}>
                  {t('admin.auditLog.fields.resetFilter')}
                </Button>
              )}
              <Button size='sm' type='submit' variant={inspectLog ? 'secondary' : 'primary'}>
                {t('admin.auditLog.fields.applyFilter')}
              </Button>
            </div>
          </div>
        </form>

        <div className={adminTable.wrap}>
          <table className={`${adminTable.table} admin-rows`}>
            <thead className={adminTable.thead}>
              <tr>
                <th className={cn(adminTable.th, 'w-24')}>{t('admin.auditLog.table.colTime')}</th>
                <th className={adminTable.th}>{t('admin.auditLog.table.colActor')}</th>
                <th className={adminTable.th}>{t('admin.auditLog.table.colAction')}</th>
                <th className={adminTable.th}>{t('admin.auditLog.table.colEntity')}</th>
                <th className={adminTable.th}>{t('admin.auditLog.table.colDescription')}</th>
                <th className={`${adminTable.th} w-28 text-right`}>
                  <span className='sr-only'>{t('admin.auditLog.table.colView')}</span>
                </th>
              </tr>
            </thead>
            <tbody className={adminTable.tbody}>
              {loading ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='loading'
                  message={t('admin.auditLog.table.loading')}
                />
              ) : loadError ? (
                <TableStateRow
                  emptyTestId='admin-table-empty'
                  colSpan={COLS}
                  kind='error'
                  message={t('admin.auditLog.table.loadError')}
                  action={
                    <Button size='sm' onClick={fetchLogs}>
                      {t('admin.auditLog.table.retry')}
                    </Button>
                  }
                />
              ) : displayedLogs.length === 0 ? (
                isFiltered ? (
                  <TableStateRow
                    emptyTestId='admin-table-empty'
                    colSpan={COLS}
                    kind='no-results'
                    message={t('admin.auditLog.table.noResults')}
                    action={
                      <Button size='sm' onClick={handleResetFilter}>
                        {t('admin.auditLog.fields.resetFilter')}
                      </Button>
                    }
                  />
                ) : (
                  <TableStateRow
                    emptyTestId='admin-table-empty'
                    colSpan={COLS}
                    kind='empty'
                    message={t('admin.auditLog.table.empty')}
                  />
                )
              ) : (
                displayedLogs.map((item, index) => {
                  const newDay = index === 0 || dayKey(displayedLogs[index - 1]) !== dayKey(item);
                  return (
                    <React.Fragment key={item.id}>
                      {newDay && (
                        <tr className='bg-studio-hover'>
                          <th
                            colSpan={COLS}
                            scope='colgroup'
                            className='px-4 py-1.5 text-left text-xs font-semibold text-studio-ink-subtle first-letter:uppercase'
                          >
                            {dayLabel(item)}
                          </th>
                        </tr>
                      )}
                      <tr
                        className={cn(adminTable.tr, 'cursor-pointer')}
                        onClick={() => setInspectLog(item)}
                      >
                        <td
                          data-label={t('admin.auditLog.table.colTime')}
                          className={`${adminTable.td} whitespace-nowrap tabular-nums text-studio-ink-subtle`}
                          title={logTime(item).toLocaleString(locale)}
                        >
                          {logTime(item).toLocaleTimeString(locale)}
                        </td>
                        <td
                          data-label={t('admin.auditLog.table.colActor')}
                          className={adminTable.td}
                        >
                          <div className='font-medium text-studio-ink sm:min-w-[180px] [overflow-wrap:anywhere]'>
                            {actor(item)}
                          </div>
                          {item.workspaceName && (
                            <div className='text-xs text-studio-ink-subtle'>
                              {t('admin.auditLog.studioPrefix', { name: item.workspaceName })}
                            </div>
                          )}
                        </td>
                        <td
                          data-label={t('admin.auditLog.table.colAction')}
                          className={adminTable.td}
                        >
                          <StatusText
                            tone={
                              actionTone(item.action) === 'danger'
                                ? 'rework'
                                : actionTone(item.action) === 'warning'
                                  ? 'todo'
                                  : 'done'
                            }
                            title={item.action}
                          >
                            {formatActionLabel(item.action)}
                          </StatusText>
                        </td>
                        <td
                          data-label={t('admin.auditLog.table.colEntity')}
                          className={adminTable.td}
                        >
                          {/* Hành động đăng nhập/đăng xuất đã nói rõ đối tượng là phiên. */}
                          <div
                            className={
                              item.entityName === 'Session' && /^LOG(IN|OUT)$/i.test(item.action)
                                ? 'sr-only'
                                : 'font-medium'
                            }
                          >
                            {formatEntityLabel(item.entityName)}
                          </div>
                          <div
                            className='text-xs text-studio-ink-subtle font-mono truncate max-w-[160px]'
                            title={item.entityId}
                          >
                            {item.entityId}
                          </div>
                        </td>
                        <td
                          data-label={t('admin.auditLog.table.colDescription')}
                          className={`${adminTable.td} max-w-md text-studio-ink-subtle`}
                        >
                          <div className='[overflow-wrap:anywhere]' title={item.details || ''}>
                            {item.details || '—'}
                          </div>
                        </td>
                        <td className={`${adminTable.td} text-right`}>
                          <button
                            type='button'
                            onClick={(e) => {
                              e.stopPropagation();
                              setInspectLog(item);
                            }}
                            className='focus-ring inline-flex whitespace-nowrap items-center gap-1 border border-studio-line-control px-2 py-1.5 text-xs font-semibold hover:bg-studio-hover'
                          >
                            {t('admin.auditLog.table.colView')}
                            <ChevronRight className='w-3.5 h-3.5' aria-hidden />
                          </button>
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className='flex flex-wrap items-center justify-between gap-2 border-t border-studio-line'>
          <div className='flex items-center gap-2 px-4 py-2 text-xs text-studio-ink-subtle'>
            <label htmlFor='audit-page-size'>{t('admin.auditLog.fields.pageSize')}</label>
            <select
              id='audit-page-size'
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className={cn(fieldSm, 'w-auto')}
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div className='flex-1'>
            <Pagination
              page={page}
              totalPages={totalPages}
              shown={displayedLogs.length}
              total={totalCount}
              unit={t('admin.auditLog.table.unit')}
              disabled={loading}
              onPageChange={setPage}
            />
          </div>
        </div>
      </div>

      {inspectLog && (
        <Modal
          isOpen={true}
          className='pf-admin bg-studio-paper-pure border border-studio-ink text-studio-ink-muted'
          size='lg'
          title={t('admin.auditLog.detailModal.title')}
          onClose={() => setInspectLog(null)}
          footer={
            <Button onClick={() => setInspectLog(null)}>
              {t('admin.auditLog.detailModal.close')}
            </Button>
          }
        >
          <dl className='grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm'>
            {[
              [t('admin.auditLog.detailModal.time'), logTime(inspectLog).toLocaleString(locale)],
              [
                t('admin.auditLog.detailModal.actor'),
                inspectLog.userEmail || inspectLog.userId || t('admin.auditLog.systemActor'),
              ],
              [
                t('admin.auditLog.detailModal.action'),
                `${formatActionLabel(inspectLog.action)} (${inspectLog.action})`,
              ],
              [
                t('admin.auditLog.detailModal.entity'),
                `${formatEntityLabel(inspectLog.entityName)} (${inspectLog.entityName})`,
              ],
              [t('admin.auditLog.detailModal.entityId'), inspectLog.entityId],
              [t('admin.auditLog.detailModal.studio'), inspectLog.workspaceName || '—'],
              [t('admin.auditLog.detailModal.ipAddress'), inspectLog.ipAddress || '—'],
            ].map(([label, val]) => (
              <div key={label} className='min-w-0'>
                <dt className='text-studio-ink-subtle'>{label}</dt>
                <dd className='text-studio-ink-muted break-all tabular-nums'>{val}</dd>
              </div>
            ))}
            <div className='sm:col-span-2'>
              <dt className='text-studio-ink-subtle'>
                {t('admin.auditLog.detailModal.description')}
              </dt>
              <dd className='text-studio-ink-muted break-words whitespace-pre-wrap'>
                {inspectLog.details || '—'}
              </dd>
            </div>
          </dl>
          <div className='mt-4'>
            <div className='text-sm font-semibold text-studio-ink-muted mb-1.5'>
              {t('admin.auditLog.detailModal.changesData')}
            </div>
            {inspectLog.changesJson ? (
              <pre className='p-4 bg-studio-hover border border-studio-line text-studio-ink-muted font-mono text-xs rounded-none overflow-auto max-h-[50vh] leading-relaxed'>
                {formatJson(inspectLog.changesJson)}
              </pre>
            ) : (
              <p className='flex items-center gap-2 text-sm text-studio-ink-subtle'>
                <AlertCircle className='w-4 h-4' aria-hidden />
                {t('admin.auditLog.detailModal.noChanges')}
              </p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
};
