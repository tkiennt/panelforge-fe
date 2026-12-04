// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AiBackgroundQuestionsModal } from './AiBackgroundQuestionsModal';

afterEach(() => {
  cleanup();
});

describe('AiBackgroundQuestionsModal (TASK-425.38 / BE 425.29)', () => {
  const questions = [
    {
      taskId: 'task-1',
      pageId: 'page-1',
      pageNumber: 3,
      panelId: 'panel-1',
      panelNumber: 1,
      assetReferenceId: 'asset-1',
    },
    {
      taskId: 'task-1',
      pageId: 'page-1',
      pageNumber: 3,
      panelId: 'panel-2',
      panelNumber: 2,
      assetReferenceId: 'asset-2',
    },
  ];

  it('requires answering every panel before enabling submit and sends aiBackgroundAnswers', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <AiBackgroundQuestionsModal
        isOpen={true}
        questions={questions}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );

    const submitBtn = screen.getByTestId('ai-bg-questions-submit-btn') as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId('ai-bg-q-yes-panel-1'));
    expect(submitBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId('ai-bg-q-no-panel-2'));
    expect(submitBtn.disabled).toBe(false);

    fireEvent.click(submitBtn);
    expect(onConfirm).toHaveBeenCalledWith([
      { panelId: 'panel-1', kept: true },
      { panelId: 'panel-2', kept: false },
    ]);
  });
});
