import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AiChapterSubmissionBar } from './AiChapterSubmissionBar';
import {
  aiImageDraftsService,
  type AiChapterSubmissionDto,
  type AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: { submitAiChapter: vi.fn(), reopenAiChapter: vi.fn() },
  };
});

const page = (n: number, state: AiPageReviewStateDto['state']): AiPageReviewStateDto => ({
  chapterId: 'ch-1',
  pageId: `pg-${n}`,
  pageNumber: n,
  panelsTotal: 2,
  panelsChosen: 2,
  running: 0,
  state,
});

const renderBar = (
  submission: AiChapterSubmissionDto,
  pages: AiPageReviewStateDto[],
  extra?: { chapterStarted?: boolean; scriptStatus?: 'Draft' | 'InReview' | 'Frozen' },
) =>
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <AiChapterSubmissionBar
          seriesId='ser-1'
          chapterId='ch-1'
          submission={submission}
          pages={pages}
          chapterStarted={extra?.chapterStarted}
          scriptStatus={extra?.scriptStatus}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );

describe('AiChapterSubmissionBar (Plan 19 §6)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('chỉ nộp được khi mọi trang đã đủ ảnh', async () => {
    const { unmount } = renderBar({ chapterId: 'ch-1', state: 'Editing' }, [
      page(1, 'AwaitingReview'),
      page(2, 'InProgress'),
    ]);
    expect(screen.getByTestId('ai-submission-submit')).toBeDisabled();
    unmount();

    renderBar({ chapterId: 'ch-1', state: 'Editing' }, [
      page(1, 'AwaitingReview'),
      page(2, 'Approved'),
    ]);
    fireEvent.click(screen.getByTestId('ai-submission-submit'));
    await waitFor(() => expect(aiImageDraftsService.submitAiChapter).toHaveBeenCalledWith('ch-1'));
  });

  it('đã nộp hoặc bị trả: bấm "Chỉnh sửa" để rút về', async () => {
    renderBar({ chapterId: 'ch-1', state: 'Returned', submittedAt: '2026-12-06T08:00:00Z' }, [
      page(1, 'ChangesRequested'),
    ]);
    expect(screen.queryByTestId('ai-submission-submit')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ai-submission-reopen'));
    await waitFor(() => expect(aiImageDraftsService.reopenAiChapter).toHaveBeenCalledWith('ch-1'));
  });

  it('chương chưa qua Gate 1: bước kịch bản là hiện tại, hiện link duyệt kịch bản, ẩn nút nộp', () => {
    renderBar({ chapterId: 'ch-1', state: 'Editing' }, [page(1, 'InProgress')], {
      chapterStarted: false,
      scriptStatus: 'InReview',
    });
    const bar = screen.getByTestId('ai-submission-bar');
    const scriptStep = bar.querySelector('[data-step="script"]');
    expect(scriptStep).toHaveAttribute('data-status', 'current');
    expect(screen.getByTestId('ai-submission-script-review')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-submission-submit')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ai-submission-reopen')).not.toBeInTheDocument();
  });
});
