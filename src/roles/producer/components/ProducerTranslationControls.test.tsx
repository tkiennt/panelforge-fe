import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seriesService, type SeriesTranslationConfigDto } from '@/services/series.service';
import { ProducerTranslationQuota } from './ProducerTranslationQuota';
import { SeriesTranslationSettingsPanel } from './SeriesTranslationSettingsPanel';

const config: SeriesTranslationConfigDto = {
  seriesId: 'series-1',
  releaseLanguages: ['vi', 'en'],
  version: 10,
  settings: { strategy: 'Ai', useBibleContext: false, enforceBalloonFit: true },
};

function renderWithQuery(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
}

describe('Producer translation controls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps only strategy, Bible context and balloon fit, and reloads safely after a conflict', async () => {
    const load = vi
      .spyOn(seriesService, 'getTranslationConfig')
      .mockResolvedValueOnce(config)
      .mockResolvedValueOnce({ ...config, version: 11 });
    const write = vi
      .spyOn(seriesService, 'updateTranslationConfig')
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 409 } });
    renderWithQuery(<SeriesTranslationSettingsPanel seriesId='series-1' />);
    const strategy = await screen.findByRole('combobox');
    expect(
      within(strategy)
        .getAllByRole('option')
        .map((o) => o.getAttribute('value')),
    ).toEqual(['Manual', 'Ai']);
    // Spec Q50 (Q6): API, dự phòng, timeout, retries không còn ở Series
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình dịch' }));
    expect(await screen.findByText(/Cấu hình trên máy chủ đã đổi/)).toBeInTheDocument();
    expect(write).toHaveBeenCalledWith(
      'series-1',
      { strategy: 'Ai', useBibleContext: true, enforceBalloonFit: true },
      10,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại cấu hình' }));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('hides AI options when the series translates manually', async () => {
    vi.spyOn(seriesService, 'getTranslationConfig').mockResolvedValueOnce({
      ...config,
      settings: { ...config.settings, strategy: 'Manual' },
    });
    renderWithQuery(<SeriesTranslationSettingsPanel seriesId='series-1' />);
    expect(await screen.findByRole('combobox')).toHaveValue('Manual');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('shows the shared token balance once while listing each provider separately', () => {
    renderWithQuery(
      <ProducerTranslationQuota
        workspaceId='studio-1'
        usage={{
          workspaceId: 'studio-1',
          storage: { used: 0, quota: 0, isUnlimited: true, percentUsed: null },
          aiTokens: null,
          aiEnabled: null,
          images: null,
          translationCharacters: {
            used: 0,
            reserved: 0,
            quota: null,
            remaining: 0,
            exhausted: true,
          },
          translationTokens: { used: 10, reserved: 5, quota: 25, remaining: 10, exhausted: false },
          translationProviderUsage: [
            { provider: 'Gemini', meter: 'TranslationTokens', used: 10, reserved: 0 },
            { provider: 'OpenAI', meter: 'TranslationTokens', used: 0, reserved: 5 },
          ],
        }}
      />,
    );
    expect(screen.getAllByText('Còn 10 / 25')).toHaveLength(1);
    expect(screen.getByText('Gemini · Token')).toBeInTheDocument();
    expect(screen.getByText('OpenAI · Token')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
