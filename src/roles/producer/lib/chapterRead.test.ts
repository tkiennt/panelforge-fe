import { describe, it, expect } from 'vitest';
import type { ChangeRequestDto } from '@/types/pipeline';
import {
  computePageStatus,
  getLastDoneStageForPage,
  isOpenChangeRequest,
  isPanelBorderRed,
  filterChangeRequestsForPage,
  findClosestPage,
  classifyProvenanceEvent,
  eventMatchesPage,
  hasValidBoundingBox,
  getPanelRectCoords,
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
        tasks: [{ status: 'Approved' }, { status: 'Submitted' }, { status: 'InProgress' }],
      }),
    ).toBe('review');

    expect(
      computePageStatus({
        tasks: [{ status: 'Approved' }, { status: 'UnderReview' }, { status: 'InProgress' }],
      }),
    ).toBe('review');

    // 4. Có ô khác Chưa làm (vd InProgress) -> doing (khi không có fix và review)
    expect(
      computePageStatus({
        tasks: [{ status: 'Approved' }, { status: 'InProgress' }, { status: 'Unassigned' }],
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

  it('khi cr.pageId có giá trị thì luôn ưu tiên nó hơn panelId', () => {
    // Trường hợp panel-1 nằm ở cả pagePanelIds nhưng cr.pageId là page-2 (thuộc trang khác)
    const pagePanelIds = new Set(['panel-1', 'panel-2']);
    const list = [
      mockCr({ id: 'cr-page-2', pageId: 'page-2', panelId: 'panel-1' }),
      mockCr({ id: 'cr-page-1', pageId: 'page-1', panelId: 'panel-1' }),
    ];

    const filtered = filterChangeRequestsForPage(list, 'page-1', pagePanelIds);
    expect(filtered.map((c) => c.id)).toEqual(['cr-page-1']);
  });

  it('khung viền đỏ khi còn phiếu đang mở; phiếu đã nộp lại, đã xác nhận hoặc bị bác không tô đỏ', () => {
    expect(isOpenChangeRequest(mockCr({ status: 'Open' }))).toBe(true);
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
  it('WorkSubmitted vào "submit", ArtworkUploaded và LetteringChanged chỉ ở "Tất cả"', () => {
    expect(classifyProvenanceEvent({ eventType: 'WorkSubmitted' })).toBe('submit');
    expect(classifyProvenanceEvent({ eventType: 'ArtworkUploaded' })).toBeNull();
    expect(classifyProvenanceEvent({ eventType: 'LetteringChanged' })).toBeNull();
  });

  it('DecisionMade là đề xuất AI -> luôn vào "ai"', () => {
    expect(
      classifyProvenanceEvent({
        eventType: 'DecisionMade',
        details: { decision: 'Accepted' },
      }),
    ).toBe('ai');
    expect(
      classifyProvenanceEvent({
        eventType: 'DecisionMade',
        details: { decision: 'Rejected' },
      }),
    ).toBe('ai');
  });

  it('ReviewDecided phân loại theo production.status (Approved -> approve, Rejected -> cr)', () => {
    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: {
          production: { status: 'Approved' },
        },
      }),
    ).toBe('approve');

    // Hỗ trợ PascalCase và camelCase
    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: {
          Production: { Status: 'Approved' },
        },
      }),
    ).toBe('approve');

    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: {
          production: { status: 'Rejected' },
        },
      }),
    ).toBe('cr');

    // Status khác (vd Superseded, UnderReview) -> null (chỉ hiện ở "Tất cả")
    expect(
      classifyProvenanceEvent({
        eventType: 'ReviewDecided',
        details: {
          production: { status: 'Superseded' },
        },
      }),
    ).toBeNull();
  });

  it('SnapshotCreated là lúc Producer duyệt chương -> "phase"', () => {
    expect(classifyProvenanceEvent({ eventType: 'SnapshotCreated' })).toBe('phase');
  });

  it('RunStarted, StepCompleted, SuggestionCreated -> "ai"', () => {
    expect(classifyProvenanceEvent({ eventType: 'RunStarted' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'RunCompleted' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'RunFailed' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'StepCompleted' })).toBe('ai');
    expect(classifyProvenanceEvent({ eventType: 'SuggestionCreated' })).toBe('ai');
  });

  it('sự kiện không thuộc loại nào chỉ trả về null (hiển thị ở "Tất cả", không đoán)', () => {
    expect(classifyProvenanceEvent({ eventType: 'RevisionCreated' })).toBeNull();
    expect(classifyProvenanceEvent({ eventType: 'UnknownCustomEvent' })).toBeNull();
  });
});

describe('eventMatchesPage', () => {
  it('chỉ lọc theo production.pageNumber / production.pageId, hỗ trợ cả PascalCase và camelCase', () => {
    // production camelCase
    expect(
      eventMatchesPage(
        {
          details: {
            production: { pageNumber: 5, pageId: 'pg-5' },
          },
        },
        5,
      ),
    ).toBe(true);

    // production PascalCase (như LetteringDetails C#)
    expect(
      eventMatchesPage(
        {
          details: {
            Production: { PageNumber: 5, PageId: 'pg-5' },
          },
        },
        5,
      ),
    ).toBe(true);

    expect(
      eventMatchesPage(
        {
          details: {
            production: { pageNumber: 3 },
          },
        },
        5,
      ),
    ).toBe(false);
  });

  it('sự kiện có chữ "Trang 7" trong summary nhưng không có trang trong details -> không khớp', () => {
    expect(
      eventMatchesPage(
        {
          summary: 'Trang 7 · Phản đối yêu cầu sửa',
          details: null,
        },
        7,
      ),
    ).toBe(false);

    expect(
      eventMatchesPage(
        {
          summary: 'Trang 7 · Phản đối yêu cầu sửa',
          details: { production: {} },
        },
        7,
      ),
    ).toBe(false);
  });
});

