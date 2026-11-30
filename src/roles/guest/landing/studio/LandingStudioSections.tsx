import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { useLandingGate } from '../LandingGate';
import { LANDING_CONTAINER } from '../LandingSection';
import { LANDING_SECTION_IDS, scrollToLandingSection } from '../sections';
import { StudioValueStrip } from './StudioValueStrip';
import { StudioPricingSection } from './StudioPricingSection';
import { LandingFooter } from './LandingFooter';

/** Mục 4–6 landing: giá trị Studio, bảng giá gói Studio, dải kêu gọi, footer. */
export const LandingStudioSections: React.FC = () => {
  const { requireAuth, openAuth } = useLandingGate();
  const { t } = useTranslation('landing');

  return (
    <>
      <StudioValueStrip id={LANDING_SECTION_IDS.studio} />
      <StudioPricingSection
        id={LANDING_SECTION_IDS.pricing}
        onBuyPlan={(planId) => requireAuth({ type: 'BUY_STUDIO_PLAN', planId })}
        onRegister={() => openAuth('register')}
        onOpenStudio={() => requireAuth({ type: 'OPEN_STUDIO' })}
      />
      <section
        aria-label={t('portal.cta.title')}
        className='border-t border-studio-line-soft bg-studio-paper'
      >
        <div
          className={`${LANDING_CONTAINER} flex flex-col gap-4 py-6 sm:flex-row sm:items-center sm:justify-between`}
        >
          <p className='font-serif text-lg font-bold text-studio-ink'>{t('portal.cta.title')}</p>
          <div className='flex flex-wrap gap-3'>
            <Button
              variant='secondary'
              onClick={() => scrollToLandingSection(LANDING_SECTION_IDS.catalog)}
            >
              {t('portal.cta.read')}
            </Button>
            <Button
              variant='primary'
              trailingIcon={<ChevronRight className='w-4 h-4' />}
              onClick={() => requireAuth({ type: 'OPEN_STUDIO' })}
            >
              {t('portal.cta.studio')}
            </Button>
          </div>
        </div>
      </section>
      <LandingFooter
        onNavigate={scrollToLandingSection}
        groups={[
          {
            key: 'groupExplore',
            links: [
              { key: 'featured', target: LANDING_SECTION_IDS.top },
              { key: 'genres', target: LANDING_SECTION_IDS.genres },
              { key: 'previews', target: LANDING_SECTION_IDS.catalog },
            ],
          },
          {
            key: 'groupStudio',
            links: [
              { key: 'aboutStudio', target: LANDING_SECTION_IDS.studio },
              { key: 'login', onClick: () => openAuth('login') },
              { key: 'register', onClick: () => openAuth('register') },
            ],
          },
          {
            key: 'groupPricing',
            links: [
              { key: 'plans', target: LANDING_SECTION_IDS.pricing },
              { key: 'compare', target: `${LANDING_SECTION_IDS.pricing}-so-sanh` },
            ],
          },
          {
            key: 'groupTerms',
            links: [{ key: 'terms', to: '/terms' }],
          },
        ]}
      />
    </>
  );
};
