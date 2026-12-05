import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { adminService } from '@/services/admin.service';
import type { TranslationProvider } from '@/services/quota.service';
import type { TranslationProviderHealthDto } from '@/services/series.service';
import { AdminBadge, AdminButton, AdminCard } from '../components/AdminUi';

const providersKey = ['admin', 'translation-providers'];

export function AdminTranslationProviders() {
  const { t } = useTranslation();
  const key = 'admin.translationProviders';
  const queryClient = useQueryClient();
  const [health, setHealth] = useState<
    Partial<Record<TranslationProvider, TranslationProviderHealthDto>>
  >({});
  const providers = useQuery({
    queryKey: providersKey,
    queryFn: () => adminService.getTranslationProviders(),
    retry: false,
  });
  const update = useMutation({
    mutationFn: ({ provider, enabled }: { provider: TranslationProvider; enabled: boolean }) =>
      adminService.setTranslationProviderEnabled(provider, enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: providersKey }),
  });
  const test = useMutation({
    mutationFn: (provider: TranslationProvider) => adminService.testTranslationProvider(provider),
    onSuccess: (result) => setHealth((current) => ({ ...current, [result.provider]: result })),
  });
  return (
    <AdminCard title={t(`${key}.title`)}>
      {providers.isPending && <p role='status'>{t(`${key}.loading`)}</p>}
      {providers.isError && (
        <div role='alert' className='flex flex-wrap items-center gap-2 text-sm'>
          <span>{t(`${key}.loadError`)}</span>
          <AdminButton size='sm' onClick={() => void providers.refetch()}>
            {t(`${key}.retry`)}
          </AdminButton>
        </div>
      )}
      <ul className='divide-y divide-admin-line/70'>
        {providers.data?.map((row) => {
          const result = health[row.provider];
          return (
            <li
              className='flex flex-wrap items-center justify-between gap-3 py-3'
              key={row.provider}
            >
              <div className='min-w-0 space-y-1'>
                <div className='flex flex-wrap items-center gap-2'>
                  <span className='font-medium'>{row.provider}</span>
                  <AdminBadge tone={row.available ? 'success' : 'neutral'}>
                    {t(`${key}.${row.available ? 'available' : 'disabled'}`)}
                  </AdminBadge>
                </div>
                <p className='text-xs text-admin-muted tabular-nums'>
                  {t(`${key}.${row.secretConfigured ? 'secretReady' : 'secretMissing'}`)}
                  {result &&
                    ` · ${t(`${key}.${result.healthy ? 'probeOk' : 'probeFailed'}`, { ms: result.latencyMs })}`}
                </p>
              </div>
              <div className='flex flex-wrap gap-2'>
                <AdminButton
                  size='sm'
                  disabled={update.isPending || (!row.enabled && !row.meter)}
                  onClick={() => update.mutate({ provider: row.provider, enabled: !row.enabled })}
                >
                  {t(`${key}.${row.enabled ? 'disable' : 'enable'}`)}
                </AdminButton>
                <AdminButton
                  size='sm'
                  disabled={test.isPending || !row.meter}
                  onClick={() => test.mutate(row.provider)}
                >
                  {t(`${key}.test`)}
                </AdminButton>
              </div>
            </li>
          );
        })}
      </ul>
      {(update.isError || test.isError) && (
        <p role='alert' className='text-sm'>
          {t(`${key}.actionFailed`)}
        </p>
      )}
    </AdminCard>
  );
}
