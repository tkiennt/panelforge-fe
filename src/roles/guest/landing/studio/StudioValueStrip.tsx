import React from 'react';
import { BookMarked, Check, LayoutGrid, Lock, ScrollText, Store } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { LandingSection, Reveal, SectionLabel } from '../LandingSection';

/** Lưới chấm halftone mờ chỉ ở hai lề, không che nội dung. */
const HALFTONE =
  'radial-gradient(circle, rgba(23,23,23,0.09) 1px, transparent 1.2px) 0 0 / 14px 14px';

type T = (key: string) => string;
const d = (t: T, key: string) => t(`portal.studio.demo.${key}`);

const ScriptDemo: React.FC<{ t: T }> = ({ t }) => (
  <div className='space-y-2'>
    <p className='font-mono text-xs text-stone-500'>{d(t, 'scriptRef')}</p>
    <p className='text-xs italic leading-snug text-stone-600'>{d(t, 'scriptAction')}</p>
    <p className='border-l-2 border-[#171717] pl-2 text-xs leading-snug text-[#171717]'>
      <span className='font-mono font-semibold uppercase'>{d(t, 'scriptSpeaker')}:</span>{' '}
      {d(t, 'scriptLine')}
    </p>
  </div>
);

const BibleDemo: React.FC<{ t: T }> = ({ t }) => (
  <div className='rounded-lg border border-violet-300 bg-violet-50/60 p-2.5'>
    <div className='flex items-center gap-2'>
      <span className='grid size-8 shrink-0 place-items-center rounded-full border border-violet-300 bg-white font-serif text-sm font-bold text-violet-700'>
        A
      </span>
      <div className='min-w-0'>
        <p className='text-xs font-bold text-[#171717]'>{d(t, 'bibleName')}</p>
        <p className='text-xs text-stone-500'>{d(t, 'bibleRole')}</p>
      </div>
    </div>
    <div className='mt-2 flex flex-wrap gap-1'>
      {['bibleTrait1', 'bibleTrait2'].map((k) => (
        <span
          key={k}
          className='rounded-full bg-white px-2 py-0.5 text-xs text-stone-700 ring-1 ring-violet-200'
        >
          {d(t, k)}
        </span>
      ))}
    </div>
    <p className='mt-2 flex items-center gap-1 text-xs font-semibold text-violet-700'>
      <Check className='w-3.5 h-3.5' aria-hidden='true' />
      {d(t, 'bibleCheck')}
    </p>
  </div>
);

/** 0 = chưa làm, 1 = đang làm, 2 = xong; mỗi hàng là một công đoạn, mỗi cột là một trang. */
const BOARD: { stage: string; cells: number[] }[] = [
  { stage: 'sketch', cells: [2, 2, 2] },
  { stage: 'ink', cells: [2, 2, 1] },
  { stage: 'color', cells: [2, 1, 0] },
  { stage: 'letter', cells: [1, 0, 0] },
];
const CELL = ['bg-stone-100', 'bg-blue-100 ring-1 ring-blue-300', 'bg-emerald-500'];

const BoardDemo: React.FC<{ t: T }> = ({ t }) => (
  <div className='grid grid-cols-[auto_repeat(3,1fr)] items-center gap-x-1.5 gap-y-1 text-xs'>
    <span />
    {[1, 2, 3].map((n) => (
      <span key={n} className='text-center font-mono text-stone-500'>
        {d(t, 'page')}
        {n}
      </span>
    ))}
    {BOARD.map(({ stage, cells }) => (
      <React.Fragment key={stage}>
        <span className='pr-1 text-stone-600'>{d(t, stage)}</span>
        {cells.map((state, c) => (
          <span key={c} className={cn('h-3.5 rounded', CELL[state])} />
        ))}
      </React.Fragment>
    ))}
  </div>
);

const PublishDemo: React.FC<{ t: T }> = ({ t }) => (
  <div className='space-y-1.5'>
    <div className='flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 bg-white px-2.5 py-2'>
      <div className='min-w-0'>
        <p className='font-mono text-xs text-stone-500'>{d(t, 'chapter')}</p>
        <p className='truncate text-xs font-semibold text-[#171717]'>{d(t, 'chapterTitle')}</p>
      </div>
      <span className='inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-xs text-amber-800'>
        <Lock className='w-3 h-3' aria-hidden='true' />
        {d(t, 'price')}
      </span>
    </div>
    <div className='flex items-center justify-between text-xs'>
      <span className='inline-flex items-center gap-1 font-semibold text-emerald-700'>
        <Check className='w-3.5 h-3.5' aria-hidden='true' />
        {d(t, 'released')}
      </span>
      <span className='font-mono text-stone-500'>CBZ · PDF</span>
    </div>
  </div>
);

const PILLARS = [
  { key: 'script', Icon: ScrollText, Demo: ScriptDemo, frame: 'border-stone-200/80' },
  { key: 'bible', Icon: BookMarked, Demo: BibleDemo, frame: 'border-violet-200' },
  { key: 'board', Icon: LayoutGrid, Demo: BoardDemo, frame: 'border-stone-200/80' },
  { key: 'publish', Icon: Store, Demo: PublishDemo, frame: 'border-stone-200/80' },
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
      containerClassName='relative'
    >
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-y-0 left-0 hidden w-[12vw] max-w-40 lg:block'
        style={{ background: HALFTONE, maskImage: 'linear-gradient(to right, black, transparent)' }}
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute inset-y-0 right-0 hidden w-[12vw] max-w-40 lg:block'
        style={{ background: HALFTONE, maskImage: 'linear-gradient(to left, black, transparent)' }}
      />

      <Reveal>
        <SectionLabel index='03'>{t('portal.studio.label')}</SectionLabel>
        <h2
          id={`${id}-title`}
          className='mt-3 max-w-3xl font-serif text-3xl font-bold leading-tight text-[#171717] sm:text-4xl [text-wrap:balance]'
        >
          {t('portal.studio.title')}
        </h2>
        <p className='mt-3 max-w-2xl text-base leading-relaxed text-stone-600 [text-wrap:pretty]'>
          {t('portal.studio.subtitle')}
        </p>
      </Reveal>

      <ul className='mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4'>
        {PILLARS.map(({ key, Icon, Demo, frame }, i) => (
          <li key={key}>
            <Reveal delay={i * 80} className='flex h-full flex-col'>
              <figure
                aria-hidden='true'
                className={cn('relative min-h-40 rounded-xl border bg-white p-3 shadow-xs', frame)}
              >
                <span className='absolute right-2 top-2 font-mono text-xs uppercase tracking-wider text-stone-400'>
                  {t('portal.studio.demoTag')}
                </span>
                <div className='pt-4'>
                  <Demo t={t} />
                </div>
              </figure>
              <div className='mt-5 flex items-center gap-2'>
                <Icon
                  className={cn('w-4 h-4', key === 'bible' ? 'text-violet-700' : 'text-[#171717]')}
                  aria-hidden='true'
                />
                <span className='font-mono text-xs text-stone-400'>
                  {String(i + 1).padStart(2, '0')}
                </span>
              </div>
              <h3 className='mt-2 font-serif text-lg font-bold leading-snug text-[#171717]'>
                {t(`portal.studio.${key}.title`)}
              </h3>
              <p className='mt-2 text-sm leading-relaxed text-stone-600'>
                {t(`portal.studio.${key}.desc`)}
              </p>
            </Reveal>
          </li>
        ))}
      </ul>
    </LandingSection>
  );
};
