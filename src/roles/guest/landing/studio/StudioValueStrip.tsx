import React from 'react';
import { BookMarked, LayoutGrid, ScrollText, Store } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

const PILLARS = [
  { key: 'script', Icon: ScrollText, tone: 'bg-stone-100 text-[#171717]' },
  { key: 'bible', Icon: BookMarked, tone: 'bg-violet-50 text-violet-700' },
  { key: 'board', Icon: LayoutGrid, tone: 'bg-stone-100 text-[#171717]' },
  { key: 'publish', Icon: Store, tone: 'bg-orange-50 text-[#EA580C]' },
] as const;

/** Lưới chấm halftone mờ chỉ ở hai lề, không che nội dung. */
const HALFTONE =
  'radial-gradient(circle, rgba(23,23,23,0.09) 1px, transparent 1.2px) 0 0 / 14px 14px';

interface StudioValueStripProps {
  id?: string;
}

/** Mục 4 landing: chuyển từ đọc sang sáng tác, 4 trụ cột đúng phạm vi PanelForge (không có công cụ vẽ tay). */
export const StudioValueStrip: React.FC<StudioValueStripProps> = ({ id = 'mo-studio' }) => {
  const { t } = useTranslation('landing');

  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className='relative scroll-mt-20 overflow-hidden border-y border-stone-200/80 bg-[#FAF8F5]'
    >
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-y-0 left-0 hidden w-[12vw] max-w-40 lg:block'
        style={{
          background: HALFTONE,
          maskImage: 'linear-gradient(to right, black, transparent)',
        }}
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-y-0 right-0 hidden w-[12vw] max-w-40 lg:block'
        style={{
          background: HALFTONE,
          maskImage: 'linear-gradient(to left, black, transparent)',
        }}
      />

      <div className='relative mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20'>
        <p className='font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[#EA580C]'>
          {t('portal.studio.eyebrow')}
        </p>
        <h2
          id={`${id}-title`}
          className='mt-3 max-w-3xl font-serif text-3xl font-bold leading-tight text-[#171717] sm:text-4xl [text-wrap:balance]'
        >
          {t('portal.studio.title')}
        </h2>
        <p className='mt-3 max-w-2xl text-base leading-relaxed text-stone-600 [text-wrap:pretty]'>
          {t('portal.studio.subtitle')}
        </p>

        <ul className='mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4'>
          {PILLARS.map(({ key, Icon, tone }, i) => (
            <li key={key} className='border-t border-stone-300/70 pt-5'>
              <div className='flex items-center gap-3'>
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', tone)}>
                  <Icon className='w-4 h-4' aria-hidden='true' />
                </span>
                <span className='font-mono text-xs text-stone-400'>
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>
              <h3 className='mt-4 font-serif text-lg font-bold leading-snug text-[#171717]'>
                {t(`portal.studio.${key}.title`)}
              </h3>
              <p className='mt-2 text-sm leading-relaxed text-stone-600'>
                {t(`portal.studio.${key}.desc`)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
