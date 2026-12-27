import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PreProductionTab } from './PreProductionTab';
import { chapterService, type ChapterReadinessDto } from '@/services/chapter.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterReadiness: vi.fn(),
  },
}));

vi.mock('@/shared/modals/StartProductionModal', () => ({
  StartProductionModal: () => null,
}));

describe('PreProductionTab (P11)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const baseChapterInfo: ProducerChapterInfo = {
    chapter: {
      id: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      title: 'Khởi đầu mới',
      status: 'PreProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      pagesCount: 16,
      targetReleaseDate: '2026-12-10T00:00:00Z',
    },
    phase: 'preProduction',
    locked: false,
    prog: [20, 0, 0],
    pageCount: 16,
    targetReleaseDate: '2026-12-10T00:00:00Z',
  };

  const renderComponent = (info: ProducerChapterInfo = baseChapterInfo) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <PreProductionTab
          chapterInfo={info}
          workspaceId='ws-1'
          seriesId='series-1'
          onNavigateTab={vi.fn()}
          onShowToast={vi.fn()}
        />
      </QueryClientProvider>,
    );
  };

  it('chương đã qua Tiền SX: render “Đã hoàn tất”, 3 dòng check và ngày bắt đầu', () => {
    const pastInfo: ProducerChapterInfo = {
      ...baseChapterInfo,
      phase: 'production',
      prog: [100, 50, 0],
    };

    renderComponent(pastInfo);

    expect(screen.getByText('Đã hoàn tất')).toBeInTheDocument();
    expect(screen.getByText('Kịch bản')).toBeInTheDocument();
    expect(screen.getByText('Đã khoá')).toBeInTheDocument();
    expect(screen.getByText('Series Bible')).toBeInTheDocument();
    expect(screen.getByText('Canon đã khoá')).toBeInTheDocument();
    expect(screen.getByText('Phân công')).toBeInTheDocument();
    expect(screen.getByText('Đủ công đoạn')).toBeInTheDocument();
    expect(screen.getByText(/Bắt đầu sản xuất/)).toBeInTheDocument();
  });

  it('chương Tiền SX thiếu điều kiện: nút disabled và liệt kê điều kiện chưa đạt', async () => {
    const mockReadiness: ChapterReadinessDto = {
      chapterId: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu mới',
      chapterStatus: 'PreProduction',
      targetReleaseDate: '2026-12-10T00:00:00Z',
      isHandedOff: false,
      status: 'NOT_READY',
      canStartProduction: false,
      evaluatedAt: '2026-11-29T00:00:00Z',
      checks: [
        {
          code: 'SCRIPT_SUBMITTED_AND_APPROVED',
          group: 'SCRIPT',
          label: 'Kịch bản',
          passed: false,
          mandatory: true,
          statusText: 'Writer đang viết',
        },
        {
          code: 'BIBLE_CANON_LOCKED',
          group: 'BIBLE',
          label: 'Series Bible',
          passed: false,
          mandatory: true,
          statusText: '2 mục chưa xác nhận',
        },
        {
          code: 'STAGE_ASSIGNMENTS_READY',
          group: 'SETUP',
          label: 'Phân công',
          passed: false,
          mandatory: true,
          statusText: 'Chưa giao',
        },
      ],
      blockers: [
        {
          code: 'BIBLE_REFERENCE_BLOCKED',
          severity: 'BLOCKING',
          message: 'An: Bản mặc định v1 đã được thay thế. Hãy cập nhật lên v2.',
        },
      ],
      warnings: [],
      summary: { required: 3, passed: 0, remaining: 3 },
      script: {
        scriptStatus: 'Draft',
        isScriptFrozen: false,
        hasUnpushedDraftChanges: true,
        pageCount: 16,
        panelCount: 30,
        lineCount: 50,
        unresolvedCommentsCount: 0,
        openFindingsCount: 0,
      },
      bible: {
        requiredTotal: 2,
        readyCount: 0,
        missingDefinitionCount: 1,
        missingArtCount: 1,
        pendingApprovalCount: 0,
        reworkCount: 0,
        crowdOptionalCount: 0,
        nonVisualReadyCount: 0,
        byCategory: [],
        entityCount: 4,
        inheritedCount: 2,
        blockingCount: 2,
        otherEntryCount: 10,
      },
      production: {
        totalTasks: 0,
        approvedTasks: 0,
        submittedTasks: 0,
        inProgressTasks: 0,
        reworkTasks: 0,
        unassignedTasks: 0,
        overdueTasks: 0,
        taskProgressPercent: 0,
        totalPages: 16,
        completedPages: 0,
        pageProgressPercent: 0,
        totalPanels: 30,
        approvedPanels: 0,
        panelProgressPercent: 0,
        stages: [],
      },
    };

    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue(mockReadiness);
    queryClient.setQueryData(['chapter-cast', 'chap-1'], {
      entities: [{ bibleEntryId: 'crowd-1', name: 'Dân làng', isCrowd: true }],
    });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Điều kiện')).toBeInTheDocument();
    });

    // Nút Bắt đầu sản xuất bị disabled
    const startBtn = screen.getByRole('button', { name: 'Bắt đầu sản xuất' });
    expect(startBtn).toBeDisabled();

    // Câu liệt kê điều kiện chưa đạt
    expect(screen.getByText(/điều kiện chưa đạt/)).toBeInTheDocument();
    expect(await screen.findByText(/Hãy cập nhật lên v2/)).toBeInTheDocument();
    expect(screen.getByText('Chờ Writer gửi duyệt')).toBeInTheDocument();
    // Trước Gate 1 chưa giao ai: hàng Phân công không được báo trang đã sẵn sàng.
    expect(screen.queryByText(/đã sẵn sàng/)).not.toBeInTheDocument();
    expect(screen.getByText(/Quần chúng được miễn khoá Canon: Dân làng/)).toBeInTheDocument();
    expect(screen.getByTestId('gate1-bible-scope')).toHaveTextContent(
      /4 mục \(2 kế thừa · 0 quần chúng · 2 chờ khoá\)\. 10 mục khác trong Bible không chặn chương này\./,
    );
    expect(screen.getByText('0/3 đạt')).toBeInTheDocument();
  });

  it('chương Tiền SX đủ điều kiện: nút enabled và thông báo mọi điều kiện đã đạt', async () => {
    const mockReadiness: ChapterReadinessDto = {
      chapterId: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu mới',
      chapterStatus: 'PreProduction',
      targetReleaseDate: '2026-12-10T00:00:00Z',
      isHandedOff: false,
      status: 'READY',
      canStartProduction: true,
      evaluatedAt: '2026-11-29T00:00:00Z',
      checks: [
        {
          code: 'SCRIPT_SUBMITTED_AND_APPROVED',
          group: 'SCRIPT',
          label: 'Kịch bản',
          passed: true,
          mandatory: true,
          statusText: 'Editor đã duyệt',
        },
        {
          code: 'BIBLE_CANON_LOCKED',
          group: 'BIBLE',
          label: 'Series Bible',
          passed: true,
          mandatory: true,
          statusText: 'Canon đã khoá',
        },
        {
          code: 'STAGE_ASSIGNMENTS_READY',
          group: 'SETUP',
          label: 'Phân công',
          passed: true,
          mandatory: true,
          statusText: 'Đủ 4 công đoạn',
        },
      ],
      blockers: [],
      warnings: [],
      summary: { required: 3, passed: 3, remaining: 0 },
      script: {
        scriptStatus: 'Approved',
        isScriptFrozen: true,
        hasUnpushedDraftChanges: false,
        pageCount: 16,
        panelCount: 30,
        lineCount: 50,
        unresolvedCommentsCount: 0,
        openFindingsCount: 0,
      },
      bible: {
        requiredTotal: 2,
        readyCount: 2,
        missingDefinitionCount: 0,
        missingArtCount: 0,
        pendingApprovalCount: 0,
        reworkCount: 0,
        crowdOptionalCount: 0,
        nonVisualReadyCount: 0,
        byCategory: [],
      },
      production: {
        totalTasks: 64,
        approvedTasks: 0,
        submittedTasks: 0,
        inProgressTasks: 0,
        reworkTasks: 0,
        unassignedTasks: 0,
        overdueTasks: 0,
        taskProgressPercent: 0,
        totalPages: 16,
        completedPages: 0,
        pageProgressPercent: 0,
        totalPanels: 30,
        approvedPanels: 0,
        panelProgressPercent: 0,
        stages: [
          {
            stageId: 'stg-1',
            stageName: 'Phác thảo',
            stageOrder: 1,
            totalTasks: 16,
            approvedTasks: 0,
            submittedTasks: 0,
            inProgressTasks: 0,
            reworkTasks: 0,
            unassignedTasks: 0,
          },
        ],
      },
    };

    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue(mockReadiness);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('3/3 đạt')).toBeInTheDocument();
    });

    const startBtn = screen.getByRole('button', { name: 'Bắt đầu sản xuất' });
    expect(startBtn).toBeEnabled();

    expect(
      screen.getByText('Bắt đầu sẽ khoá kịch bản và tạo việc cho từng trang.'),
    ).toBeInTheDocument();
  });
  it('API chưa cho bắt đầu: nút disabled dù các điều kiện hiển thị đều đạt', async () => {
    const mockReadiness: ChapterReadinessDto = {
      chapterId: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      chapterTitle: 'Khởi đầu mới',
      chapterStatus: 'PreProduction',
      targetReleaseDate: '2026-12-10T00:00:00Z',
      isHandedOff: false,
      status: 'READY',
      canStartProduction: false,
      evaluatedAt: '2026-11-29T00:00:00Z',
      checks: [
        {
          code: 'SCRIPT_SUBMITTED_AND_APPROVED',
          group: 'SCRIPT',
          label: 'Kịch bản',
          passed: true,
          mandatory: true,
          statusText: 'Editor đã duyệt',
        },
        {
          code: 'BIBLE_CANON_LOCKED',
          group: 'BIBLE',
          label: 'Series Bible',
          passed: true,
          mandatory: true,
          statusText: 'Canon đã khoá',
        },
        {
          code: 'STAGE_ASSIGNMENTS_READY',
          group: 'SETUP',
          label: 'Phân công',
          passed: true,
          mandatory: true,
          statusText: 'Đủ 4 công đoạn',
        },
      ],
      blockers: [],
      warnings: [],
      summary: { required: 3, passed: 3, remaining: 0 },
      script: {
        scriptStatus: 'Approved',
        isScriptFrozen: true,
        hasUnpushedDraftChanges: false,
        pageCount: 16,
        panelCount: 30,
        lineCount: 50,
        unresolvedCommentsCount: 0,
        openFindingsCount: 0,
      },
      bible: {
        requiredTotal: 2,
        readyCount: 2,
        missingDefinitionCount: 0,
        missingArtCount: 0,
        pendingApprovalCount: 0,
        reworkCount: 0,
        crowdOptionalCount: 0,
        nonVisualReadyCount: 0,
        byCategory: [],
      },
      production: {
        totalTasks: 64,
        approvedTasks: 0,
        submittedTasks: 0,
        inProgressTasks: 0,
        reworkTasks: 0,
        unassignedTasks: 0,
        overdueTasks: 0,
        taskProgressPercent: 0,
        totalPages: 16,
        completedPages: 0,
        pageProgressPercent: 0,
        totalPanels: 30,
        approvedPanels: 0,
        panelProgressPercent: 0,
        stages: [
          {
            stageId: 'stg-1',
            stageName: 'Phác thảo',
            stageOrder: 1,
            totalTasks: 16,
            approvedTasks: 0,
            submittedTasks: 0,
            inProgressTasks: 0,
            reworkTasks: 0,
            unassignedTasks: 0,
          },
        ],
      },
    };

    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue(mockReadiness);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('3/3 đạt')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Bắt đầu sản xuất' })).toBeDisabled();

    // D2: API chặn ở điều kiện không có trong danh sách → hiện lý do của API, không báo "mọi điều kiện đã đạt"
    const blockerMessage = 'Kịch bản có thay đổi mới hơn bản đã gửi duyệt.';
    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue({
      ...mockReadiness,
      blockers: [{ code: 'SCRIPT_DRAFT_AHEAD', severity: 'BLOCKING', message: blockerMessage }],
    });
    cleanup();
    queryClient.clear();
    renderComponent();

    expect(await screen.findByText(blockerMessage)).toBeInTheDocument();
    expect(screen.queryByText(/Bắt đầu sẽ khoá kịch bản/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bắt đầu sản xuất' })).toBeDisabled();
  });
});
