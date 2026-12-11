import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import type { SeriesReviewStatsDto } from '@/types/pipeline';
import { ReviewInsights } from './ReviewInsights';

const stats: SeriesReviewStatsDto = {
  seriesId: 'ser-1',
  generatedAt: '2026-12-10T00:00:00Z',
  chapters: [],
  decisions: [],
  quality: {
    firstPass: 8,
    firstDecisions: 10,
    underDay: 3,
    oneToThree: 0,
    threeToSeven: 0,
    sevenPlus: 0,
    unknownAge: 0,
  },
  schedule: {
    onTime: 4,
    late: 1,
    overdue: 0,
    upcoming: 2,
  },
};

describe('ReviewInsights', () => {
  it('renders Vietnamese labels from i18n for review queue age and under-24h bucket', () => {
    render(
      <I18nProvider>
        <ReviewInsights stats={stats} />
      </I18nProvider>,
    );

    expect(screen.getByText('Thời gian chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText('Dưới 24 giờ')).toBeInTheDocument();
    expect(screen.getByText('Lịch phát hành')).toBeInTheDocument();
    expect(screen.getByText('Đúng hạn')).toBeInTheDocument();
  });
});
