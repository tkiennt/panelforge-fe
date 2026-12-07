import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PageNotesSection, type PageNotesSectionProps } from './PageNotesSection';
import type { PageCommentDto } from '@/services/pageComment.service';

vi.mock('@/shared/context/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));
vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: { resolve: vi.fn(), reopen: vi.fn(), convertToRework: vi.fn() },
}));

const comment: PageCommentDto = {
  id: 'cmt-1',
  seriesId: 'series-1',
  chapterId: 'chap-1',
  chapterNumber: 1,
  pageId: 'page-1',
  pinX: 0.4,
  pinY: 0.2,
  message: 'Thoại bị che',
  authorUserId: 'u-1',
  authorName: 'Lan',
  status: 'Open',
  createdAt: '2026-12-07T00:00:00Z',
};

const baseProps: PageNotesSectionProps = {
  chapterId: 'chap-1',
  seriesId: 'series-1',
  comments: [comment],
  isLoading: false,
  isError: false,
  onRetry: vi.fn(),
  pageTasks: [
    { id: 'task-1', pageId: 'page-1', pipelineStageId: 'st-1', status: 'Approved' },
  ] as never,
  stages: [{ id: 'st-1', name: 'Lineart', stageOrder: 1 }] as never,
  canManage: true,
  canRework: true,
};

function renderSection(props: Partial<PageNotesSectionProps>) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <PageNotesSection {...baseProps} {...props} />
    </QueryClientProvider>,
  );
}

const reworkBtn = () => screen.queryByRole('button', { name: /yêu cầu sửa|rework|request/i });

describe('PageNotesSection – quyền chuyển góp ý thành phiếu sửa (Q27)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('Editor/Producer (canRework) thấy nút chuyển thành yêu cầu sửa', () => {
    renderSection({ canRework: true });
    expect(reworkBtn()).toBeInTheDocument();
  });

  it('vai khác (canRework=false) không thấy nút', () => {
    renderSection({ canRework: false });
    expect(reworkBtn()).not.toBeInTheDocument();
  });

  it('không quản lý được góp ý thì không có thao tác nào', () => {
    renderSection({ canManage: false, canRework: false });
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
