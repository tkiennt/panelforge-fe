import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { StartChoiceView } from './StartChoiceView';

const Where = () => <p data-testid='where'>{useLocation().pathname}</p>;

const renderStart = (onStartWriting = vi.fn().mockResolvedValue(undefined)) => {
  render(
    <MemoryRouter initialEntries={['/start']}>
      <Routes>
        <Route path='/start' element={<StartChoiceView onStartWriting={onStartWriting} />} />
        <Route path='*' element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return onStartWriting;
};

describe('StartChoiceView (plan 40 A+, COL-20)', () => {
  it('có đúng ba lối, chỉ Viết truyện ngay là nút chính', () => {
    renderStart();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Viết truyện ngay',
      'Đọc truyện',
      'Mở Studio',
    ]);
    const primary = screen.getByRole('button', { name: 'Viết truyện ngay' });
    expect(primary).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('button', { name: 'Đọc truyện' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
    expect(screen.getByRole('link', { name: 'Xem lời mời' })).toHaveAttribute(
      'href',
      '/catalog/notifications',
    );
  });

  it('Viết truyện ngay gọi onStartWriting', async () => {
    const onStartWriting = renderStart();
    await userEvent.click(screen.getByRole('button', { name: 'Viết truyện ngay' }));
    expect(onStartWriting).toHaveBeenCalledOnce();
  });

  it('Đọc truyện mở /catalog', async () => {
    renderStart();
    await userEvent.click(screen.getByRole('button', { name: 'Đọc truyện' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog');
  });

  it('Mở Studio mở /catalog/pricing', async () => {
    renderStart();
    await userEvent.click(screen.getByRole('button', { name: 'Xem các gói' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/catalog/pricing');
  });
});
