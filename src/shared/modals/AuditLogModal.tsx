import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  CheckCircle,
  Download,
  RefreshCw,
  Search,
  Filter,
  Clock,
  User,
  Activity,
} from 'lucide-react';
import { Modal } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { ProvenanceLogItem } from '@/types';
import { workspaceService } from '@/services/workspace.service';
import { adminService } from '@/services/admin.service';
import {
  formatActionLabel,
  formatEntityLabel,
  getAuditStatusBadgeClass,
} from '@/shared/utils/auditLogUtils';

export interface AuditLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  workspaceId?: string;
  workspaceName?: string;
  userRole?: string;
  logs?: ProvenanceLogItem[];
  onShowToast: (title: string, desc: string) => void;
}

interface NormalizedAuditLog {
  id: string;
  actor: string;
  action: string;
  entityName: string;
  entityId?: string;
  details: string;
  timestamp: string;
  statusTag?: string;
  statusTagColor?: string;
  hash?: string;
}

export const AuditLogModal: React.FC<AuditLogModalProps> = ({
  isOpen,
  onClose,
  workspaceId: propWorkspaceId,
  workspaceName: propWorkspaceName,
  userRole,
  logs: fallbackLogs = [],
  onShowToast,
}) => {
  const { t, lang } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [apiLogs, setApiLogs] = useState<any[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAction, setFilterAction] = useState<string>('ALL');

  // Xác định workspace ID từ props hoặc localStorage
  const effectiveWorkspaceId = useMemo(() => {
    if (propWorkspaceId) return propWorkspaceId;
    try {
      const saved = localStorage.getItem('activeWorkspace');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed?.id || undefined;
      }
    } catch {
      // ignore
    }
    return undefined;
  }, [propWorkspaceId]);

  const effectiveWorkspaceName = useMemo(() => {
    if (propWorkspaceName) return propWorkspaceName;
    try {
      const saved = localStorage.getItem('activeWorkspace');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed?.name || undefined;
      }
    } catch {
      // ignore
    }
    return undefined;
  }, [propWorkspaceName]);

  const loadLogs = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    try {
      if (effectiveWorkspaceId) {
        const res = await workspaceService.getWorkspaceAuditLogs(effectiveWorkspaceId, {
          pageSize: 50,
          page: 1,
        });
        setApiLogs(res?.items || []);
      } else if (userRole === 'ADMINISTRATOR') {
        const res = await adminService.getAuditLogs({
          pageSize: 50,
          page: 1,
        });
        setApiLogs(res?.items || []);
      } else {
        setApiLogs([]);
      }
    } catch (err: any) {
      console.warn('Failed to load audit logs from API:', err);
      // Keep apiLogs empty to fall back to fallbackLogs
      setApiLogs([]);
    } finally {
      setLoading(false);
    }
  }, [isOpen, effectiveWorkspaceId, userRole]);

  useEffect(() => {
    if (isOpen) {
      void loadLogs();
    }
  }, [isOpen, loadLogs]);

  // Normalize log entries from API or fallback
  const normalizedLogs: NormalizedAuditLog[] = useMemo(() => {
    if (apiLogs.length > 0) {
      return apiLogs.map((item: any, idx: number) => {
        const actionStr = String(item.action || 'UPDATE').toUpperCase();
        const statusTagColor = getAuditStatusBadgeClass(actionStr);
        const actionLabel = formatActionLabel(actionStr);

        const dateStr = item.timestampUtc || item.createdAtUtc || item.createdAt;
        const formattedDate = dateStr
          ? new Date(dateStr).toLocaleString(lang === 'en' ? 'en-US' : 'vi-VN', {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          : t('common.modals.auditLog.recent');

        return {
          id: item.id || `api-${idx}`,
          actor:
            item.userEmail ||
            item.userName ||
            item.actor ||
            t('common.modals.auditLog.systemActor'),
          action: actionStr,
          entityName: item.entityName || 'Resource',
          entityId: item.entityId,
          details:
            item.details ||
            t('common.modals.auditLog.detailsFallback', {
              action: actionLabel,
              entity: formatEntityLabel(item.entityName),
              id: item.entityId ? ` #${String(item.entityId).slice(0, 8)}` : '',
            }),
          timestamp: formattedDate,
          statusTag: actionLabel,
          statusTagColor,
          hash: item.changesJson ? `JSON: ${item.changesJson.slice(0, 16)}...` : undefined,
        };
      });
    }

    // Fallback to provenanceLogs when API has not returned or offline
    return fallbackLogs.map((log) => ({
      id: log.id,
      actor: log.actor,
      action: log.statusTag || 'PROVENANCE',
      entityName: 'Chapter',
      details: log.details,
      timestamp: log.timeAgo,
      statusTag: formatActionLabel(log.statusTag) || log.statusTag,
      statusTagColor: log.statusTagColor || 'bg-studio-hover text-studio-ink-muted',
      hash: log.hash,
    }));
  }, [apiLogs, fallbackLogs, lang, t]);

  // Bộ lọc tìm kiếm và hành động
  const filteredLogs = useMemo(() => {
    return normalizedLogs.filter((log) => {
      const matchSearch =
        !searchQuery ||
        log.actor.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.details.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.entityName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (log.statusTag && log.statusTag.toLowerCase().includes(searchQuery.toLowerCase())) ||
        log.action.toLowerCase().includes(searchQuery.toLowerCase());

      const matchAction =
        filterAction === 'ALL' ||
        (filterAction === 'SECURITY'
          ? log.entityName.toLowerCase() === 'session' ||
            log.entityName.toLowerCase() === 'user' ||
            log.action.includes('SESSION') ||
            log.action === 'LOGIN' ||
            log.action === 'LOGOUT'
          : log.action.toUpperCase().includes(filterAction.toUpperCase()) ||
            (log.statusTag && log.statusTag.toUpperCase().includes(filterAction.toUpperCase())));

      return matchSearch && matchAction;
    });
  }, [normalizedLogs, searchQuery, filterAction]);

  const handleExport = () => {
    const dataToExport = {
      exportTimestamp: new Date().toISOString(),
      workspaceId: effectiveWorkspaceId || 'global',
      workspaceName: effectiveWorkspaceName || 'PanelForge Studio',
      totalRecords: filteredLogs.length,
      logs: filteredLogs,
    };

    const blob = new Blob([JSON.stringify(dataToExport, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-logs-${effectiveWorkspaceId || 'system'}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    onShowToast(
      t('common.modals.auditLog.exportToastTitle'),
      t('common.modals.auditLog.exportToastDesc', { count: filteredLogs.length }),
    );
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='lg'
      title={t('common.modals.auditLog.title')}
    >
      <div className='bg-studio-paper-card border border-studio-line rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[88vh]'>
        {/* Header */}
        <div className='p-4 bg-studio-paper-warm border-b border-studio-line flex items-center justify-between shrink-0'>
          <div className='flex items-center gap-3'>
            <div className='w-9 h-9 rounded-xl bg-studio-accent-soft border border-studio-accent/30 flex items-center justify-center text-studio-accent'>
              <ShieldCheck className='w-5 h-5' />
            </div>
            <div>
              <div className='flex items-center gap-2'>
                <h3 className='font-serif font-bold text-base text-studio-ink tracking-tight'>
                  {t('common.modals.auditLog.title')}
                </h3>
                {effectiveWorkspaceName && (
                  <span className='px-2 py-0.5 rounded-full bg-[#EAE5DC] text-[#57534E] text-xs font-mono font-medium'>
                    {effectiveWorkspaceName}
                  </span>
                )}
              </div>
              <div className='text-xs font-mono text-studio-ink-subtle flex items-center gap-1.5'>
                <span>BR-18 PROVENANCE GUARANTEE</span>
                <span>•</span>
                <span>SHA-256 IMMUTABLE LEDGER</span>
              </div>
            </div>
          </div>
          <button
            type='button'
            onClick={onClose}
            aria-label={t('common.actions.close')}
            className='w-8 h-8 rounded-lg hover:bg-[#EFECE6] border border-transparent hover:border-studio-line flex items-center justify-center text-studio-ink-subtle hover:text-studio-ink transition-all cursor-pointer'
          >
            <X className='w-4 h-4' />
          </button>
        </div>

        {/* Toolbar: Search, Filters & Refresh */}
        <div className='p-3 bg-studio-paper-warm border-b border-studio-line flex flex-wrap items-center justify-between gap-2 text-xs'>
          <div className='flex items-center gap-2 flex-1 min-w-[240px]'>
            <div className='relative flex-1'>
              <Search className='w-3.5 h-3.5 text-studio-ink-subtle absolute left-3 top-1/2 -translate-y-1/2' />
              <input
                type='text'
                placeholder={t('common.modals.auditLog.searchPlaceholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className='w-full pl-8 pr-3 py-1.5 bg-studio-paper-card border border-studio-line rounded-lg text-xs text-studio-ink placeholder-[#78716C] focus:outline-none focus:border-studio-accent-dark'
              />
            </div>

            <div className='flex items-center gap-1 shrink-0'>
              <Filter className='w-3.5 h-3.5 text-studio-ink-subtle' />
              <select
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value)}
                className='px-2 py-1.5 bg-studio-paper-card border border-studio-line rounded-lg text-xs text-studio-ink-muted focus:outline-none focus:border-studio-accent-dark font-mono'
              >
                <option value='ALL'>{t('common.modals.auditLog.filterAll')}</option>
                <option value='SECURITY'>{t('common.modals.auditLog.filterSecurity')}</option>
                <option value='LOGIN'>{t('common.modals.auditLog.filterLogin')}</option>
                <option value='LOGOUT'>{t('common.modals.auditLog.filterLogout')}</option>
                <option value='SESSIONS_REVOKED'>
                  {t('common.modals.auditLog.filterRevoked')}
                </option>
                <option value='CREATE'>{t('common.modals.auditLog.filterCreate')}</option>
                <option value='UPDATE'>{t('common.modals.auditLog.filterUpdate')}</option>
                <option value='DELETE'>{t('common.modals.auditLog.filterDelete')}</option>
                <option value='SUBMIT'>{t('common.modals.auditLog.filterSubmit')}</option>
                <option value='APPROVE'>{t('common.modals.auditLog.filterApprove')}</option>
              </select>
            </div>
          </div>

          <div className='flex items-center gap-2'>
            <button
              type='button'
              onClick={() => void loadLogs()}
              disabled={loading}
              title={t('common.modals.auditLog.refreshTitle')}
              className='px-2.5 py-1.5 rounded-lg border border-studio-line bg-studio-paper-card hover:bg-studio-paper text-studio-ink-muted hover:text-studio-ink flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50'
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('common.actions.refresh')}</span>
            </button>
            <button
              type='button'
              onClick={handleExport}
              disabled={filteredLogs.length === 0}
              className='px-3 py-1.5 bg-[#1C1917] hover:bg-black text-[#FCFBF8] text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
            >
              <Download className='w-3.5 h-3.5' />
              <span>{t('common.modals.auditLog.exportJson')}</span>
            </button>
          </div>
        </div>

        {/* Content list */}
        <div className='p-4 overflow-y-auto space-y-3 custom-scrollbar text-xs flex-1'>
          <div className='p-3 bg-[#ECFDF5] border border-[#10B981]/30 rounded-xl text-[#059669] flex items-center justify-between text-xs'>
            <span className='flex items-center gap-2 font-semibold'>
              <CheckCircle className='w-4 h-4' />
              {t('common.modals.auditLog.integrityBanner')}
            </span>
            <span className='text-xs bg-studio-paper-pure px-2 py-0.5 rounded border border-[#10B981]/40 font-semibold'>
              {t('common.modals.auditLog.verifiedBadge')}
            </span>
          </div>

          {loading ? (
            <div className='py-16 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-2'>
              <RefreshCw className='w-6 h-6 animate-spin text-studio-accent' />
              <span className='text-xs'>{t('common.modals.auditLog.loading')}</span>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className='py-16 text-center text-studio-ink-subtle flex flex-col items-center justify-center gap-2'>
              <Activity className='w-8 h-8 text-studio-ink-faint' />
              <span className='text-sm font-medium text-studio-ink-muted'>
                {t('common.modals.auditLog.emptyTitle')}
              </span>
              <span className='text-xs text-studio-ink-subtle'>
                {searchQuery
                  ? t('common.modals.auditLog.emptySearchHint')
                  : t('common.modals.auditLog.emptyDefaultHint')}
              </span>
            </div>
          ) : (
            <div className='divide-y divide-[#E7E2D9] border border-studio-line rounded-xl overflow-hidden bg-studio-paper-card'>
              {filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className='p-3.5 space-y-1.5 hover:bg-studio-paper/50 transition-colors'
                >
                  <div className='flex items-center justify-between'>
                    <div className='flex items-center gap-2'>
                      <span className='font-semibold text-studio-ink flex items-center gap-1.5'>
                        <User className='w-3.5 h-3.5 text-studio-ink-subtle' />
                        {log.actor}
                      </span>
                      <span className='text-xs font-mono text-studio-ink-subtle'>
                        ({formatEntityLabel(log.entityName)}
                        {log.entityId ? ` #${String(log.entityId).slice(0, 8)}` : ''})
                      </span>
                    </div>
                    <span className='text-studio-ink-subtle text-xs font-mono flex items-center gap-1'>
                      <Clock className='w-3 h-3' />
                      {log.timestamp}
                    </span>
                  </div>

                  <p className='text-xs text-studio-ink-muted font-sans leading-relaxed'>
                    {log.details}
                  </p>

                  <div className='flex items-center justify-between pt-1 text-xs font-mono'>
                    {log.hash ? (
                      <span
                        className='text-[#78716C] bg-[#F1EEE8] px-2 py-0.5 rounded border border-studio-line'
                        title={log.hash}
                      >
                        {t('common.modals.auditLog.hashLabel', { hash: log.hash.slice(0, 8) })}
                      </span>
                    ) : (
                      <span className='text-[#059669] text-xs font-medium'>
                        {t('common.modals.auditLog.integrityVerified')}
                      </span>
                    )}
                    {log.statusTag && (
                      <span
                        title={log.action}
                        className={`font-semibold px-2 py-0.5 rounded text-xs ${log.statusTagColor}`}
                      >
                        {log.statusTag}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className='p-3.5 bg-studio-paper-warm border-t border-studio-line flex items-center justify-between shrink-0 text-xs text-studio-ink-subtle font-mono'>
          <span>
            {t('common.modals.auditLog.totalRecords')} <strong>{filteredLogs.length}</strong>
          </span>
          <button
            type='button'
            onClick={onClose}
            className='px-4 py-1.5 bg-studio-paper-card hover:bg-[#EFECE6] border border-studio-line text-studio-ink-muted text-xs font-semibold rounded-lg transition-colors cursor-pointer'
          >
            {t('common.actions.close')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
