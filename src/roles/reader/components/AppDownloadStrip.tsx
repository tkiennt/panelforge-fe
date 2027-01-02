import React from 'react';
import { Smartphone } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

/** Dải mời tải app di động; chưa có link cửa hàng nên nút để disabled "Sắp ra mắt". */
export const AppDownloadStrip: React.FC = () => {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby='pf-app-strip-title'
      className='flex flex-col gap-4 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between'
    >
      <div className='flex min-w-0 items-start gap-3'>
        <span className='grid size-10 shrink-0 place-items-center rounded-xl bg-studio-accent-soft text-studio-accent-text'>
          <Smartphone className='w-5 h-5' aria-hidden='true' />
        </span>
        <div className='min-w-0'>
          <h2 id='pf-app-strip-title' className='font-serif text-lg font-bold text-studio-ink'>
            {t('workspace.reader.catalog.appStripTitle')}
          </h2>
          <p className='mt-0.5 text-xs text-studio-ink-muted'>
            {t('workspace.reader.catalog.appStripDesc')}
          </p>
        </div>
      </div>
      <button
        type='button'
        disabled
        aria-disabled='true'
        className='inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-studio-line-soft bg-studio-hover px-4 py-2 text-xs font-semibold text-studio-ink-subtle disabled:cursor-not-allowed'
      >
        <Smartphone className='w-3.5 h-3.5' aria-hidden='true' />
        {t('workspace.reader.catalog.appStripSoon')}
      </button>
    </section>
  );
};
