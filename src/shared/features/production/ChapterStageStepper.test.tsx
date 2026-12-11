import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import {
  ChapterStageStepper,
  buildChapterStageSteps,
  stageLabel,
  type StepperStage,
} from './ChapterStageStepper';
import type { StageTaskDto } from '@/types';

describe('ChapterStageStepper (L04)', () => {
  it.each([
    ['vi', 'Đi nét', 'Đặt chữ (song song)'],
    ['en', 'Ink', 'Lettering (parallel)'],
  ])('localizes stages in %s and preserves studio-defined names', (lang, ink, lettering) => {
    localStorage.setItem('panelforge_lang', lang);
    try {
      render(
        <I18nProvider>
          <ChapterStageStepper
            phase='production'
            isScriptFrozen
            stages={[
              { id: 'ink', name: 'Đi nét mực (Ink)' },
              { id: 'letter', name: 'Letter', isParallel: true },
              { id: 'custom', name: 'Ink (special edition)' },
            ]}
            gateStageId='ink'
            tasks={[]}
          />
        </I18nProvider>,
      );
      expect(screen.getByText(ink)).toBeInTheDocument();
      expect(screen.getByText(lettering)).toBeInTheDocument();
      expect(screen.getByText('Ink (special edition)')).toBeInTheDocument();
    } finally {
      localStorage.removeItem('panelforge_lang');
    }
  });

  const dummyStages: StepperStage[] = [
    { id: 'st-sketch', name: 'Phác thảo' },
    { id: 'st-ink', name: 'Nét & Màu' },
    { id: 'st-letter', name: 'Đặt chữ', isParallel: true },
  ];

  it('bước hiện tại có aria-current="step"', () => {
    // phase 'production', tasks rỗng -> bước Phác thảo là current
    render(
      <ChapterStageStepper
        phase='production'
        isScriptFrozen={true}
        stages={dummyStages}
        gateStageId='st-sketch'
        tasks={[]}
      />,
    );

    const currentStep = screen.getByRole('listitem', { current: 'step' });
    expect(currentStep).toBeInTheDocument();
    expect(currentStep).toHaveTextContent('Phác thảo');
  });

  it('bước Chữ ghi "(song song)" khi isParallel = true', () => {
    render(
      <ChapterStageStepper
        phase='production'
        isScriptFrozen={true}
        stages={dummyStages}
        gateStageId='st-sketch'
        tasks={[]}
      />,
    );

    expect(screen.getByText(/Đặt chữ \(song song\)/i)).toBeInTheDocument();
  });

  it('chương đã phát hành (phase="published") thì mọi bước đều là done (✓)', () => {
    const { container } = render(
      <ChapterStageStepper
        phase='published'
        isScriptFrozen={true}
        stages={dummyStages}
        gateStageId='st-sketch'
        tasks={[]}
      />,
    );

    const items = screen.getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);

    // Không có bước nào là aria-current
    expect(screen.queryByRole('listitem', { current: 'step' })).not.toBeInTheDocument();

    // Mỗi listitem có icon check (SVG)
    for (const item of items) {
      const svg = item.querySelector('svg');
      expect(svg).toBeInTheDocument();
    }
  });

  it('stageLabel trả về nhãn đúng theo phase và công đoạn', () => {
    const t = (_key: string, pOrF?: any, fallback?: string) =>
      typeof pOrF === 'string' ? pOrF : fallback || _key;

    expect(stageLabel('preProduction', null, t)).toBe('Kịch bản');
    expect(stageLabel('postProduction', null, t)).toBe('Hậu kỳ');
    expect(stageLabel('published', null, t)).toBe('Phát hành');
    expect(
      stageLabel(
        'production',
        [
          {
            stageId: 'st-1',
            stageOrder: 1,
            name: 'Phác thảo',
            notStarted: 0,
            inProgress: 1,
            submitted: 0,
            inReview: 0,
            changesRequested: 0,
            approved: 0,
          },
        ],
        t,
      ),
    ).toBe('Phác thảo');
  });

  it('không thêm bước Duyệt trang cuối khi pipeline đã có stage Duyệt cấp chương', () => {
    const t = (_key: string, pOrF?: any, fallback?: string) =>
      typeof pOrF === 'string' ? pOrF : fallback || _key;
    const steps = buildChapterStageSteps(
      {
        phase: 'production',
        isScriptFrozen: true,
        stages: [
          { id: 's-1', name: 'Phác thảo' },
          { id: 's-review', name: 'Duyệt', isChapterReview: true },
        ],
        gateStageId: null,
        tasks: [],
      },
      t,
    );
    expect(steps.some((s) => s.key === 's-review')).toBe(true);
    expect(steps.some((s) => s.key === 'final-review')).toBe(false);
  });
});
