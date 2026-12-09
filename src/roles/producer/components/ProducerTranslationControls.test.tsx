import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { seriesService, type SeriesTranslationConfigDto } from '@/services/series.service';
import { adminService, type WorkspaceAiConfigDto } from '@/services/admin.service';
import { ProducerTranslationQuota } from './ProducerTranslationQuota';
import { SeriesTranslationSettingsPanel } from './SeriesTranslationSettingsPanel';

const config: SeriesTranslationConfigDto = {
  seriesId: 'series-1',
  releaseLanguages: ['vi', 'en'],
  version: 10,
  settings: { strategy: 'Ai', useBibleContext: false },
};

function renderWithQuery(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
}

describe('Producer translation controls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps only strategy and Bible context, and reloads safely after a conflict', async () => {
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
    // Kiên 2026-12-09: bỏ ô "Ép vừa bóng" (chưa từng có logic)
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình dịch' }));
    expect(await screen.findByText(/Cấu hình trên máy chủ đã đổi/)).toBeInTheDocument();
    expect(write).toHaveBeenCalledWith('series-1', { strategy: 'Ai', useBibleContext: true }, 10);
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

  it.each([
    ['missing', null, true, /Admin chưa đặt API cho tuyến Dịch/],
    ['disabled', { id: 'k1', name: 'OpenAI chính' }, false, /Admin đang tắt dịch AI/],
  ] as const)(
    'locks AI translation when the Translation route is %s',
    async (_state, primary, isEnabled, message) => {
      vi.spyOn(seriesService, 'getTranslationConfig').mockResolvedValueOnce({
        ...config,
        settings: { ...config.settings, strategy: 'Manual' },
      });
      vi.spyOn(adminService, 'getProducerWorkspaceAiConfig').mockResolvedValueOnce({
        routes: [
          { capability: 'Translation', primary, fallback: null, fallbackCount24h: 0, isEnabled },
        ],
      } as unknown as WorkspaceAiConfigDto);
      renderWithQuery(
        <SeriesTranslationSettingsPanel seriesId='series-1' workspaceId='studio-1' />,
      );
      expect(await screen.findByText(message)).toBeInTheDocument();
      const ai = within(screen.getByRole('combobox')).getAllByRole(
        'option',
      )[1] as HTMLOptionElement;
      expect(ai.disabled).toBe(true);
      expect(ai).toHaveTextContent('Admin chưa mở');
    },
  );

  it('names the Translation route API when it is ready', async () => {
    vi.spyOn(seriesService, 'getTranslationConfig').mockResolvedValueOnce(config);
    vi.spyOn(adminService, 'getProducerWorkspaceAiConfig').mockResolvedValueOnce({
      routes: [
        {
          capability: 'Translation',
          primary: { id: 'k1', name: 'Gemini dịch' },
          fallback: null,
          fallbackCount24h: 0,
        },
      ],
    } as unknown as WorkspaceAiConfigDto);
    renderWithQuery(<SeriesTranslationSettingsPanel seriesId='series-1' workspaceId='studio-1' />);
    expect(await screen.findByTestId('series-translation-route')).toHaveTextContent('Gemini dịch');
    const ai = within(screen.getByRole('combobox')).getAllByRole('option')[1] as HTMLOptionElement;
    expect(ai.disabled).toBe(false);
  });

  it('shows the shared token balance once while listing each provider separately', () => {
    renderWithQuery(
      <ProducerTranslationQuota
        workspaceId='studio-1'
        usage={{
          workspaceId: 'studio-1',
          storage: { used: 0, quota: 0, isUnlimited: true, percentUsed: null },
          aiTokens: null,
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
