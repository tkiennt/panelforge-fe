import React from 'react';
import { LANDING_SECTION_IDS } from '../sections';

export interface LandingReaderSectionsProps {
  /** Từ khoá ô tìm kiếm trên thanh điều hướng. */
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

/** Stub: thread "Làm phần đọc truyện" thay bằng Hero Spotlight + Catalog xem thử + Drawer chương. */
export const LandingReaderSections: React.FC<LandingReaderSectionsProps> = () => (
  <>
    <section id={LANDING_SECTION_IDS.explore} className='scroll-mt-20 min-h-[40vh]' />
    <div id={LANDING_SECTION_IDS.genres} className='scroll-mt-20' />
  </>
);
