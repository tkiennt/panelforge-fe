import { describe, it, expect } from 'vitest';
import { resolvePageReviewStatus, isGate1Task, computePagesReviewStatus } from './pageReviewStatus';

describe('pageReviewStatus', () => {
  it('trả về status "todo" khi không có task nào', () => {
    const res = resolvePageReviewStatus({ pageNumber: 1 });
    expect(res.status).toBe('todo');
    expect(res.isGate1Review).toBe(false);
    expect(res.openCrCount).toBe(0);
    expect(res.pageNumber).toBe(1);
  });

  it('ưu tiên rework khi có openCrCount > 0', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 2,
      openCrCount: 2,
      tasks: [{ status: 'Approved' }],
    });
    expect(res.status).toBe('rework');
    expect(res.openCrCount).toBe(2);
  });

  it('ưu tiên rework khi có ô ReworkRequired', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 3,
      tasks: [{ status: 'ReworkRequired' }, { status: 'Approved' }],
    });
    expect(res.status).toBe('rework');
  });

  it('bỏ qua trạng thái Rejected vì StageTaskStatus không có', () => {
    // Nếu có status 'Rejected' giả định, không coi là rework trừ phi là ReworkRequired
    const res = resolvePageReviewStatus({
      pageNumber: 3,
      tasks: [{ status: 'Rejected' }, { status: 'Approved' }],
    });
    // Vì 'Rejected' không phải ReworkRequired, review, hay InProgress, nó không biến thành rework
    expect(res.status).toBe('todo');
  });

  it('nhận diện Gate 1 layout review khi stageOrder=1 và isApprovalGate=true', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 4,
      tasks: [
        {
          pipelineStageId: 'gate-1',
          status: 'Submitted',
          stageOrder: 1,
          isApprovalGate: true,
        },
      ],
    });
    expect(res.status).toBe('review');
    expect(res.isGate1Review).toBe(true);
  });

  it('nhận diện Gate 1 layout review theo gate1StageId từ pipeline thật', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 4,
      gate1StageId: 'stage-pencil-gate',
      tasks: [
        {
          pipelineStageId: 'stage-pencil-gate',
          status: 'UnderReview',
        },
      ],
    });
    expect(res.status).toBe('review');
    expect(res.isGate1Review).toBe(true);
  });

  it('không đoán Gate 1 theo tên hoặc slug tự do', () => {
    const task = {
      pipelineStageId: 'some-stage',
      stageSlug: 'layout-draft',
      status: 'Submitted',
      isApprovalGate: false,
      stageOrder: 2,
    };
    // Không truyền matcher hoặc gate1StageId khớp
    expect(isGate1Task(task)).toBe(false);
  });

  it('nhận diện review thông thường khi không phải Gate 1', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 5,
      tasks: [
        {
          pipelineStageId: 'line-art',
          status: 'Submitted',
          stageOrder: 2,
          isApprovalGate: false,
        },
      ],
    });
    expect(res.status).toBe('review');
    expect(res.isGate1Review).toBe(false);
  });

  it('nhận diện inProgress khi có ô InProgress', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 6,
      tasks: [{ status: 'InProgress' }, { status: 'NotStarted' }],
    });
    expect(res.status).toBe('inProgress');
  });

  it('nhận diện done khi mọi ô hợp lệ đều Approved', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 7,
      tasks: [{ status: 'Approved' }, { status: 'Approved' }],
    });
    expect(res.status).toBe('done');
  });

  it('bỏ qua ô Cancelled; trang chỉ có ô Cancelled thì KHÔNG phải Xong (trả về todo)', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 8,
      tasks: [{ status: 'Cancelled' }, { status: 'Cancelled' }],
    });
    expect(res.status).toBe('todo');
  });

  it('trang có cả Approved và Cancelled thì đạt done (vì mọi ô hợp lệ đều Approved)', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 9,
      tasks: [{ status: 'Approved' }, { status: 'Cancelled' }],
    });
    expect(res.status).toBe('done');
  });

  it('không tự động biến thành done nếu tasks rỗng hoặc chưa tải', () => {
    const resEmpty = resolvePageReviewStatus({
      pageNumber: 10,
      tasks: [],
    });
    expect(resEmpty.status).toBe('todo');
  });

  describe('computePagesReviewStatus với phiếu Open và Resolved', () => {
    const pages = [{ id: 'page-1', pageNumber: 1 }];

    it('phiếu Open làm tăng openCrCount và chuyển trạng thái trang sang rework', () => {
      const statuses = computePagesReviewStatus({
        pages,
        tasks: [
          { id: 't-1', pageId: 'page-1', status: 'Submitted', pipelineStageId: 's-1' } as any,
        ],
        changeRequests: [{ id: 'cr-1', pageId: 'page-1', status: 'Open' } as any],
      });
      expect(statuses[0].openCrCount).toBe(1);
      expect(statuses[0].status).toBe('rework');
    });

    it('phiếu Resolved không tính vào openCrCount của trang', () => {
      const statuses = computePagesReviewStatus({
        pages,
        tasks: [
          { id: 't-1', pageId: 'page-1', status: 'Submitted', pipelineStageId: 's-1' } as any,
        ],
        changeRequests: [{ id: 'cr-2', pageId: 'page-1', status: 'Resolved' } as any],
      });
      expect(statuses[0].openCrCount).toBe(0);
      expect(statuses[0].status).toBe('review');
    });

    it('phiếu Verified hoặc Rejected không tính vào openCrCount', () => {
      const statuses = computePagesReviewStatus({
        pages,
        tasks: [
          { id: 't-1', pageId: 'page-1', status: 'Submitted', pipelineStageId: 's-1' } as any,
        ],
        changeRequests: [
          { id: 'cr-3', pageId: 'page-1', status: 'Verified' } as any,
          { id: 'cr-4', pageId: 'page-1', status: 'Rejected' } as any,
        ],
      });
      expect(statuses[0].openCrCount).toBe(0);
      expect(statuses[0].status).toBe('review');
    });
  });
});