describe('findClosestPage', () => {
  it('tìm trang có pageNumber khớp hoặc gần nhất khi số trang không liên tục (1, 3, 5)', () => {
    const pages = [{ pageNumber: 1 }, { pageNumber: 3 }, { pageNumber: 5 }];
    expect(findClosestPage(pages, 1)).toEqual({ pageNumber: 1 });
    expect(findClosestPage(pages, 3)).toEqual({ pageNumber: 3 });
    expect(findClosestPage(pages, 5)).toEqual({ pageNumber: 5 });

    // Khi truyền 2 (ở giữa 1 và 3)
    expect(findClosestPage(pages, 2)?.pageNumber).toBe(1);

    // Khi truyền 4 (ở giữa 3 và 5)
    expect(findClosestPage(pages, 4)?.pageNumber).toBe(3);

    // Khi truyền số nhỏ hơn min
    expect(findClosestPage(pages, -1)?.pageNumber).toBe(1);

    // Khi truyền số lớn hơn max
    expect(findClosestPage(pages, 99)?.pageNumber).toBe(5);

    // Danh sách rỗng
    expect(findClosestPage([], 1)).toBeNull();
  });
});

describe('hasValidBoundingBox', () => {
  it('trả về false khi boundingBox trống, rỗng hoặc JSON hỏng', () => {
    expect(hasValidBoundingBox(null)).toBe(false);
    expect(hasValidBoundingBox(undefined)).toBe(false);
    expect(hasValidBoundingBox('')).toBe(false);
    expect(hasValidBoundingBox('   ')).toBe(false);
    expect(hasValidBoundingBox('{ invalid json')).toBe(false);
    expect(hasValidBoundingBox([])).toBe(false);
    expect(hasValidBoundingBox(123)).toBe(false);
  });

  it('trả về false khi thiếu toạ độ hoặc chiều rộng/cao <= 0', () => {
    // Thiếu width / height
    expect(hasValidBoundingBox({ x: 10, y: 10 })).toBe(false);
    // Thiếu x / y
    expect(hasValidBoundingBox({ width: 100, height: 100 })).toBe(false);
    // Rộng bằng 0
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 0, height: 100 })).toBe(false);
    // Rộng âm
    expect(hasValidBoundingBox({ x: 10, y: 10, width: -10, height: 100 })).toBe(false);
    // Cao bằng 0
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 100, height: 0 })).toBe(false);
    // Cao âm
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 100, height: -20 })).toBe(false);
    // Số không hữu hạn
    expect(hasValidBoundingBox({ x: 10, y: 10, width: NaN, height: 100 })).toBe(false);
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 100, height: Infinity })).toBe(false);
  });

  it('trả về true cho mọi định dạng hợp lệ: px, 0–1, normalized, %', () => {
    // 1. px
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 100, height: 100, unit: 'px' })).toBe(true);
    expect(
      hasValidBoundingBox(JSON.stringify({ x: 10, y: 10, width: 100, height: 100, unit: 'px' })),
    ).toBe(true);

    // 2. 0-1
    expect(hasValidBoundingBox({ x: 0.1, y: 0.1, width: 0.8, height: 0.35 })).toBe(true);
    expect(hasValidBoundingBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.35 })).toBe(true);

    // 3. normalized (chỉ nhận w/h giống parseBoundingBox)
    expect(hasValidBoundingBox({ normalized: { x: 0.1, y: 0.1, w: 0.8, h: 0.35 } })).toBe(true);
    expect(hasValidBoundingBox({ normalized: { x: 0.1, y: 0.1, width: 0.8, height: 0.35 } })).toBe(
      false,
    );
    // normalized với w <= 0 -> false
    expect(hasValidBoundingBox({ normalized: { x: 0.1, y: 0.1, w: 0, h: 0.35 } })).toBe(false);

    // 4. %
    expect(hasValidBoundingBox({ x: 10, y: 10, width: 80, height: 35 })).toBe(true);
  });
});

describe('getPanelRectCoords', () => {
  it('vẽ theo phần trăm khi box có pageWidthPx/pageHeightPx khác kích thước trang để không lệch', () => {
    // Box được lưu ở kích thước 1200x1800, nhưng trang thật là 300x420
    const rawBox = {
      x: 120, // 10% của 1200
      y: 180, // 10% của 1800
      width: 960, // 80% của 1200
      height: 630, // 35% của 1800
      pageWidthPx: 1200,
      pageHeightPx: 1800,
    };
    const parsedBox = {
      percentX: 10,
      percentY: 10,
      percentW: 80,
      percentH: 35,
      pixelX: 120,
      pixelY: 180,
      pixelW: 960,
      pixelH: 630,
    };

    const coords = getPanelRectCoords(parsedBox, rawBox, 300, 420);
    expect(coords).toEqual({
      x: 30,
      y: 42,
      width: 240,
      height: 147,
    });
  });

  it('dùng toạ độ pixel khi kích thước khớp hoặc không khai báo kích thước khác', () => {
    const rawBox = { x: 10, y: 20, width: 100, height: 150 };
    const parsedBox = {
      percentX: 10,
      percentY: 20,
      percentW: 50,
      percentH: 50,
      pixelX: 10,
      pixelY: 20,
      pixelW: 100,
      pixelH: 150,
    };

    const coords = getPanelRectCoords(parsedBox, rawBox, 300, 420);
    expect(coords).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 150,
    });
  });
});
