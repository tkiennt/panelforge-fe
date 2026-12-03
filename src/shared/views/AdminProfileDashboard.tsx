import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Clock3,
  FolderOpen,
  Monitor,
  UsersRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { adminService, type AuditLogDto } from '@/services/admin.service';
import { authService } from '@/services/auth.service';
import { catalogService, resolveCatalogImageUrl } from '@/services/catalog.service';
import { Alert, Badge, Button, Card, CardBody, CardHeader, Modal, Skeleton } from '@/shared/ui';
import { formatActionLabel, formatEntityLabel } from '@/shared/utils/auditLogUtils';

const PAGE_SIZE = 12;
const authActions: Record<string, string> = {
  LOGIN: 'profile.admin.events.login',
  LOGIN_FAILED: 'profile.admin.events.loginFailed',
  LOGIN_2FA_FAILED: 'profile.admin.events.twoFactorFailed',
  CHANGE_PASSWORD: 'profile.admin.events.passwordChanged',
  RESET_PASSWORD: 'profile.admin.events.passwordReset',
  ENABLE_2FA: 'profile.admin.events.twoFactorEnabled',
  DISABLE_2FA: 'profile.admin.events.twoFactorDisabled',
};

function auditDevice(log: AuditLogDto): string {
  if (!log.changesJson) return '';
  try {
    const data = JSON.parse(log.changesJson);
    return [data?.OperatingSystem ?? data?.operatingSystem, data?.Browser ?? data?.browser]
      .filter((value) => typeof value === 'string' && value.trim())
      .join(' · ');
  } catch {
    return '';
  }
}

