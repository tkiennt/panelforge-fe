import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { workspaceService, type WorkspaceUsageDto } from '@/services/workspace.service';
import { Panel } from '@/shared/ui/dashboard/Panel';

export function ProducerTranslationQuota({ workspaceId, usage }: { workspaceId: string; usage?: WorkspaceUsageDto | null }) {
  const { t, lang } = useTranslation('production');
  const key = 'producerTranslation.quota';
  const query = useQuery({
    queryKey: ['workspace', workspaceId, 'usage'],
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId),
    enabled: !!workspaceId && usage === undefined,
    retry: false,
  });
  const data = usage === undefined ? query.data : usage;
  if (!data?.translationCharacters || !data.translationTokens) return null;

  const format = new Intl.NumberFormat(lang);
  const meters = [['TranslationCharacters', data.translationCharacters], ['TranslationTokens', data.translationTokens]] as const;
  const usageText = (used: number, held: number) => t(`${key}.usage`, { used: format.format(used), held: format.format(held) });
  return (
    <Panel title={t(`${key}.title`)}>
      <dl className='grid gap-3 sm:grid-cols-2'>
        {meters.map(([unit, meter]) => (
          <div key={unit} className='min-w-0'>
            <dt className='text-xs font-medium text-stone-600 dark:text-stone-300'>{t(`${key}.${unit}`)}</dt>
            <dd className='tabular-nums'>
              {meter.quota == null ? t(`${key}.notGranted`) : meter.quota === 0 ? t(`${key}.unlimited`)
                : t(`${key}.balance`, { remaining: format.format(meter.remaining ?? 0), limit: format.format(meter.quota) })}
            </dd>
            <dd className='text-xs tabular-nums'>{usageText(meter.used, meter.reserved)}</dd>
          </div>
        ))}
      </dl>
      {!!data.translationProviderUsage?.length && (
        <ul className='mt-3 space-y-1 border-t border-stone-200 pt-2 text-xs dark:border-stone-800'>
          {data.translationProviderUsage.map((entry) => (
            <li key={`${entry.provider}/${entry.meter}`} className='flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums'>
              <span>{entry.provider} · {t(`${key}.${entry.meter}`)}</span>
              <span>{usageText(entry.used, entry.reserved)}</span>
            </li>
          ))}
        </ul>
      )}
      {data.translationNextResetAt && (
        <p className='mt-2 text-xs text-stone-600 dark:text-stone-300'>{t(`${key}.resets`, {
          date: new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' })
            .format(new Date(data.translationNextResetAt)),
        })}</p>
      )}
    </Panel>
  );
}
