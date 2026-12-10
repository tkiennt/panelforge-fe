import React, { useEffect, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import { LandingGateProvider, type AuthSuccessHandler } from '../landing/LandingGate';
import { LandingNav } from '../landing/LandingNav';
import { LANDING_SECTION_IDS } from '../landing/sections';
import { LandingReaderSections } from '../landing/reader/LandingReaderSections';
import { LandingStudioSections } from '../landing/studio/LandingStudioSections';
import type { LandingGenre } from '../landing/reader/landingSeries';

interface LandingPageViewProps {
  /** `redirect`: trang nối tiếp việc khách đang làm dở (mở khóa chương, mua gói Studio). */
  onLoginSuccess?: AuthSuccessHandler;
  onRegisterSuccess?: AuthSuccessHandler;
  isAuthenticated?: boolean;
}

/**
 * Trang chủ `/`: cổng đọc truyện cho khách (đọc thử không cần đăng nhập) kèm lối mở Studio và bảng giá.
 * Mọi việc cần tài khoản (mở khóa chương, mua gói) đi qua `useLandingGate().requireAuth`.
 */
export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onLoginSuccess,
  onRegisterSuccess,
  isAuthenticated = false,
}) => {
  const { t } = useTranslation('landing');
  const [searchQuery, setSearchQuery] = useState('');
  // Thể loại chọn từ menu trên nav; nối vào danh mục khi phần đọc truyện nhận prop selectedGenre.
  const [genre, setGenre] = useState<LandingGenre | ''>('');

  useEffect(() => {
    const previousTitle = document.title;
    document.title = t('pageTitle');
    const metaDesc = document.querySelector('meta[name="description"]');
    const previousDesc = metaDesc?.getAttribute('content') ?? null;
    metaDesc?.setAttribute('content', t('pageMetaDesc'));
    return () => {
      document.title = previousTitle;
      if (metaDesc && previousDesc) metaDesc.setAttribute('content', previousDesc);
    };
  }, [t]);

  return (
    <LandingGateProvider
      isAuthenticated={isAuthenticated}
      onLoginSuccess={onLoginSuccess}
      onRegisterSuccess={onRegisterSuccess}
    >
      <div
        id={LANDING_SECTION_IDS.top}
        className='min-h-screen bg-studio-paper-warm font-sans text-studio-ink antialiased'
      >
        <LandingNav searchQuery={searchQuery} onSearch={setSearchQuery} onSelectGenre={setGenre} />
        <main>
          <LandingReaderSections
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedGenre={genre}
            onGenreChange={setGenre}
          />
          <LandingStudioSections />
        </main>
      </div>
    </LandingGateProvider>
  );
};