function SessionsDialog({
  accountId,
  onClose,
  onLogout,
}: {
  accountId: string;
  onClose: () => void;
  onLogout: () => void;
}) {
  const { t, lang } = useTranslation();
  const sessions = useQuery({
    queryKey: ['admin-profile-sessions', accountId],
    queryFn: authService.getActiveSessions,
    gcTime: 0,
    retry: false,
  });

  return (
    <Modal
      isOpen
      onClose={onClose}
      closeLabel={t('profile.close')}
      title={<span className='font-sans'>{t('profile.admin.sessionsTitle')}</span>}
      footer={
        <Button size='sm' variant='danger' onClick={onLogout}>
          {t('profile.logout')}
        </Button>
      }
    >
      {sessions.isPending ? (
        <div role='status' aria-label={t('profile.admin.loading')}>
          <Skeleton className='h-20' />
        </div>
      ) : sessions.isError ? (
        <Alert
          tone='danger'
          action={
            <Button size='sm' onClick={() => void sessions.refetch()}>
              {t('profile.retry')}
            </Button>
          }
        >
          {t('profile.admin.sessionsError')}
        </Alert>
      ) : sessions.data.length === 0 ? (
        <p className='text-sm text-stone-600'>{t('profile.admin.sessionsEmpty')}</p>
      ) : (
        <ul className='admin-profile-session-list'>
          {sessions.data.map((session) => {
            const device = [session.operatingSystem, session.browser].filter(Boolean).join(' · ');
            return (
              <li key={session.sessionId}>
                <Monitor size={19} aria-hidden='true' />
                <div>
                  <strong>{session.deviceName}</strong>
                  {device && <p>{device}</p>}
                  <p>
                    {t('profile.admin.lastActive', {
                      date: formatDateTime(session.lastActiveAt, undefined, LOCALE_MAP[lang]),
                    })}
                  </p>
                </div>
                {session.isCurrent && (
                  <Badge tone='success'>{t('profile.admin.currentSession')}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

export function AdminProfileDashboard({
  accountId,
  renderIdentity,
  renderSettings,
  onLogout,
}: {
  accountId: string;
  renderIdentity: (summary?: ReactNode) => ReactNode;
  renderSettings: (onViewSessions: () => void) => ReactNode;
  onLogout: () => void;
}) {
  const { t, lang } = useTranslation();
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const stats = useQuery({
    queryKey: ['admin-profile-stats', accountId],
    queryFn: adminService.fetchSystemStats,
    retry: false,
  });
  const catalog = useQuery({
    queryKey: ['admin-profile-catalog', accountId],
    queryFn: () => catalogService.getPublicSeries({ pageIndex: 1, pageSize: 3 }),
    retry: false,
  });
  const audit = useQuery({
    queryKey: ['admin-profile-activity', accountId, historyPage],
    queryFn: () =>
      adminService.getAuditLogs({ userId: accountId, page: historyPage, pageSize: PAGE_SIZE }),
    enabled: Boolean(accountId),
    gcTime: 0,
    retry: false,
  });

  const counts = [
    { label: 'profile.admin.studios', value: stats.data?.totalWorkspaces, icon: Building2 },
    { label: 'profile.admin.accounts', value: stats.data?.totalUsers, icon: UsersRound },
    { label: 'profile.admin.publishedSeries', value: catalog.data?.totalCount, icon: BookOpen },
  ];
  const events = (audit.data?.items ?? []).filter((event) => event.userId === accountId);
  const projects = catalog.data?.items ?? [];

  return (
    <>
      {renderIdentity(
        <dl className='admin-profile-metrics'>
          {counts.map(({ label, value, icon: Icon }) => (
            <div key={label}>
              <Icon size={21} aria-hidden='true' />
              <dt>{t(label)}</dt>
              <dd>{value?.toLocaleString(LOCALE_MAP[lang]) ?? '—'}</dd>
            </div>
          ))}
        </dl>,
      )}
      {renderSettings(() => setSessionsOpen(true))}
      <div className='admin-profile-secondary'>
        <Card
          as='section'
          className='profile-card admin-profile-activity'
          aria-labelledby='admin-profile-activity'
        >
          <CardHeader
            className='profile-card-header'
            titleAs='h2'
            title={<span id='admin-profile-activity'>{t('profile.admin.activityTitle')}</span>}
            icon={<Clock3 aria-hidden='true' />}
            actions={
              <button
                type='button'
                className='profile-studio-link'
                aria-expanded={historyOpen}
                aria-controls='admin-profile-activity-list'
                onClick={() => {
                  setHistoryOpen(!historyOpen);
                  setHistoryPage(1);
                }}
              >
                {t(historyOpen ? 'profile.studio.showLess' : 'profile.admin.viewHistory')}{' '}
                <ArrowRight size={14} aria-hidden='true' />
              </button>
            }
          />
          <CardBody id='admin-profile-activity-list'>
            {audit.isPending ? (
              <div role='status' aria-label={t('profile.admin.loading')}>
                <Skeleton className='h-20' />
              </div>
            ) : audit.isError ? (
              <Alert
                tone='danger'
                action={
                  <Button size='sm' onClick={() => void audit.refetch()}>
                    {t('profile.retry')}
                  </Button>
                }
              >
                {t('profile.admin.activityError')}
              </Alert>
            ) : events.length === 0 ? (
              <p className='profile-projects-empty'>{t('profile.admin.activityEmpty')}</p>
            ) : (
              <ol className='admin-profile-timeline'>
                {(historyOpen ? events : events.slice(0, 3)).map((event) => {
                  const at = event.timestampUtc ?? event.createdAt;
                  const actionKey = authActions[event.action.trim().toUpperCase()];
                  const device = auditDevice(event);
                  return (
                    <li key={event.id}>
                      <strong>{actionKey ? t(actionKey) : formatActionLabel(event.action)}</strong>
                      <div>
                        {at && (
                          <time dateTime={at}>
                            {formatDateTime(at, undefined, LOCALE_MAP[lang])}
                          </time>
                        )}
                        <span>{device || formatEntityLabel(event.entityName)}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            {historyOpen &&
              (historyPage > 1 || (audit.data?.totalCount ?? 0) > historyPage * PAGE_SIZE) && (
                <div className='admin-profile-pagination'>
                  <Button
                    size='sm'
                    disabled={historyPage <= 1 || audit.isFetching}
                    onClick={() => setHistoryPage((value) => value - 1)}
                    leadingIcon={<ArrowLeft aria-hidden='true' />}
                  >
                    {t('profile.admin.previous')}
                  </Button>
                  <Button
                    size='sm'
                    disabled={
                      (audit.data?.totalCount ?? 0) <= historyPage * PAGE_SIZE || audit.isFetching
                    }
                    onClick={() => setHistoryPage((value) => value + 1)}
                    trailingIcon={<ArrowRight aria-hidden='true' />}
                  >
                    {t('profile.admin.next')}
                  </Button>
                </div>
              )}
          </CardBody>
        </Card>

        <Card as='section' className='profile-card' aria-labelledby='admin-profile-public-series'>
          <CardHeader
            className='profile-card-header'
            titleAs='h2'
            title={<span id='admin-profile-public-series'>{t('profile.admin.recentSeries')}</span>}
            icon={<FolderOpen aria-hidden='true' />}
            actions={
              <Link className='profile-studio-link' to='/catalog'>
                {t('profile.admin.viewCatalog')} <ArrowRight size={14} aria-hidden='true' />
              </Link>
            }
          />
          <CardBody>
            {catalog.isPending ? (
              <div role='status' aria-label={t('profile.admin.loading')}>
                <Skeleton className='h-20' />
              </div>
            ) : catalog.isError ? (
              <Alert
                tone='danger'
                action={
                  <Button size='sm' onClick={() => void catalog.refetch()}>
                    {t('profile.retry')}
                  </Button>
                }
              >
                {t('profile.studio.projectsFailed')}
              </Alert>
            ) : projects.length === 0 ? (
              <p className='profile-projects-empty'>{t('profile.admin.noPublicSeries')}</p>
            ) : (
              <ul className='admin-profile-catalog'>
                {projects.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={'/catalog/series/' + encodeURIComponent(item.id)}
                      className='admin-profile-series-card'
                    >
                      <span className='admin-profile-series-image'>
                        {item.coverUrl ? (
                          <img src={resolveCatalogImageUrl(item.coverUrl)} alt='' loading='lazy' />
                        ) : (
                          <BookOpen size={24} aria-hidden='true' />
                        )}
                      </span>
                      <strong>{item.title}</strong>
                      <span>
                        {t('profile.studio.chapterCount', { count: item.publishedChapterCount })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
      {sessionsOpen && (
        <SessionsDialog
          accountId={accountId}
          onClose={() => setSessionsOpen(false)}
          onLogout={onLogout}
        />
      )}
    </>
  );
}
