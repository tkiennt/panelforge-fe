import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { adminService, type AdminTranslationProviderDto } from '@/services/admin.service';
import { AdminTranslationProviders } from './AdminTranslationProviders';

afterEach(() => vi.restoreAllMocks());

it('updates provider state and tests with server credentials without rendering a key input', async () => {
  const row: AdminTranslationProviderDto = {
    provider: 'Azure',
    enabled: false,
    available: false,
    secretConfigured: true,
    meter: 'TranslationCharacters',
  };
  const active = { ...row, enabled: true, available: true };
  vi.spyOn(adminService, 'getTranslationProviders')
    .mockResolvedValueOnce([row])
    .mockResolvedValueOnce([active]);
  const toggle = vi
    .spyOn(adminService, 'setTranslationProviderEnabled')
    .mockResolvedValueOnce(active);
  const test = vi.spyOn(adminService, 'testTranslationProvider').mockResolvedValueOnce({
    provider: 'Azure',
    configured: true,
    healthy: true,
    latencyMs: 12,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AdminTranslationProviders />
    </QueryClientProvider>,
  );

  fireEvent.click(await screen.findByRole('button', { name: 'Bật' }));
  expect(await screen.findByRole('button', { name: 'Tắt' })).toBeInTheDocument();
  expect(toggle).toHaveBeenCalledWith('Azure', true);
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
  expect(await screen.findByText(/Dịch mẫu thành công · 12 ms/)).toBeInTheDocument();
  expect(test).toHaveBeenCalledWith('Azure');
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
