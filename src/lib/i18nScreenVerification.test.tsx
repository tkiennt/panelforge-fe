import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider, useTranslation, translate, LanguageSwitcher } from '@/lib/i18n';
import { getApiErrorMessage } from '@/lib/api-error';
import { LandingPageView } from '@/roles/guest/views/LandingPageView';

// Các khối truyện / Studio gọi API; bài này chỉ kiểm tra chữ trên thanh điều hướng.
vi.mock('@/roles/guest/landing/reader/LandingReaderSections', () => ({
  LandingReaderSections: () => null,
}));
vi.mock('@/roles/guest/landing/studio/LandingStudioSections', () => ({
  LandingStudioSections: () => null,
}));

// Mock IntersectionObserver for LandingPageView
class MockIntersectionObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}

beforeEach(() => {
  window.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});

describe('FE i18n VI <-> EN Language Switching Verification', () => {
  describe('1. API Error code to locale mapping (errors namespace)', () => {
    it('maps known backend error codes to English messages in EN mode', () => {
      expect(translate('errors.CONFLICT', undefined, 'en')).toBe(
        'This action does not fit the current state. Reload the page to see the latest state.',
      );
      expect(translate('errors.NOT_FOUND', undefined, 'en')).toBe(
        'The requested resource was not found.',
      );
      expect(translate('errors.FORBIDDEN', undefined, 'en')).toBe(
        "You don't have permission to do this. Ask your studio manager for access.",
      );
      expect(translate('errors.UNAUTHORIZED', undefined, 'en')).toBe(
        'Your session has expired. Sign in again to continue.',
      );
      expect(translate('errors.CHAPTER_READ_ONLY', undefined, 'en')).toBe(
        'This chapter is approved or published, content is read-only.',
      );
      expect(translate('errors.AI_TOKENS_EXHAUSTED', undefined, 'en')).toBe(
        'This studio is out of AI tokens. The Producer can add more, or you can work manually.',
      );
    });

    it('maps known backend error codes to Vietnamese messages in VI mode', () => {
      expect(translate('errors.CONFLICT', undefined, 'vi')).toBe(
        'Thao tác không hợp với trạng thái hiện tại. Tải lại trang để xem trạng thái mới.',
      );
      expect(translate('errors.NOT_FOUND', undefined, 'vi')).toBe(
        'Tài nguyên yêu cầu không tồn tại.',
      );
      expect(translate('errors.FORBIDDEN', undefined, 'vi')).toBe(
        'Bạn chưa có quyền làm việc này. Hỏi người quản lý studio để được cấp quyền.',
      );
    });

    it('translates api-error helper responses according to current locale', () => {
      const errorObj = {
        isAxiosError: true,
        response: {
          data: {
            code: 'FORBIDDEN',
          },
        },
      };

      // Không có câu cụ thể của Backend: dùng câu dịch của mã
      const msgVi = getApiErrorMessage(errorObj);
      expect(msgVi).toBe(
        'Bạn chưa có quyền làm việc này. Hỏi người quản lý studio để được cấp quyền.',
      );
    });
  });

  describe('2. Landing page localization in EN mode', () => {
    it('renders English navigation and Open Studio CTA with no Vietnamese in the header', () => {
      localStorage.setItem('panelforge_lang', 'en');

      const { container } = render(
        <MemoryRouter>
          <I18nProvider>
            <LandingPageView />
          </I18nProvider>
        </MemoryRouter>,
      );

      expect(screen.getAllByRole('button', { name: 'Sign In' })[0]).toBeInTheDocument();
      expect(screen.getByTestId('nav-open-studio')).toHaveTextContent('Open Studio');
      expect(screen.getByRole('link', { name: 'Explore' })).toBeInTheDocument();
      expect(screen.getByLabelText('Search series')).toHaveAttribute(
        'placeholder',
        'Search titles, authors, studios…',
      );
      expect(container.querySelector('#landing-menu-toggle')).toHaveAttribute(
        'aria-label',
        'Open navigation menu',
      );

      const headerText = container.querySelector('header')?.textContent || '';
      const vietnameseRegex =
        /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
      expect(vietnameseRegex.test(headerText)).toBe(false);
    });
  });

  describe('3. Language switcher component interactive toggle', () => {
    const TestConsumer = () => {
      const { lang, t } = useTranslation('landing');
      return (
        <div>
          <LanguageSwitcher />
          <p data-testid='current-lang'>{lang}</p>
          <p data-testid='translated-text'>{t('hero.ctaPrimary', 'Tạo tài khoản')}</p>
        </div>
      );
    };

    it('switches between VI and EN on button click and updates rendered text', () => {
      render(
        <I18nProvider>
          <TestConsumer />
        </I18nProvider>,
      );

      // Initially VI
      expect(screen.getByTestId('current-lang')).toHaveTextContent('vi');
      expect(screen.getByTestId('translated-text')).toHaveTextContent('Tạo tài khoản');

      // Click EN button
      const enBtn = screen.getByTestId('lang-btn-en');
      fireEvent.click(enBtn);

      // Now EN
      expect(screen.getByTestId('current-lang')).toHaveTextContent('en');
      expect(screen.getByTestId('translated-text')).toHaveTextContent('Create Free Account');

      // Click VI button back
      const viBtn = screen.getByTestId('lang-btn-vi');
      fireEvent.click(viBtn);
      expect(screen.getByTestId('current-lang')).toHaveTextContent('vi');
      expect(screen.getByTestId('translated-text')).toHaveTextContent('Tạo tài khoản');
    });
  });

  describe('4. Review, Pipeline, and Bible namespaces translation completeness', () => {
    it('provides proper English translations for Review namespace', () => {
      expect(translate('review.sidebar.changeRequests', undefined, 'en')).toBe('Change Requests');
      expect(translate('review.sidebar.consistency', undefined, 'en')).toBe('Consistency');
      expect(translate('review.sidebar.visualReport', undefined, 'en')).toBe('Visual Report');
      expect(translate('review.diff.sideBySide', undefined, 'en')).toBe('Side-by-side');
      expect(translate('review.diff.slider', undefined, 'en')).toBe('Split Slider');
      expect(translate('review.diff.onionSkin', undefined, 'en')).toBe('Onion Skin');
      expect(translate('review.chapterReview.stepper.editor', undefined, 'en')).toBe(
        'Editor Review',
      );
      expect(translate('review.chapterReview.stepper.producer', undefined, 'en')).toBe(
        'Producer Review',
      );
      expect(translate('review.chapterReview.stepper.publisher', undefined, 'en')).toBe(
        'Publisher Release',
      );
    });

    it('provides proper English translations for Pipeline namespace', () => {
      expect(translate('pipeline.stages.script', undefined, 'en')).toBe('Script');
      expect(translate('pipeline.stages.pencil', undefined, 'en')).toBe('Pencil');
      expect(translate('pipeline.stages.color', undefined, 'en')).toBe('Color');
      expect(translate('pipeline.stages.lettering', undefined, 'en')).toBe('Lettering');
      expect(translate('pipeline.board.clearFilters', undefined, 'en')).toBe('Clear filters');
      expect(translate('pipeline.board.overdueOnly', undefined, 'en')).toBe('Overdue only');
      expect(translate('pipeline.modal.disabled', undefined, 'en')).toBe('Disabled');
      expect(translate('pipeline.modal.enableStage', undefined, 'en')).toBe('Enable this stage');
    });

    it('provides proper English translations for Bible namespace', () => {
      expect(translate('bible.categories.all', undefined, 'en')).toBe('All');
      expect(translate('bible.categories.character', undefined, 'en')).toBe('Character');
      expect(translate('bible.categories.location', undefined, 'en')).toBe('Location & Setting');
      expect(translate('bible.canonLock.badge', undefined, 'en')).toBe('Canon locked');
      expect(translate('bible.canonLock.lockAction', undefined, 'en')).toBe('Lock Canon');
      expect(translate('bible.fields.name', undefined, 'en')).toBe('Name');
      expect(translate('bible.fields.visualDescription', undefined, 'en')).toBe(
        'Visual Description',
      );
    });
  });
});
