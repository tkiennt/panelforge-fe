import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  aiImageDraftsService,
  AiImageApiError,
  type AiImageUsageDto,
} from '@/services/aiImageDrafts.service';
import { AiImageUsagePanel } from './AiImageUsagePanel';

const MOCK_USAGE: AiImageUsageDto = {
  from: '2026-12-01T00:00:00Z',
  to: '2026-12-03T23:59:59Z',
  requested: 25,
  generated: 20,
  used: 12,
  discarded: 5,
  failed: 3,
  pending: 0,
  regenerations: 4,
  thumbnailsGenerated: 6,
  useRate: 0.6,
  avgSeconds: 4.2,
  p95Seconds: 9.8,
  returnedAiSubmissions: 2,
  usersReusingAcrossChapters: 3,
  estimatedCostUsd: 1.45,
  bySeries: [
    { key: 'ser-1', generated: 20, used: 12, discarded: 5, failed: 3, estimatedCostUsd: 1.45 },
  ],
  byUser: [{ key: 'u-1', generated: 14, used: 9, discarded: 3, failed: 2, estimatedCostUsd: 0.98 }],
  byTool: [
    { key: 'LineArt', generated: 12, used: 8, discarded: 2, failed: 2, estimatedCostUsd: 0.85 },
  ],
};

describe('AiImageUsagePanel (TASK-425.20)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders KPIs and breakdowns without an image quota for workspace scope', async () => {
    const spy = vi.spyOn(aiImageDraftsService, 'getWorkspaceUsage').mockResolvedValue(MOCK_USAGE);

    render(
      <AiImageUsagePanel
        scope='workspace'
        workspaceId='ws-1'
        nameById={{ 'u-1': 'Họa sĩ A' }}
        seriesNameById={{ 'ser-1': 'Kỵ Sĩ Mưa' }}
      />,
    );

    expect(await screen.findByTestId('ai-usage-estimated-cost')).toHaveTextContent('$1.45');
    expect(screen.getByTestId('ai-usage-by-series')).toHaveTextContent('Kỵ Sĩ Mưa');
    expect(screen.getByTestId('ai-usage-by-user')).toHaveTextContent('Họa sĩ A');
    expect(screen.getByTestId('ai-usage-by-tool')).toBeInTheDocument();

    // Lọc lại theo khoảng ngày
    fireEvent.change(screen.getByTestId('ai-usage-from-input'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.change(screen.getByTestId('ai-usage-to-input'), {
      target: { value: '2026-12-03' },
    });
    fireEvent.click(screen.getByTestId('ai-usage-apply-btn'));

    await waitFor(() =>
      expect(spy).toHaveBeenLastCalledWith('ws-1', {
        from: new Date('2026-12-01T00:00:00').toISOString(),
        // Gồm trọn ngày 3/12: gửi đầu ngày 4/12
        to: new Date('2026-12-04T00:00:00').toISOString(),
      }),
    );
  });

  it('says the price is unknown instead of showing $0', async () => {
    vi.spyOn(aiImageDraftsService, 'getSeriesUsage').mockResolvedValue({
      ...MOCK_USAGE,
      estimatedCostUsd: null,
      byTool: [{ ...MOCK_USAGE.byTool[0], estimatedCostUsd: null }],
    });

    render(<AiImageUsagePanel scope='series' seriesId='ser-1' />);

    expect(await screen.findByTestId('ai-usage-estimated-cost')).toHaveTextContent('Chưa có giá');
    expect(screen.getByTestId('ai-usage-by-tool')).not.toHaveTextContent('USD');
  });

  it('hides cleanly when API returns 403 Forbidden (BR-07/BR-23)', async () => {
    vi.spyOn(aiImageDraftsService, 'getSeriesUsage').mockRejectedValue(
      new AiImageApiError('Forbidden', 'FORBIDDEN', 403),
    );

    const { container } = render(<AiImageUsagePanel scope='series' seriesId='ser-1' />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('displays deviationRate percentage when present and fallback text when null (TASK-425.38 / BE 425.36)', async () => {
    vi.spyOn(aiImageDraftsService, 'getSeriesUsage').mockResolvedValueOnce({
      ...MOCK_USAGE,
      aiTransformUsed: 10,
      deviatesFromPreviousStage: 3,
      deviationRate: 0.3,
    });

    const { rerender } = render(<AiImageUsagePanel scope='series' seriesId='ser-1' />);
    expect(await screen.findByTestId('ai-usage-deviation-rate')).toHaveTextContent('30%');
    expect(screen.getByTestId('ai-usage-deviation-metric')).toHaveTextContent('3/10');

    vi.spyOn(aiImageDraftsService, 'getSeriesUsage').mockResolvedValueOnce({
      ...MOCK_USAGE,
      aiTransformUsed: 0,
      deviatesFromPreviousStage: 0,
      deviationRate: null,
    });
    rerender(<AiImageUsagePanel scope='series' seriesId='ser-2' />);
    expect(await screen.findByTestId('ai-usage-deviation-rate')).toHaveTextContent(
      'Chưa có số liệu',
    );
  });
});
