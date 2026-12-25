import { describe, it, expect } from 'vitest';
import {
  getActivePipelineStages,
  computePageStageStatus,
  computePageProgressSummary,
  computeUnfinishedPagesWarning,
  formatUnfinishedWarningText,
} from './chapterReviewStatus';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { StageStatusTask } from './chapterReviewStatus';

describe('chapterReviewStatus', () => {
  const mockStages: PipelineStageDto[] = [
    {
      id: 'stg-1',
      name: 'Script',
      slug: 'script',
      stageOrder: 1,
      isInitial: true,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-2',
      name: 'Thumbnail',
      slug: 'thumbnail',
      stageOrder: 2,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-3',
      name: 'Pencil',
      slug: 'pencil',
      stageOrder: 3,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-4',
      name: 'Ink',
      slug: 'ink',
      stageOrder: 4,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-5',
      name: 'Color',
      slug: 'color',
      stageOrder: 5,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: false,
    }, // Stage tắt bị bỏ
    {
      id: 'stg-6',
      name: 'Letter',
      slug: 'letter',
      stageOrder: 6,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-7',
      name: 'Review',
      slug: 'review',
      stageOrder: 7,
      isInitial: false,
      isTerminal: false,
      isApprovalGate: false,
      isEnabled: true,
    },
    {
      id: 'stg-8',
      name: 'Approved',
      slug: 'approved',
      stageOrder: 8,
      isInitial: false,
      isTerminal: true,
      isApprovalGate: false,
      isEnabled: true,
    },
  ];

  it('stage tắt bị bỏ: getActivePipelineStages lọc bỏ các stage có isEnabled === false', () => {
    const active = getActivePipelineStages(mockStages);
    expect(active.map((s) => s.slug)).toEqual([
      'script',
      'thumbnail',
      'pencil',
      'ink',
      'letter',
      'review',
      'approved',
    ]);
    expect(active.find((s) => s.slug === 'color')).toBeUndefined();
  });

  const cell = (
    pageId: string | null,
    pipelineStageId: string,
    status: StageStatusTask['status'],
    assignedRole = 'ARTIST',
  ): StageStatusTask => ({ pageId, pipelineStageId, status, assignedRole });

  it('đủ duyệt: trả về Approved khi ô của trang ở stage đó đã duyệt', () => {
    const tasks = [cell('page-1', 'stg-2', 'Approved')];
    expect(computePageStageStatus('page-1', mockStages[1], tasks)).toBe('Approved');
  });

  it('cần làm lại: ô bị trả về hiện ChangesRequested; ô đã nộp hiện InReview', () => {
    const tasks = [cell('page-1', 'stg-3', 'ReworkRequired'), cell('page-1', 'stg-4', 'Submitted')];
    expect(computePageStageStatus('page-1', mockStages[2], tasks)).toBe('ChangesRequested');
    expect(computePageStageStatus('page-1', mockStages[3], tasks)).toBe('InReview');
    expect(computePageStageStatus('page-2', mockStages[2], tasks)).toBe('NotStarted');
  });

  it('stage cấp Chapter: lấy trạng thái từ ô cả chương (Script, Review)', () => {
    const tasks = [
      cell(null, 'stg-1', 'Approved', 'WRITER'),
      cell(null, 'stg-7', 'InProgress', 'EDITOR'),
    ];
    expect(computePageStageStatus('page-1', mockStages[0], tasks)).toBe('Approved');
    expect(computePageStageStatus('page-1', mockStages[6], tasks)).toBe('InProgress');
  });

  it('công đoạn đầu quy trình nhưng giao theo trang thì lấy trạng thái từ ô của trang', () => {
    const pencil = { ...mockStages[2], isInitial: true };
    const tasks: StageStatusTask[] = [
      { pageId: 'page-1', pipelineStageId: 'stg-3', status: 'Approved', assignedRole: 'Artist' },
    ];

    expect(computePageStageStatus('page-1', pencil, tasks)).toBe('Approved');
    expect(computePageStageStatus('page-2', pencil, tasks)).toBe('NotStarted');
    expect(
      computeUnfinishedPagesWarning([{ id: 'page-1', pageNumber: 1 }], [pencil], tasks),
    ).toEqual([]);
  });

  it('tóm tắt tiến độ: hiển thị "N khung · đủ X/Y công đoạn"', () => {
    const active = getActivePipelineStages(mockStages); // 7 stages đang bật (bỏ Color)
    const tasks = [
      cell(null, 'stg-1', 'Approved', 'WRITER'),
      cell('pg-1', 'stg-2', 'Approved'),
      cell('pg-1', 'stg-3', 'Approved'),
    ];

    const summary = computePageProgressSummary('pg-1', ['p-1', 'p-2'], active, tasks);

    expect(summary.panelCount).toBe(2);
    expect(summary.totalActiveStages).toBe(7);
    // Đã duyệt: Script, Thumbnail, Pencil = 3
    expect(summary.approvedStageCount).toBe(3);
    expect(summary.summaryText).toBe('2 khung · đủ 3/7 công đoạn');
  });

  it('cảnh báo đỏ: phát hiện các trang chưa hoàn tất các công đoạn trước Review', () => {
    const stagesWithColor = mockStages.map((s) => ({ ...s, isEnabled: true }));
    const active = getActivePipelineStages(stagesWithColor);
    const pages = [
      { id: 'page-1', pageNumber: 1 },
      { id: 'page-2', pageNumber: 2 },
    ];
    const tasks = [
      cell(null, 'stg-1', 'Approved', 'WRITER'),
      // Trang 1: xong hết từ Thumbnail đến Letter
      ...['stg-2', 'stg-3', 'stg-4', 'stg-5', 'stg-6'].map((id) => cell('page-1', id, 'Approved')),
      // Trang 2: mới xong Thumbnail
      cell('page-2', 'stg-2', 'Approved'),
    ];

    const warnings = computeUnfinishedPagesWarning(pages, active, tasks);

    expect(warnings).toHaveLength(1);
    expect(warnings[0].pageNumber).toBe(2);
    expect(warnings[0].incompleteStageNames).toEqual(['Pencil', 'Ink', 'Color', 'Letter']);
    expect(formatUnfinishedWarningText(warnings[0])).toBe(
      'Trang 2: Phác thảo, Đi nét, Lên màu, Đặt chữ',
    );
  });
});
