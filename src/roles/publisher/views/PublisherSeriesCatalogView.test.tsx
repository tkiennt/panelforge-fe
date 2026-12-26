import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { publisherService } from '@/services/publisher.service';
import { PublisherSeriesCatalogView } from './PublisherSeriesCatalogView';

vi.mock('@/services/publisher.service', () => ({
  publisherService: { getChapters: vi.fn(), getSeries: vi.fn() },
}));

it('keeps the studio empty release state available when the catalog fails and retries only the catalog', async () => {
  vi.mocked(publisherService.getChapters).mockResolvedValue({
    items: [],
    totalCount: 0,
    pageIndex: 1,
    pageSize: 8,
    totalPages: 0,
  });
  vi.mocked(publisherService.getSeries)
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce([]);

  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={['/workspaces/w1']}>
        <Routes>
          <Route path='/workspaces/:workspaceId' element={<PublisherSeriesCatalogView />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

  const error = await screen.findByTestId('publisher-catalog-error');
  expect(screen.queryByTestId('publisher-catalog-empty')).not.toBeInTheDocument();
  const queue = screen.getByTestId('publisher-studio-release-queue');
  expect(
    await within(queue).findByText(/Không có chương chờ phát hành|No chapters awaiting release/),
  ).toBeInTheDocument();
  expect(within(queue).queryByTestId('panel-count')).not.toBeInTheDocument();

  fireEvent.click(within(error).getByRole('button', { name: /Thử lại|Retry/ }));
  expect(await screen.findByTestId('publisher-catalog-empty')).toBeInTheDocument();
  expect(screen.queryByTestId('publisher-catalog-error')).not.toBeInTheDocument();
  expect(publisherService.getSeries).toHaveBeenCalledTimes(2);
  expect(publisherService.getSeries).toHaveBeenLastCalledWith(
    expect.objectContaining({ workspaceId: 'w1' }),
  );
  expect(publisherService.getChapters).toHaveBeenCalledOnce();
});
