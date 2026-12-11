import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Cpu, HardDrive, Languages } from 'lucide-react';
import type { UsageMeterDto, WorkspaceUsageDto } from '@/services/workspace.service';
import type { TranslationMeterDto } from '@/services/quota.service';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatBytes, formatTokens } from './formatters';
import '@/styles/modules/lucian/lucian-299.css';

export interface StudioUsageChipsProps {
  usage: WorkspaceUsageDto | null | undefined;
  /** Nơi hiển thị bảng quota dịch đầy đủ; có thì chip dịch thành liên kết. */
  translationHref?: string;
}

const KEY = 'workspace.producerStudioOverview.usage';

/** Lucian #299: the bar takes the warning tone from 80% and the danger tone from 95%. */
const WARN_AT = 80;
const DANGER_AT = 95;

const meterPercent = (meter: UsageMeterDto): number | null => {
  if (meter.isUnlimited) return null;
  if (meter.percentUsed != null) return meter.percentUsed;
  return meter.quota > 0 ? (meter.used / meter.quota) * 100 : null;
};

const meterTone = (pct: number | null, base: DashboardTone): DashboardTone => {
  if (pct == null) return base;
  if (pct >= DANGER_AT) return 'bad';
  return pct >= WARN_AT ? 'warn' : base;
};

/**
 * Một dòng tài nguyên: nhãn trái, số phải, thanh dùng bên dưới. Không tô nền cả dòng;
 * màu chỉ nằm ở thanh (và chữ số khi gần hết), để ba dòng không thành ba chip màu cạnh nhau.
 */
const Chip: React.FC<{
  tone: DashboardTone;
  icon: React.ReactNode;
  label: string;
  testId: string;
  title?: string;
  href?: string;
  meter?: { percent: number; label: string };
  children: React.ReactNode;
}> = ({ tone, icon, label, testId, title, href, meter, children }) => {
  const alert = tone === 'warn' || tone === 'bad';
  const value = href ? (
    <Link to={href} title={title} className='focus-ring rounded-sm hover:underline'>
      {children}
    </Link>
  ) : (
    <span title={title}>{children}</span>
  );
  return (
    <li
      data-testid={testId}
      className={cn(
        'grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5 py-2 text-xs [&_svg]:size-3.5',
        toneTokens[tone].text,
      )}
    >
      <span className='text-studio-ink-subtle'>{icon}</span>
      <span className='font-semibold text-studio-ink dark:text-stone-100'>{label}</span>
      <span
        className={cn(
          'tabular-nums text-right',
          alert ? 'font-semibold' : 'text-studio-ink-muted dark:text-stone-300',
        )}
      >
        {value}
      </span>
      {meter && (
        <span
          className='u299-tr col-span-2 col-start-2'
          role='progressbar'
          aria-label={meter.label}
          aria-valuenow={Math.round(meter.percent)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className='u299-fl'
            style={{ width: `${Math.min(100, Math.max(0, meter.percent))}%` }}
          />
        </span>
      )}
    </li>
  );
};

/** Dung lượng dịch và token AI của studio dạng chip gọn, chỉ đọc các trường có trong WorkspaceUsageDto. */
export const StudioUsageChips: React.FC<StudioUsageChipsProps> = ({ usage, translationHref }) => {
  const { t, lang } = useTranslation();
  const numberFmt = new Intl.NumberFormat(lang);

  const describeMeter = (meter: TranslationMeterDto, unitKey: 'chars' | 'tokens') => {
    // Quota dịch để trống hoặc 0 = không giới hạn
    if (!meter.quota) return t(`${KEY}.unlimited`);
    if (meter.exhausted) return t(`${KEY}.exhausted`);
    return t(`${KEY}.${unitKey}`, {
      remaining: numberFmt.format(meter.remaining ?? 0),
      limit: numberFmt.format(meter.quota),
    });
  };

  const translationTone = (meters: TranslationMeterDto[]): DashboardTone => {
    if (meters.some((m) => m.quota != null && m.quota > 0 && m.exhausted)) return 'bad';
    if (meters.every((m) => m.quota == null)) return 'muted';
    const low = meters.some(
      (m) => m.quota != null && m.quota > 0 && (m.remaining ?? 0) / m.quota < 0.2,
    );
    return low ? 'warn' : 'ai';
  };

  const chars = usage?.translationCharacters;
  const tokens = usage?.translationTokens;
  const ai = usage?.aiTokens;
  const storage = usage?.storage;

  if (!storage && !chars && !tokens && !ai) return null;

  const storageLabel = t('workspace.studioHub.series.resourceStorage');
  const aiLabel = t('workspace.studioHub.series.resourceAiTokens');
  const storagePct = storage ? meterPercent(storage) : null;
  const aiPct = ai ? meterPercent(ai) : null;
  const nearLimit = [
    [storageLabel, storagePct],
    [aiLabel, aiPct],
  ].flatMap(([label, pct]) =>
    pct != null && (pct as number) >= WARN_AT ? [`${label} ${Math.round(pct as number)}%`] : [],
  );

  return (
    <div className='flex flex-col gap-1.5'>
      <ul className='divide-y divide-studio-line-soft' data-testid='studio-usage-chips'>
        {storage && (
          <Chip
            tone={meterTone(storagePct, 'muted')}
            icon={<HardDrive aria-hidden='true' />}
            label={storageLabel}
            testId='studio-usage-storage'
            meter={storagePct != null ? { percent: storagePct, label: storageLabel } : undefined}
          >
            <span>
              {storage.isUnlimited
                ? `${formatBytes(storage.used)} · ${t(`${KEY}.unlimited`)}`
                : `${formatBytes(storage.used)} / ${formatBytes(storage.quota)}`}
            </span>
          </Chip>
        )}
        {chars && tokens && (
          <Chip
            tone={translationTone([chars, tokens])}
            icon={<Languages aria-hidden='true' />}
            label={t(`${KEY}.translation`)}
            testId='studio-usage-translation'
            title={t(`${KEY}.translationTitle`)}
            href={translationHref}
          >
            {/* Cả hai quota trống = một chữ "không giới hạn", không lặp hai lần. */}
            {!chars.quota && !tokens.quota
              ? t(`${KEY}.unlimited`)
              : `${describeMeter(chars, 'chars')} · ${describeMeter(tokens, 'tokens')}`}
          </Chip>
        )}
        {ai && (
          <Chip
            tone={meterTone(aiPct, 'ai')}
            icon={<Cpu aria-hidden='true' />}
            label={aiLabel}
            testId='studio-usage-ai'
            meter={aiPct != null ? { percent: aiPct, label: aiLabel } : undefined}
          >
            <span>
              {ai.isUnlimited
                ? `${formatTokens(ai.used)} · ${t(`${KEY}.unlimited`)}`
                : `${formatTokens(ai.used)} / ${formatTokens(ai.quota)}`}
            </span>
          </Chip>
        )}
      </ul>
      {nearLimit.length > 0 && (
        <p
          role='status'
          className='u299-wn flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 [&_svg]:size-3.5 [&_svg]:shrink-0'
          data-testid='studio-usage-near-limit'
        >
          <AlertTriangle aria-hidden='true' />
          {t(`${KEY}.nearLimit`, { items: nearLimit.join(' · ') })}
        </p>
      )}
    </div>
  );
};
