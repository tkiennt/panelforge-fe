import { describe, it, expect } from 'vitest';
import type { ChangeRequestDto } from '@/types/pipeline';
import {
  computePageStatus,
  getLastDoneStageForPage,
  isOpenChangeRequest,
  isPanelBorderRed,
  filterChangeRequestsForPage,
  classifyProvenanceEvent,
  eventMatchesPage,
} from './chapterRead';

describe('computePageStatus (§3.11.6)', () => {
  it('trang không có ô nào trả về "todo" (Chưa làm), không phải Xong', () => {
    expect(computePageStatus({ tasks: [] })).toBe('todo');
    expect(computePageStatus({ tasks: null })).toBe('todo');
  });

  it('bỏ qua ô Cancelled; nếu chỉ có ô Cancelled thì trả về "todo"', () => {
    expect(
      computePageStatus({
        tasks: [{ status: 'Cancelled' }, { status: 'Cancelled' }],
      }),
    ).toBe('todo');

    // Có ô Cancelled nhưng ô còn lại là Approved -> done
    expect(
      computePageStatus({
        tasks: [{ status: 'Cancelled' }, { status: 'Approved' }],
      }),
    ).toBe('done');
  });

  it('Chương Tiền SX luôn là "todo" (Chưa làm)', () => {
    expect(
      computePageStatus({
        isPreProduction: true,
        tasks: [{ status: 'Approved' }, { status: 'Approved' }],
      }),
    ).toBe('todo');
  });

  it('xét đúng thứ tự ưu tiên: done -> fix -> review -> doing -> todo', () => {
    // 1. Mọi công đoạn Xong -> done
    expect(
      computePageStatus({
        tasks: [{ status: 'Approved' }, { status: 'Approved' }],
      }),
    ).toBe('done');

    // 2. Có Cần sửa -> fix (kể cả khi có Approved và UnderReview)
    expect(
      computePageStatus({
        tasks: [
          { status: 'Approved' },
          { status: 'ReworkRequired' },
          { status: 'UnderReview' },
          { status: 'InProgress' },
        ],
      }),
    ).toBe('fix');

    // 3. Có Chờ duyệt -> review (khi không có fix)
    expect(
      computePageStatus({
        tasks: [
          { status: 'Approved' },
          { status: 'Submitted' },
          { status: 'InProgress' },
        ],
      }),
    ).toBe('review');

    expect(
      computePageStatus({
        tasks: [
          { status: 'Approved' },
          { status: 'UnderReview' },
          { status: 'InProgress' },
        ],
      }),
    ).toBe('review');

    // 4. Có ô khác Chưa làm (vd InProgress) -> doing (khi không có fix và review)
    expect(
      computePageStatus({
        tasks: [
          { status: 'Approved' },
          { status: 'InProgress' },
          { status: 'Unassigned' },
        ],
      }),
    ).toBe('doing');

    // 5. Còn lại là Chưa làm -> todo
    expect(
      computePageStatus({
        tasks: [{ status: 'Unassigned' }, { status: 'Assigned' }],
      }),
    ).toBe('todo');
  });
});

describe('getLastDoneStageForPage', () => {
  const stages = [
    { id: 's1', name: 'Phác thảo', stageOrder: 1 },
    { id: 's2', name: 'Đi nét', stageOrder: 2 },
    { id: 's3', name: 'Tô màu', stageOrder: 3 },
    { id: 's4', name: 'Chữ', stageOrder: 4 },
  ];

  it('trả về công đoạn có stageOrder cao nhất đã Xong', () => {
    const tasks = [
      { pipelineStageId: 's1', status: 'Approved' },
      { pipelineStageId: 's2', status: 'Approved' },
      { pipelineStageId: 's3', status: 'InProgress' },
      { pipelineStageId: 's4', status: 'Unassigned' },
    ];
    const lastDone = getLastDoneStageForPage(stages, tasks);
    expect(lastDone).toEqual({ id: 's2', name: 'Đi nét', stageOrder: 2 });
  });

  it('trả về null nếu chưa có công đoạn nào Xong', () => {
    const tasks = [
      { pipelineStageId: 's1', status: 'InProgress' },
      { pipelineStageId: 's2', status: 'Unassigned' },
    ];
    expect(getLastDoneStageForPage(stages, tasks)).toBeNull();
  });

  it('bỏ qua ô Cancelled', () => {
    const tasks = [
      { pipelineStageId: 's1', status: 'Approved' },
      { pipelineStageId: 's2', status: 'Cancelled' }, // Dù status này là gì nếu Cancelled thì bỏ qua
    ];
    expect(getLastDoneStageForPage(stages, tasks)).toEqual(stages[0]);
  });
});

