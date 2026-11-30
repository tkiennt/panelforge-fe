import React from 'react';
import { LANDING_SECTION_IDS } from '../sections';

/** Stub: thread "Làm phần Studio và bảng giá" thay bằng khối giá trị Studio + bảng giá + footer. */
export const LandingStudioSections: React.FC = () => (
  <>
    <section id={LANDING_SECTION_IDS.studio} className='scroll-mt-20 min-h-[40vh]' />
    <section id={LANDING_SECTION_IDS.pricing} className='scroll-mt-20' />
  </>
);
