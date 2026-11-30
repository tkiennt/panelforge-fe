import React from 'react';
import { useLandingGate } from '../LandingGate';
import { ArrowRight, BookOpen } from 'lucide-react';
import { Button } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';
import { LandingSection, Reveal } from '../LandingSection';
import { LANDING_SECTION_IDS, scrollToLandingSection } from '../sections';
import { StudioValueStrip } from './StudioValueStrip';
import { StudioPricingSection } from './StudioPricingSection';
import { LandingFooter } from './LandingFooter';

/** Mục 4–6 landing: giá trị Studio, bảng giá gói Studio, footer. */
export const LandingStudioSections: React.FC = () => {
  const { requireAuth, openAuth } = useLandingGate();
  const { t } = useTranslation('landing');

  return (
    <>
      <StudioValueStrip id={LANDING_SECTION_IDS.studio} />
      <StudioPricingSection
        id={LANDING_SECTION_IDS.pricing}
        onBuyPlan={(planId) => requireAuth({ type: 'BUY_STUDIO_PLAN', planId })}
        onStartReading={() => scrollToLandingSection(LANDING_SECTION_IDS.catalog)}
      />
      <LandingSection tone='gray' aria-labelledby='landing-cta-title'>
        <Reveal className='flex flex-col gap-6 md:flex-row md:items-center md:justify-between'>
          <div className='max-w-xl'>
            <h2
              id='landing-cta-title'
              className='font-serif text-2xl font-bold leading-snug text-[#171717] sm:text-3xl [text-wrap:balance]'
            >
              {t('portal.cta.title')}
            </h2>
            <p className='mt-2 text-sm leading-relaxed text-stone-600'>
              {t('portal.cta.subtitle')}
            </p>
          </div>
          <div className='flex flex-col gap-3 sm:flex-row'>
            <Button
              variant='secondary'
              leadingIcon={<BookOpen className='w-4 h-4' />}
              onClick={() => scrollToLandingSection(LANDING_SECTION_IDS.catalog)}
            >
              {t('portal.cta.read')}
            </Button>
            <Button
              variant='primary'
              trailingIcon={<ArrowRight className='w-4 h-4' />}
              onClick={() => requireAuth({ type: 'OPEN_STUDIO' })}
            >
              {t('portal.cta.studio')}
            </Button>
          </div>
        </Reveal>
      </LandingSection>
      <LandingFooter
        readLinks={[
          { key: 'explore', target: LANDING_SECTION_IDS.catalog },
          { key: 'genres', target: LANDING_SECTION_IDS.genres },
        ]}
        studioLinks={[
          { key: 'openStudio', target: LANDING_SECTION_IDS.studio },
          { key: 'pricing', target: LANDING_SECTION_IDS.pricing },
        ]}
        onNavigate={scrollToLandingSection}
        onLogin={() => openAuth('login')}
        onRegister={() => openAuth('register')}
      />
    </>
  );
};
