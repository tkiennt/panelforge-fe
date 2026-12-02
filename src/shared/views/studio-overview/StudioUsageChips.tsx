import React from 'react';
import { Link } from 'react-router-dom';
import { Ban, Cpu, Languages } from 'lucide-react';
import type { WorkspaceUsageDto } from '@/services/workspace.service';
import type { TranslationMeterDto } from '@/services/quota.service';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { formatTokens } from './formatters';

export interface StudioUsageChipsProps {
  usage: WorkspaceUsageDto | null | undefined;
  /** Nơi hiển thị bảng quota dịch đầy đủ; có thì chip dịch thành liên kết. */
  translationHref?: string;
}

const KEY = 'workspace.producerStudioOverview.usage';

const Chip: React.FC<{
  tone: DashboardTone;
  icon: React.ReactNode;
  testId: string;
  title?: string;
  href?: string;
  children: React.ReactNode;
}> = ({ tone, icon, testId, title, href, children }) => {
  const className = cn(
    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums whitespace-nowrap [&_svg]:size-3.5 [&_svg]:shrink-0',
    toneTokens[tone].chip,
    href && 'focus-ring hover:underline',
  );
  return href ? (
    <Link to={href} data-testid={testId} title={title} className={className}>
      {icon}
      {children}
    </Link>
  ) : (
    <span data-testid={testId} title={title} className={className}>
      {icon}
      {children}
    </span>
  );
};

/** Dung lượng dịch và token AI của studio dạng chip gọn, chỉ đọc các trường có trong WorkspaceUsageDto. */
export const StudioUsageChips: React.FC<StudioUsageChipsProps> = ({ usage, translationHref }) => {
  const { t, lang } = useTranslation();
  const numberFmt = new Intl.NumberFormat(lang);

  const describeMeter = (meter: TranslationMeterDto, unitKey: 'chars' | 'tokens') => {
    if (meter.quota == null) return t(`${KEY}.notGranted`);
    if (meter.quota === 0) return t(`${KEY}.unlimited`);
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

  if (!chars && !tokens && !ai && usage?.aiEnabled !== false) return null;

  return (
    <div className='flex flex-wrap items-center gap-1.5' data-testid='studio-usage-chips'>
      {chars && tokens && (
        <Chip
          tone={translationTone([chars, tokens])}
          icon={<Languages aria-hidden='true' />}
          testId='studio-usage-translation'
          title={t(`${KEY}.translationTitle`)}
          href={translationHref}
        >
          <span className='font-semibold'>{t(`${KEY}.translation`)}</span>
          <span>{describeMeter(chars, 'chars')}</span>
          <span aria-hidden='true'>·</span>
          <span>{describeMeter(tokens, 'tokens')}</span>
        </Chip>
      )}
      {ai && (
        <Chip
          tone={
            !ai.isUnlimited && (ai.percentUsed ?? 0) >= 95
              ? 'bad'
              : !ai.isUnlimited && (ai.percentUsed ?? 0) >= 80
                ? 'warn'
                : 'ai'
          }
          icon={<Cpu aria-hidden='true' />}
          testId='studio-usage-ai'
        >
          <span className='font-semibold'>{t('workspace.studioHub.series.resourceAiTokens')}</span>
          <span>
            {ai.isUnlimited
              ? `${formatTokens(ai.used)} · ${t(`${KEY}.unlimited`)}`
              : `${formatTokens(ai.used)} / ${formatTokens(ai.quota)}`}
          </span>
        </Chip>
      )}
      {usage?.aiEnabled === false && (
        <Chip tone='muted' icon={<Ban aria-hidden='true' />} testId='studio-usage-ai-off'>
          {t('workspace.studioHub.series.resourceAiDisabled')}
        </Chip>
      )}
    </div>
  );
};
