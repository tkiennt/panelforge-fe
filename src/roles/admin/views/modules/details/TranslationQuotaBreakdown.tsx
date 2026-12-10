import React from 'react';
import { useTranslation } from '@/lib/i18n';
import type {
  AdminWorkspaceResourceDto,
  TranslationMeterType,
  TranslationProvider,
} from '@/services/quota.service';
import { AdminCard } from '../../components/AdminUi';
import { useLocale } from '../resources/resourceFormat';
import { InfoRow } from './DetailUi';
import { formatDateTime } from './detailFormat';

// Spec Q50: dịch chỉ qua LLM của tuyến Dịch, tính theo token.
const providers: { name: TranslationProvider; defaultMeter?: TranslationMeterType }[] = [
  { name: 'Gemini', defaultMeter: 'TranslationTokens' },
  { name: 'OpenAI', defaultMeter: 'TranslationTokens' },
];

type TranslationResources = Pick<
  AdminWorkspaceResourceDto,
  | 'translationProviderUsage'
  | 'translationCharacters'
  | 'translationTokens'
  | 'translationNextResetAt'
>;

export function TranslationQuotaBreakdown({ resources }: { resources: TranslationResources }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const usage = resources.translationProviderUsage;
  if (!usage) return null;

  const key = 'admin.details.studio.translationQuota';
  const n = (value: number) => value.toLocaleString(locale);
  const amount = (meter: TranslationMeterType, value: number) =>
    t(`${key}.units.${meter}`, { n: n(value) });
  const meters = [
    { type: 'TranslationCharacters', totals: resources.translationCharacters },
    { type: 'TranslationTokens', totals: resources.translationTokens },
  ] as const;

  return (
    <AdminCard title={t(`${key}.title`)}>
      <div className='grid gap-5 lg:grid-cols-2'>
        <section>
          <h3 className='text-sm font-semibold'>{t(`${key}.byProvider`)}</h3>
          <dl className='divide-y divide-admin-line/70'>
            {providers.map(({ name, defaultMeter }) => {
              const providerUsage = usage.filter((entry) => entry.provider === name);
              if (providerUsage.length === 0 && defaultMeter) {
                providerUsage.push({ provider: name, meter: defaultMeter, used: 0, reserved: 0 });
              }
              return (
                <InfoRow key={name} label={t(`${key}.providers.${name}`)}>
                  {providerUsage.length === 0 ? (
                    <span className='text-admin-muted'>{t(`${key}.noMeter`)}</span>
                  ) : (
                    <ul className='space-y-1 tabular-nums'>
                      {providerUsage.map(({ meter, used, reserved }) => (
                        <li key={meter}>
                          {t(`${key}.usage`, {
                            used: amount(meter, used),
                            reserved: amount(meter, reserved),
                          })}
                        </li>
                      ))}
                    </ul>
                  )}
                </InfoRow>
              );
            })}
          </dl>
        </section>
        <section>
          <h3 className='text-sm font-semibold'>{t(`${key}.sharedLimits`)}</h3>
          <dl className='divide-y divide-admin-line/70'>
            {meters.map(({ type, totals }) => (
              <InfoRow key={type} label={t(`${key}.meters.${type}`)}>
                <span className='tabular-nums'>
                  {!totals?.quota
                    ? t('admin.resources.unlimited')
                    : t(`${key}.balance`, {
                        remaining: amount(type, totals.remaining ?? 0),
                        quota: amount(type, totals.quota),
                      })}
                </span>
              </InfoRow>
            ))}
            {resources.translationNextResetAt && (
              <InfoRow label={t(`${key}.reset`)}>
                {formatDateTime(resources.translationNextResetAt, locale)}
              </InfoRow>
            )}
          </dl>
        </section>
      </div>
    </AdminCard>
  );
}
