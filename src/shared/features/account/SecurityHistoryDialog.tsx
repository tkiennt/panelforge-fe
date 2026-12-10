import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatDateTime, LOCALE_MAP } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { accountService } from '@/services/account.service';
import { Alert, Button, Modal, Skeleton, Tabs } from '@/shared/ui';

const PAGE_SIZE = 10;
type HistoryTab = 'activity' | 'logins';

/** Một trang lịch sử; title / detail là khoá dịch trong profile.security. */
async function loadHistory(tab: HistoryTab, page: number) {
  if (tab === 'activity') {
    const { items, totalPages } = await accountService.getActivities(page, PAGE_SIZE);
    return {
      totalPages,
      items: items.map((item) => ({ ...item, title: `events.${item.eventType}`, detail: null })),
    };
  }
  const { items, totalPages } = await accountService.getLoginHistory(page, PAGE_SIZE);
  return {
    totalPages,
    items: items.map((item) => ({
      ...item,
      title: item.success ? 'events.LoginSucceeded' : 'events.LoginFailed',
      detail: item.failureReason
        ? `reasons.${item.failureReason}`
        : item.method && `methods.${item.method}`,
    })),
  };
}

/** Hoạt động bảo mật và lịch sử đăng nhập của chính tài khoản. */
export function SecurityHistoryDialog({
  accountId,
  onClose,
}: {
  accountId: string;
  onClose: () => void;
}) {
  const { t, lang } = useTranslation();
  const [tab, setTab] = useState<HistoryTab>('activity');
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ['account-history', accountId, tab, page],
    queryFn: () => loadHistory(tab, page),
    gcTime: 0,
    retry: false,
  });
  const totalPages = history.data?.totalPages ?? 0;

  return (
    <Modal
      className='profile-account-dialog'
      isOpen
      onClose={onClose}
      closeLabel={t('profile.close')}
      title={<span className='font-sans'>{t('profile.security.historyTitle')}</span>}
    >
      <Tabs
        className='mb-3'
        aria-label={t('profile.security.historyTitle')}
        items={[
          { id: 'activity', label: t('profile.security.activityTab') },
          { id: 'logins', label: t('profile.security.loginTab') },
        ]}
        value={tab}
        onChange={(id) => {
          setTab(id as HistoryTab);
          setPage(1);
        }}
      />
      {history.isPending ? (
        <div role='status' aria-label={t('profile.admin.loading')}>
          <Skeleton className='h-96' />
        </div>
      ) : history.isError ? (
        <Alert
          tone='danger'
          action={
            <Button size='sm' onClick={() => void history.refetch()}>
              {t('profile.retry')}
            </Button>
          }
        >
          {t('profile.security.historyError')}
        </Alert>
      ) : history.data.items.length === 0 ? (
        <p className='text-sm text-studio-ink-muted'>{t('profile.security.historyEmpty')}</p>
      ) : (
        <ul className='admin-profile-session-list'>
          {history.data.items.map((item) => {
            const Icon = item.success ? ShieldCheck : ShieldAlert;
            const device = [item.operatingSystem, item.browser, item.ipAddress]
              .filter(Boolean)
              .join(' · ');
            return (
              <li key={item.id}>
                <Icon size={19} aria-hidden='true' />
                <div>
                  <strong>{t(`profile.security.${item.title}`)}</strong>
                  {item.detail && <p>{t(`profile.security.${item.detail}`)}</p>}
                  {device && <p>{device}</p>}
                  <p>
                    <time dateTime={item.occurredAt}>
                      {formatDateTime(item.occurredAt, undefined, LOCALE_MAP[lang])}
                    </time>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {totalPages > 1 && (
        <div className='admin-profile-pagination'>
          <Button
            size='sm'
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            leadingIcon={<ArrowLeft aria-hidden='true' />}
          >
            {t('profile.admin.previous')}
          </Button>
          <Button
            size='sm'
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            trailingIcon={<ArrowRight aria-hidden='true' />}
          >
            {t('profile.admin.next')}
          </Button>
        </div>
      )}
    </Modal>
  );
}
