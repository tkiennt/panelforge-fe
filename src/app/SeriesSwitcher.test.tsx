import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { seriesService } from '@/services/series.service';
import { SeriesSwitcher } from './SeriesSwitcher';

vi.mock('@/services/series.service', () => ({
  seriesService: { getMySeries: vi.fn() },
}));

const mySeries = (seriesId: string, title: string, myRole: string) =>
  ({ workspaceId: 'ws', seriesId, title, myRole }) as any;

const Where = () => {
  const loc = useLocation();
  return <div data-testid='location'>{loc.pathname + loc.search}</div>;
};

const renderAt = (url: string) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[url]}>
        <SeriesSwitcher workspaceId='ws' seriesId='se-A' title='Series A' />
        <Routes>
          <Route path='*' element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('SeriesSwitcher (TASK-42.6 #2)', () => {
  it('liệt kê series của tôi trong studio kèm vai, lọc theo studio đang đứng', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValue([
      mySeries('se-A', 'Series A', 'Writer'),
      mySeries('se-B', 'Series B', 'Artist'),
    ]);
    renderAt('/workspaces/ws/series/se-A/bible');

    const optionB = await screen.findByTestId('series-option-se-B');
    expect(optionB).toHaveTextContent('Series B');
    expect(optionB).toHaveTextContent('Họa sĩ');
    expect(screen.getByTestId('series-option-se-A')).toHaveAttribute('aria-current', 'true');
    expect(seriesService.getMySeries).toHaveBeenCalledWith('ws');
    expect(screen.getByTestId('series-switcher-trigger')).toHaveAttribute(
      'popovertarget',
      screen.getByTestId('series-switcher-menu').id,
    );
  });

  it('đổi series giữ trang con khi vai ở series mới có trang đó', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValue([mySeries('se-B', 'B', 'Artist')]);
    renderAt('/workspaces/ws/series/se-A/bible?entry=e1');

    await userEvent.click(await screen.findByTestId('series-option-se-B'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      /^\/workspaces\/ws\/series\/se-B\/bible$/,
    );
  });

  it('vai ở series mới không có trang đó thì về tổng quan series', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValue([mySeries('se-B', 'B', 'Letterer')]);
    renderAt('/workspaces/ws/series/se-A/my-work?view=feedback');

    await userEvent.click(await screen.findByTestId('series-option-se-B'));
    expect(screen.getByTestId('location')).toHaveTextContent(
      /^\/workspaces\/ws\/series\/se-B\/overview$/,
    );
  });

  it('tên series mở tổng quan series', async () => {
    vi.mocked(seriesService.getMySeries).mockResolvedValue([]);
    renderAt('/workspaces/ws/series/se-A/production?chapter=c1');

    await userEvent.click(screen.getByRole('button', { name: /Series A/ }));
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        /^\/workspaces\/ws\/series\/se-A\/overview$/,
      ),
    );
    expect(
      await screen.findByText('Bạn chưa tham gia series nào ở studio này'),
    ).toBeInTheDocument();
  });
});
