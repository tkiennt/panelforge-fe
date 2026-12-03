import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Languages } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { workspaceService, type WorkspaceUsageDto } from '@/services/workspace.service';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';

export const TRANSLATION_QUOTA_ANCHOR = 'translation-quota';

interface ProducerTranslationQuotaProps {
  workspaceId: string;
  usage?: WorkspaceUsageDto | null;
  /** `chip` renders a one-line character balance for page headers; details stay in the panel. */
  variant?: 'panel' | 'chip';
  /** Where the chip leads (e.g. series "Lưu trữ & AI"). */
  href?: string;
}

export function ProducerTranslationQuota({
  workspaceId,
  usage,
  variant = 'panel',
  href,
}: ProducerTranslationQuotaProps) {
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
  const meters = [
    ['TranslationCharacters', data.translationCharacters],
    ['TranslationTokens', data.translationTokens],
  ] as const;
  if (variant === 'chip') {
    const meter = data.translationCharacters;
    const tone: DashboardTone =
      meter.quota == null
        ? 'muted'
        : meter.quota === 0
          ? 'ok'
          : (meter.remaining ?? 0) <= 0
            ? 'bad'
            : (meter.remaining ?? 0) / meter.quota < 0.2
              ? 'warn'
              : 'ok';
    const value =
      meter.quota == null
        ? t(`${key}.notGranted`)
        : meter.quota === 0
          ? t(`${key}.unlimited`)
          : t(`${key}.balance`, {
              remaining: format.format(meter.remaining ?? 0),
              limit: format.format(meter.quota),
            });
    const className = cn(
      'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
      toneTokens[tone].chip,
      href && 'focus-ring hover:opacity-80',
    );
    const content = (
      <>
        <Languages className='size-3.5 shrink-0' aria-hidden='true' />
        <span>{t(`${key}.chipLabel`)}</span>
        <span className='tabular-nums'>{value}</span>
      </>
    );
    return href ? (
      <Link to={href} className={className} data-testid='translation-quota-chip'>
        {content}
      </Link>
    ) : (
      <span className={className} data-testid='translation-quota-chip'>
        {content}
      </span>
    );
  }
  const usageText = (used: number, held: number) =>
    t(`${key}.usage`, { used: format.format(used), held: format.format(held) });
  return (
    <Panel title={t(`${key}.title`)}>
      <dl className='grid gap-3 sm:grid-cols-2'>
        {meters.map(([unit, meter]) => (
          <div key={unit} className='min-w-0'>
            <dt className='text-xs font-medium text-studio-ink-muted dark:text-stone-300'>
              {t(`${key}.${unit}`)}
            </dt>
            <dd className='tabular-nums'>
              {meter.quota == null
                ? t(`${key}.notGranted`)
                : meter.quota === 0
                  ? t(`${key}.unlimited`)
                  : t(`${key}.balance`, {
                      remaining: format.format(meter.remaining ?? 0),
                      limit: format.format(meter.quota),
                    })}
            </dd>
            <dd className='text-xs tabular-nums'>{usageText(meter.used, meter.reserved)}</dd>
          </div>
        ))}
      </dl>
      {!!data.translationProviderUsage?.length && (
        <ul className='mt-3 space-y-1 border-t border-studio-line-soft pt-2 text-xs dark:border-stone-800'>
          {data.translationProviderUsage.map((entry) => (
            <li
              key={`${entry.provider}/${entry.meter}`}
              className='flex flex-wrap items-baseline justify-between gap-x-2 tabular-nums'
            >
              <span>
                {entry.provider} · {t(`${key}.${entry.meter}`)}
              </span>
              <span>{usageText(entry.used, entry.reserved)}</span>
            </li>
          ))}
        </ul>
      )}
      {data.translationNextResetAt && (
        <p className='mt-2 text-xs text-studio-ink-muted dark:text-stone-300'>
          {t(`${key}.resets`, {
            date: new Intl.DateTimeFormat(lang, {
              dateStyle: 'medium',
              timeZone: 'Asia/Ho_Chi_Minh',
            }).format(new Date(data.translationNextResetAt)),
          })}
        </p>
      )}
    </Panel>
  );
}
