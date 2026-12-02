import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguagesTab } from './LanguagesTab';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/shared/features/language-edition/ChapterLanguageEditions', () => ({
  ChapterLanguageEditions: (props: any) => (
    <div data-testid='chapter-language-editions' data-is-producer={String(props.isProducer)}>
      <span>Bản dịch đa ngôn ngữ</span>
      {props.isProducer && <button type='button'>Nghiệm thu</button>}
    </div>
  ),
}));

describe('LanguagesTab (P17/P18)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseChapterInfo: ProducerChapterInfo = {
    chapter: {
      id: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      title: 'Khởi đầu mới',
      status: 'PreProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      scenesCount: 2,
      pagesCount: 16,
      targetReleaseDate: '2026-12-10T00:00:00Z',
    },
    phase: 'preProduction',
    locked: false,
    prog: [20, 0, 0],
    pageCount: 16,
    targetReleaseDate: '2026-12-10T00:00:00Z',
  };

  const renderComponent = (props: Partial<React.ComponentProps<typeof LanguagesTab>> = {}) => {
    return render(
      <MemoryRouter>
        <LanguagesTab
          chapterInfo={baseChapterInfo}
          workspaceId='ws-1'
          seriesId='series-1'
          originalLanguage='vi'
          releaseLanguages={['vi', 'en', 'ja']}
          onSelectLang={vi.fn()}
          onNavigateTab={vi.fn()}
          {...props}
        />
      </MemoryRouter>,
    );
  };

  it('Tiền SX vẫn mở được ấn bản (TRN: Producer mở và giao từ đầu)', () => {
    renderComponent({ chapterInfo: { ...baseChapterInfo, phase: 'preProduction' } });

    expect(screen.getByTestId('chapter-language-editions')).toBeInTheDocument();
  });

  it('Chương lưu trữ không mở được bản dịch, bấm Xem tiến độ về tab pre', () => {
    const onNavigateTab = vi.fn();
    renderComponent({
      chapterInfo: {
        ...baseChapterInfo,
        chapter: { ...baseChapterInfo.chapter, status: 'Archived' },
      },
      onNavigateTab,
    });

    expect(screen.getByText(/Chương 1 đã lưu trữ, không mở được bản dịch\./i)).toBeInTheDocument();

    const viewProgressBtn = screen.getByRole('button', { name: /Xem tiến độ/i });
    fireEvent.click(viewProgressBtn);

    expect(onNavigateTab).toHaveBeenCalledWith('pre');
  });

  it.each(['production', 'postProduction'] as const)(
    'hiện ấn bản khi chương đang sản xuất, kể cả khi giao diện ở giai đoạn %s',
    (phase) => {
      renderComponent({
        chapterInfo: {
          ...baseChapterInfo,
          chapter: { ...baseChapterInfo.chapter, status: 'InProduction', pagesCount: 1 },
          phase,
          pageCount: 1,
        },
      });

      expect(screen.getByTestId('chapter-language-editions')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Xem tiến độ/i })).not.toBeInTheDocument();
    },
  );

  it('đang tải chi tiết series không báo “một ngôn ngữ”', () => {
    renderComponent({
      isSeriesLoading: true,
      releaseLanguages: [], // Dù rỗng khi đang fetch
    });

    expect(screen.getByText(/Đang tải thông tin ngôn ngữ…/i)).toBeInTheDocument();
    expect(screen.queryByText(/Series chỉ phát hành một ngôn ngữ\./i)).not.toBeInTheDocument();
  });

  it('lỗi chi tiết series không báo “một ngôn ngữ” và có nút thử lại', () => {
    const onRetrySeries = vi.fn();
    renderComponent({
      isSeriesError: true,
      releaseLanguages: [],
      onRetrySeries,
    });

    expect(screen.getByText(/Không thể tải thông tin ngôn ngữ của series\./i)).toBeInTheDocument();
    expect(screen.queryByText(/Series chỉ phát hành một ngôn ngữ\./i)).not.toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /Thử lại/i });
    fireEvent.click(retryBtn);
    expect(onRetrySeries).toHaveBeenCalledTimes(1);
  });

  it('series một ngôn ngữ khi không lỗi và không tải: hiện hướng dẫn + nút sang Cài đặt series (P10)', () => {
    renderComponent({
      originalLanguage: 'vi',
      releaseLanguages: ['vi'], // Chỉ có tiếng Việt trùng ngôn ngữ gốc
    });

    expect(screen.getByText(/Series chỉ phát hành một ngôn ngữ\./i)).toBeInTheDocument();
    expect(
      screen.getByText(
        /Cần thêm ngôn ngữ phát hành trong phần Cài đặt Series để bật tính năng dịch đa ngôn ngữ\./i,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thêm ngôn ngữ phát hành/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/workspaces/ws-1/series/series-1/settings');
  });

  it('đã chốt: dùng ChapterLanguageEditions với isProducer=true, không có nút phát hành của Publisher', () => {
    renderComponent({
      chapterInfo: {
        ...baseChapterInfo,
        chapter: { ...baseChapterInfo.chapter, status: 'ChapterApproved' },
        phase: 'postProduction',
        locked: true,
      },
    });

    const editions = screen.getByTestId('chapter-language-editions');
    expect(editions).toBeInTheDocument();
    expect(editions).toHaveAttribute('data-is-producer', 'true');

    // Không có nút phát hành của Publisher
    expect(
      screen.queryByRole('button', { name: /^Phát hành$|^Publish$|^Publish edition$/i }),
    ).not.toBeInTheDocument();
  });

  it('nằm trong Phân công: series một ngôn ngữ hoặc chương lưu trữ không hiện gì', () => {
    const { container, rerender } = renderComponent({ embedded: true, releaseLanguages: ['vi'] });
    expect(container).toBeEmptyDOMElement();

    rerender(
      <MemoryRouter>
        <LanguagesTab
          embedded
          chapterInfo={{
            ...baseChapterInfo,
            chapter: { ...baseChapterInfo.chapter, status: 'Archived' },
          }}
          workspaceId='ws-1'
          seriesId='series-1'
          releaseLanguages={['vi', 'en']}
          onSelectLang={vi.fn()}
          onNavigateTab={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('nằm trong Phân công: series nhiều ngôn ngữ hiện ấn bản dịch', () => {
    renderComponent({ embedded: true });
    expect(screen.getByTestId('chapter-language-editions')).toBeInTheDocument();
  });
});