describe('Phiếu sửa và khung viền đỏ', () => {
  const mockCr = (over: Partial<ChangeRequestDto>): ChangeRequestDto => ({
    id: 'cr-1',
    assignmentId: 'a-1',
    chapterId: 'c-1',
    responsibleUserId: 'u-1',
    createdByUserId: 'u-2',
    description: 'Chi tiết cần sửa',
    status: 'Open',
    createdAt: '2026-11-20T10:00:00Z',
    ...over,
  });

  it('phiếu chỉ gắn khung (panelId) vẫn được lọc theo trang', () => {
    const pagePanelIds = new Set(['panel-1', 'panel-2']);
    const list = [
      mockCr({ id: 'cr-page', pageId: 'page-1', panelId: null }),
      mockCr({ id: 'cr-panel-match', pageId: null, panelId: 'panel-1' }),
      mockCr({ id: 'cr-other', pageId: 'page-2', panelId: 'panel-3' }),
    ];

    const filtered = filterChangeRequestsForPage(list, 'page-1', pagePanelIds);
    expect(filtered.map((c) => c.id)).toEqual(['cr-page', 'cr-panel-match']);
  });

  it('khung viền đỏ khi còn phiếu đang mở; phiếu đã nộp lại, đã xác nhận hoặc bị bác không tô đỏ', () => {
    expect(isOpenChangeRequest(mockCr({ status: 'Open' }))).toBe(true);
    expect(isOpenChangeRequest(mockCr({ status: 0 }))).toBe(true);
    expect(isOpenChangeRequest(mockCr({ status: 'Resolved' }))).toBe(false);
    expect(isOpenChangeRequest(mockCr({ status: 'Verified' }))).toBe(false);
    expect(isOpenChangeRequest(mockCr({ status: 'Rejected' }))).toBe(false);

    const crs = [
      mockCr({ id: 'cr-1', panelId: 'panel-1', status: 'Open' }),
      mockCr({ id: 'cr-2', panelId: 'panel-2', status: 'Resolved' }),
      mockCr({ id: 'cr-3', panelId: 'panel-3', status: 'Verified' }),
      mockCr({ id: 'cr-4', panelId: 'panel-4', status: 'Rejected' }),
    ];

    expect(isPanelBorderRed('panel-1', crs)).toBe(true);
    expect(isPanelBorderRed('panel-2', crs)).toBe(false);
    expect(isPanelBorderRed('panel-3', crs)).toBe(false);
    expect(isPanelBorderRed('panel-4', crs)).toBe(false);
    expect(isPanelBorderRed('panel-5', crs)).toBe(false);
  });
});

describe('classifyProvenanceEvent (§4.5)', () => {
  it('chuyển các sự kiện chuẩn thành loại tương ứng', () => {
    expect(classifyProvenanceEvent({ eventType: 'RunStarted' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'StepCompleted' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'ArtworkUploaded' })).toBe('submit');
    expect(classifyProvenanceEvent({ eventType: 'WorkSubmitted' })).toBe('submit');
    expect(classifyProvenanceEvent({ eventType: 'LetteringChanged' })).toBe('submit');

    // DecisionMade với decision accept -> approve; reject -> cr
    expect(
      classifyProvenanceEvent({
        eventType: 'DecisionMade',
        details: { decision: 'accept' },
      }),
    ).toBe('approve');
    expect(
      classifyProvenanceEvent({
        eventType: 'DecisionMade',
        details: { decision: 'reject' },
      }),
    ).toBe('cr');

    // ReviewDecided
    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: { status: 'Approved' },
      }),
    ).toBe('approve');
    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: { status: 'ReworkRequired' },
      }),
    ).toBe('cr');

    // SnapshotCreated
    expect(classifyProvenanceEvent({ eventType: 'SnapshotCreated' })).toBe('approve');
  });

  it('sự kiện không thuộc loại nào chỉ trả về null (hiển thị ở "Tất cả", không đoán)', () => {
    expect(classifyProvenanceEvent({ eventType: 'RevisionCreated' })).toBeNull();
    expect(classifyProvenanceEvent({ eventType: 'UnknownCustomEvent' })).toBeNull();
    expect(
      classifyProvenanceEvent({
        eventType: 'DecisionMade',
        details: {}, // Không có decision
      }),
    ).toBeNull();
  });
});

describe('eventMatchesPage', () => {
  it('chỉ giữ sự kiện có thông tin trang thật, không gán sự kiện cấp chương', () => {
    // Sự kiện cấp chương không có thông tin trang
    expect(eventMatchesPage({ summary: 'Bắt đầu sản xuất chương 1' }, 5)).toBe(false);

    // Sự kiện có thông tin trang trong pg array
    expect(eventMatchesPage({ pg: [5, 6] }, 5)).toBe(true);
    expect(eventMatchesPage({ pg: [1, 2] }, 5)).toBe(false);

    // Sự kiện có thông tin trang trong details
    expect(eventMatchesPage({ details: { pageNumber: 5 } }, 5)).toBe(true);
    expect(eventMatchesPage({ details: { pageId: 'pg-5' } }, 5, 'pg-5')).toBe(true);
    expect(eventMatchesPage({ details: { pages: [3, 4, 5] } }, 5)).toBe(true);

    // Sự kiện có thông tin trang trong summary
    expect(eventMatchesPage({ summary: 'Tr.5 K2 · Kiếm sai bên tay' }, 5)).toBe(true);
    expect(eventMatchesPage({ summary: 'Tr.13–15 Đi nét' }, 14)).toBe(true);
    expect(eventMatchesPage({ summary: 'Tr.13–15 Đi nét' }, 5)).toBe(false);
  });
});
