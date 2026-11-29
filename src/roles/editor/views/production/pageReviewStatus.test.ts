import { describe, it, expect } from 'vitest';
import { resolvePageReviewStatus } from './pageReviewStatus';

describe('pageReviewStatus', () => {
  it('trả về todo khi không có task nào', () => {
    const res = resolvePageReviewStatus({ pageNumber: 1 });
    expect(res.status).toBe('todo');
    expect(res.label).toBe('Chưa làm');
    expect(res.isGate1Review).toBe(false);
    expect(res.tooltip).toBe('Trang 1 · Chưa làm');
  });

  it('ưu tiên rework khi có openCrCount > 0', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 2,
      openCrCount: 2,
      tasks: [{ status: 'Approved' }],
    });
    expect(res.status).toBe('rework');
    expect(res.label).toBe('Cần sửa');
    expect(res.tooltip).toBe('Trang 2 · Cần sửa · 2 yêu cầu sửa');
  });

  it('ưu tiên rework khi có ô ReworkRequired', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 3,
      tasks: [{ status: 'ReworkRequired' }, { status: 'Approved' }],
    });
    expect(res.status).toBe('rework');
    expect(res.label).toBe('Cần sửa');
    expect(res.tooltip).toBe('Trang 3 · Cần sửa');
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
    expect(res.label).toBe('Chờ duyệt bố cục');
    expect(res.tooltip).toBe('Trang 4 · Chờ duyệt bố cục');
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
    expect(res.label).toBe('Chờ duyệt');
    expect(res.tooltip).toBe('Trang 5 · Chờ duyệt');
  });

  it('nhận diện inProgress khi có ô InProgress', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 6,
      tasks: [{ status: 'InProgress' }, { status: 'NotStarted' }],
    });
    expect(res.status).toBe('inProgress');
    expect(res.label).toBe('Đang làm');
    expect(res.tooltip).toBe('Trang 6 · Đang làm');
  });

  it('nhận diện done khi mọi ô đều Approved', () => {
    const res = resolvePageReviewStatus({
      pageNumber: 7,
      tasks: [{ status: 'Approved' }, { status: 'Approved' }],
    });
    expect(res.status).toBe('done');
    expect(res.label).toBe('Xong');
    expect(res.tooltip).toBe('Trang 7 · Xong');
  });

  it('nhận diện done cho chương Hậu kỳ hoặc Đã phát hành dù chưa có task', () => {
    const resPublished = resolvePageReviewStatus({
      pageNumber: 8,
      chapterPhase: 'published',
    });
    expect(resPublished.status).toBe('done');

    const resPost = resolvePageReviewStatus({
      pageNumber: 9,
      chapterPhase: 'postProduction',
    });
    expect(resPost.status).toBe('done');
  });
});
