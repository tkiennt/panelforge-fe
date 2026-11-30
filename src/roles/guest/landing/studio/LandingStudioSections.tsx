import React from 'react';
import { useLandingGate } from '../LandingGate';
import { LANDING_SECTION_IDS, scrollToLandingSection } from '../sections';
import { StudioValueStrip } from './StudioValueStrip';
import { StudioPricingSection } from './StudioPricingSection';
import { LandingFooter } from './LandingFooter';

/** Mục 4–6 landing: giá trị Studio, bảng giá gói Studio, footer. */
export const LandingStudioSections: React.FC = () => {
  const { requireAuth, openAuth } = useLandingGate();

  return (
    <>
      <StudioValueStrip id={LANDING_SECTION_IDS.studio} />
      <StudioPricingSection
        id={LANDING_SECTION_IDS.pricing}
        onBuyPlan={(planId) => requireAuth({ type: 'BUY_STUDIO_PLAN', planId })}
        onStartReading={() => scrollToLandingSection(LANDING_SECTION_IDS.catalog)}
      />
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
