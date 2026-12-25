import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { ChapterSwitcher } from './ChapterSwitcher';

const sampleChapters = [
  { id: 'c1', chapterNumber: 1, title: 'Đêm mưa đầu tiên', status: 'InProduction' },
  { id: 'c2', chapterNumber: 2, title: 'Phố đèn lồng', status: 'PreProduction' },
  { id: 'c3', chapterNumber: 3, title: 'Ngọn đèn cuối phố', status: 'ChapterApproved' },
  { id: 'c4', chapterNumber: 4, title: 'Bình minh sau mưa', status: 'HandedOffAndPublished' },
];

describe('ChapterSwitcher', () => {
  it('variant="flat" luôn hiện ô tìm bỏ dấu, hiển thị phase dạng chữ không badge, và hỗ trợ ‹ / › / Esc', async () => {
    const onSelect = vi.fn();
    render(
      <I18nProvider>
        <ChapterSwitcher
          variant='flat'
          chapters={sampleChapters}
          selectedId='c1'
          onSelect={onSelect}
        />
      </I18nProvider>,
    );

    const prevBtn = screen.getByTestId('chapter-switcher-prev');
    const nextBtn = screen.getByTestId('chapter-switcher-next');
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    fireEvent.click(nextBtn);
    expect(onSelect).toHaveBeenCalledWith(sampleChapters[1]);

    const trigger = screen.getByTestId('chapter-switcher-trigger');
    expect(trigger).toHaveTextContent('Chương 1 · Đêm mưa đầu tiên');
    fireEvent.click(trigger);

    const search = await screen.findByTestId('chapter-switcher-search');
    expect(search).toBeVisible();

    const opt1 = screen.getByTestId('chapter-switcher-option-c1');
    expect(opt1).toHaveAttribute('aria-selected', 'true');
    expect(opt1).toHaveTextContent('Sản xuất');
    expect(screen.getByTestId('chapter-switcher-option-c2')).toHaveTextContent('Tiền sản xuất');

    fireEvent.change(search, { target: { value: 'dem mua' } });
    expect(screen.getByTestId('chapter-switcher-option-c1')).toBeInTheDocument();
    expect(screen.queryByTestId('chapter-switcher-option-c2')).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('chapter-switcher-option-c3'));
    expect(onSelect).toHaveBeenCalledWith(sampleChapters[2]);

    fireEvent.click(trigger);
    await screen.findByTestId('chapter-switcher-search');
    fireEvent.keyDown(screen.getByTestId('chapter-switcher-menu'), { key: 'Escape' });
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
    });
  });

  it('variant="flat" tìm được trong danh sách 130 chương', async () => {
    const many = Array.from({ length: 130 }, (_, i) => ({
      id: `c-${i + 1}`,
      chapterNumber: i + 1,
      title: `Bí mật số ${i + 1}`,
      status: i < 10 ? 'HandedOffAndPublished' : 'InProduction',
    }));
    const onSelect = vi.fn();
    render(
      <I18nProvider>
        <ChapterSwitcher variant='flat' chapters={many} selectedId='c-12' onSelect={onSelect} />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId('chapter-switcher-trigger'));
    const search = await screen.findByTestId('chapter-switcher-search');
    fireEvent.change(search, { target: { value: '128' } });

    const option128 = screen.getByTestId('chapter-switcher-option-c-128');
    expect(option128).toBeInTheDocument();
    expect(screen.queryByTestId('chapter-switcher-option-c-12')).not.toBeInTheDocument();
    fireEvent.click(option128);
    expect(onSelect).toHaveBeenCalledWith(many[127]);
  });

  it('variant="default" giữ nguyên hành vi ẩn ô tìm khi dưới 8 chương và hiện PhasePill', async () => {
    render(
      <I18nProvider>
        <ChapterSwitcher chapters={sampleChapters} selectedId='c1' onSelect={vi.fn()} />
      </I18nProvider>,
    );

    const trigger = screen.getByTestId('chapter-switcher-trigger');
    expect(trigger).toHaveTextContent('Sản xuất');
    fireEvent.click(trigger);
    expect(screen.queryByTestId('chapter-switcher-search')).not.toBeInTheDocument();
    expect(await screen.findByTestId('chapter-switcher-option-c2')).toBeInTheDocument();
  });
});
