import React from 'react';
import { BookOpen, ChartNoAxesColumn, Layers, Sparkles } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection, Reveal } from '../LandingSection';

const PILLARS = [
  { key: 'script', Icon: BookOpen, tone: 'text-studio-ink' },
  { key: 'bible', Icon: Sparkles, tone: 'text-violet-600' },
  { key: 'board', Icon: Layers, tone: 'text-studio-ink' },
  { key: 'publish', Icon: ChartNoAxesColumn, tone: 'text-studio-ink' },
] as const;

interface StudioValueStripProps {
  id?: string;
}

/** Mục 4 landing: chuyển từ đọc sang sáng tác, 4 trụ cột đúng phạm vi PanelForge (không có công cụ vẽ tay). */
export const StudioValueStrip: React.FC<StudioValueStripProps> = ({ id = 'mo-studio' }) => {
  const { t } = useTranslation('landing');

  return (
    <LandingSection
      id={id}
      tone='paper'
      aria-labelledby={`${id}-title`}
      className='overflow-hidden'
    >
      {/* Tranh mực đen trắng mờ ở hai mép (chỉ màn rộng), fade dần vào giữa để không rối chữ. */}
      {(['left', 'right'] as const).map((side) => (
        <img
          key={side}
          src='/images/landing/journey-ink.webp'
          alt=''
          aria-hidden='true'
          width={648}
          height={809}
          loading='lazy'
          decoding='async'
          className={cn(
            'pointer-events-none absolute inset-y-0 hidden h-full w-[14vw] max-w-60 object-cover opacity-[0.12] grayscale lg:block',
            side === 'left' ? 'left-0 object-left' : 'right-0 object-right',
          )}
          style={{
            maskImage: `linear-gradient(to ${side === 'left' ? 'right' : 'left'}, black 20%, transparent)`,
          }}
        />
      ))}

      <Reveal className='relative'>
        <h2
          id={`${id}-title`}
          className='mx-auto max-w-3xl text-center font-serif text-2xl font-bold leading-snug text-studio-ink lg:text-[1.75rem] [text-wrap:balance]'
        >
          {t('portal.studio.title')}
        </h2>
      </Reveal>

      <ul className='relative mt-10 grid gap-y-8 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-studio-line'>
        {PILLARS.map(({ key, Icon, tone }, i) => (
          <li key={key} className='sm:px-4 lg:px-6 lg:first:pl-0 lg:last:pr-0'>
            <Reveal delay={i * 80}>
              <Icon className={cn('w-6 h-6', tone)} strokeWidth={1.5} aria-hidden='true' />
              <h3 className='mt-3 max-w-[16rem] font-serif text-lg font-bold leading-snug text-studio-ink'>
                {t(`portal.studio.${key}.title`)}
              </h3>
              <p className='mt-2 text-sm leading-relaxed text-studio-ink-muted'>
                {t(`portal.studio.${key}.desc`)}
              </p>
            </Reveal>
          </li>
        ))}
      </ul>
    </LandingSection>
  );
};
