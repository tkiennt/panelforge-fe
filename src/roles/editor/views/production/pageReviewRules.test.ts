import { describe, it, expect } from 'vitest';
import {
  getApprovableLetteringTask,
  getApprovablePageTasks,
  getTargetTaskForLayer,
  getApprovalBlockReason,
  getRequestChangesBlockReason,
  formatBlockReason,
  findNextReviewPage,
  isValidBoundingBox,
} from './pageReviewRules';
import type { StageTaskDto, TaskGridStageDto } from '@/types';

describe('pageReviewRules', () => {
  const mockStages: TaskGridStageDto[] = [
    {
      id: 'st-sketch',
      name: 'Phác thảo',
      stageOrder: 1,
      isApprovalGate: true,
      granularity: 'Page',
      isEnabled: true,
      allowedRole: 'Artist',
      prerequisiteStageIds: [],
    },
    {
      id: 'st-ink',
      name: 'Đi nét',
      stageOrder: 2,
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: true,
      allowedRole: 'Artist',
      prerequisiteStageIds: ['st-sketch'],
    },
    {
      id: 'st-letter',
      name: 'Chữ',
      stageOrder: 2,
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: true,
      allowedRole: 'Letterer',
      prerequisiteStageIds: ['st-sketch'],
    },
    {
      id: 'st-disabled',
      name: 'Tô màu (Tắt)',
      stageOrder: 3,
      isApprovalGate: false,
      granularity: 'Page',
      isEnabled: false,
      allowedRole: 'Artist',
      prerequisiteStageIds: ['st-ink'],
    },
  ];

  const makeTask = (overrides: Partial<StageTaskDto>): StageTaskDto => ({
    id: 'task-1',
    pipelineStageId: 'st-ink',
    pageId: 'page-1',
    status: 'Submitted',
    lotId: 'lot-1',
    assigneeUserId: null,
    isInputOutdated: false,
    isStartable: false,
    rowVersion: 1,
    ...overrides,
  });

  describe('getApprovablePageTasks', () => {
    it('lọc đúng các ô của trang, đang bật, chưa huỷ và ở Submitted hoặc UnderReview', () => {
      const tasks: StageTaskDto[] = [
        makeTask({ id: 't-1', pageId: 'page-1', status: 'Submitted', pipelineStageId: 'st-ink' }),
        makeTask({
          id: 't-2',
          pageId: 'page-1',
          status: 'UnderReview',
          pipelineStageId: 'st-letter',
        }),
        makeTask({ id: 't-3', pageId: 'page-1', status: 'InProgress', pipelineStageId: 'st-ink' }),
        makeTask({ id: 't-4', pageId: 'page-1', status: 'Cancelled', pipelineStageId: 'st-ink' }),
        makeTask({ id: 't-5', pageId: 'page-2', status: 'Submitted', pipelineStageId: 'st-ink' }),
        makeTask({
          id: 't-6',
          pageId: 'page-1',
          status: 'Submitted',
          pipelineStageId: 'st-disabled',
        }),
      ];

      const approvable = getApprovablePageTasks({
        tasks,
        pageId: 'page-1',
        stages: mockStages,
      });

      expect(approvable.map((t) => t.id)).toEqual(['t-1', 't-2']);
    });

    it('khi isGate1Review = true thì CHỈ duyệt ô Gate 1', () => {
      const tasks: StageTaskDto[] = [
        makeTask({
          id: 't-sketch',
          pageId: 'page-1',
          status: 'Submitted',
          pipelineStageId: 'st-sketch',
        }),
        makeTask({ id: 't-ink', pageId: 'page-1', status: 'Submitted', pipelineStageId: 'st-ink' }),
      ];

      const approvable = getApprovablePageTasks({
        tasks,
        pageId: 'page-1',
        stages: mockStages,
        isGate1Review: true,
        gate1StageId: 'st-sketch',
      });

      expect(approvable.map((t) => t.id)).toEqual(['t-sketch']);
    });
  });

  describe('getTargetTaskForLayer', () => {
    it('chọn đúng ô vẽ cho lớp Tranh (Artwork)', () => {
      const pageTasks = [
        makeTask({ id: 't-ink', pipelineStageId: 'st-ink', status: 'Submitted' }),
        makeTask({ id: 't-letter', pipelineStageId: 'st-letter', status: 'Submitted' }),
      ];

      const result = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Artwork',
      });

      expect(result.task?.id).toBe('t-ink');
      expect(result.backendLayer).toBe('Artwork');
      expect(result.disabledReason).toBeUndefined();
    });

    it('không chọn ô không chờ duyệt (Approved/InProgress), lớp bị tắt kèm lý do', () => {
      const pageTasks = [
        makeTask({ id: 't-ink', pipelineStageId: 'st-ink', status: 'Approved' }),
        makeTask({ id: 't-letter', pipelineStageId: 'st-letter', status: 'InProgress' }),
      ];

      const resultArt = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Artwork',
      });
      expect(resultArt.task).toBeNull();
      expect(resultArt.disabledReason?.code).toBe('NO_TARGET_TASK_FOR_LAYER');

      const resultLetter = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Lettering',
      });
      expect(resultLetter.task).toBeNull();
      expect(resultLetter.disabledReason?.code).toBe('NO_TARGET_TASK_FOR_LAYER');
    });

    it('áp dụng không chọn ô Approved cho cả Gate 1 (Layout)', () => {
      const pageTasks = [
        makeTask({ id: 't-sketch', pipelineStageId: 'st-sketch', status: 'Approved' }),
      ];

      const result = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Layout',
        isGate1Review: true,
        gate1StageId: 'st-sketch',
      });

      expect(result.task).toBeNull();
      expect(result.disabledReason?.code).toBe('NO_TARGET_TASK_FOR_LAYER');
      expect(result.disabledReason?.params?.layer).toBe('Layout');
    });

    it('duyệt Final: Ink đã tự duyệt, lớp Tranh gửi qua ô Letter đang chờ để backend trả riêng Ink', () => {
      const pageTasks = [
        makeTask({ id: 't-sketch', pipelineStageId: 'st-sketch', status: 'Approved' }),
        makeTask({ id: 't-ink', pipelineStageId: 'st-ink', status: 'Approved' }),
        makeTask({ id: 't-letter', pipelineStageId: 'st-letter', status: 'Submitted' }),
      ];

      const art = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Artwork',
        gate1StageId: 'st-sketch',
      });
      expect(art.task?.id).toBe('t-letter');
      expect(art.backendLayer).toBe('Artwork');

      const letter = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Lettering',
        gate1StageId: 'st-sketch',
      });
      expect(letter.task?.id).toBe('t-letter');
      expect(letter.backendLayer).toBe('Lettering');
    });

    it('chọn đúng ô chữ cho lớp Chữ (Lettering) theo allowedRole Letterer', () => {
      const pageTasks = [
        makeTask({ id: 't-ink', pipelineStageId: 'st-ink', status: 'Submitted' }),
        makeTask({ id: 't-letter', pipelineStageId: 'st-letter', status: 'Submitted' }),
      ];

      const result = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Lettering',
      });

      expect(result.task?.id).toBe('t-letter');
      expect(result.backendLayer).toBe('Lettering');
      expect(result.disabledReason).toBeUndefined();
    });

    it('trang chờ bố cục (Gate 1): chỉ có lớp Bố cục và gửi Artwork cho ô Gate 1', () => {
      const pageTasks = [
        makeTask({ id: 't-sketch', pipelineStageId: 'st-sketch', status: 'Submitted' }),
      ];

      const result = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Layout',
        isGate1Review: true,
        gate1StageId: 'st-sketch',
      });

      expect(result.task?.id).toBe('t-sketch');
      expect(result.backendLayer).toBe('Artwork');
      expect(result.disabledReason).toBeUndefined();
    });
  });

  describe('getApprovalBlockReason', () => {
    const baseParams = {
      chapterPhase: 'production',
      pageTasks: [makeTask({ id: 't-1', status: 'Submitted', lotId: 'lot-1' })],
      stages: mockStages,
      currentUserId: 'user-editor',
      lots: [{ id: 'lot-1', assigneeUserId: 'user-artist' }],
      pendingSubmissionsMap: {
        't-1': { status: 'known' as const, submittedByUserId: 'user-artist' },
      },
    };

    it('chặn khi dữ liệu đang tải hoặc lỗi', () => {
      expect(getApprovalBlockReason({ ...baseParams, isDataLoading: true })?.code).toBe(
        'DATA_LOADING',
      );
      expect(getApprovalBlockReason({ ...baseParams, isDataError: true })?.code).toBe('DATA_ERROR');
    });

    it('chặn khi chương không ở giai đoạn Sản xuất', () => {
      const reason = getApprovalBlockReason({ ...baseParams, chapterPhase: 'preProduction' });
      expect(reason?.code).toBe('CHAPTER_NOT_IN_PRODUCTION');
    });

    it('HELD_BY_OTHER được kiểm tra trước openChangeRequests và unsubmittedDrafts', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        pageTasks: [
          makeTask({
            status: 'UnderReview',
            reviewerUserId: 'user-other-editor',
          }),
        ],
        reviewerNamesMap: {
          'user-other-editor': 'Minh Anh',
        },
        openCrCount: 5,
        hasUnsubmittedDraft: true,
      });
      // Phải trả về HELD_BY_OTHER trước, không bị che bởi OPEN_CHANGE_REQUESTS
      expect(reason?.code).toBe('HELD_BY_OTHER');
      expect(reason?.params?.reviewerName).toBe('Minh Anh');
    });

    it('chặn khi còn phiếu sửa đang mở', () => {
      const reason = getApprovalBlockReason({ ...baseParams, openCrCount: 2 });
      expect(reason?.code).toBe('OPEN_CHANGE_REQUESTS');
      expect(reason?.params?.count).toBe(2);
    });

    it('chặn khi còn nháp chưa gửi', () => {
      const reason = getApprovalBlockReason({ ...baseParams, hasUnsubmittedDraft: true });
      expect(reason?.code).toBe('UNSUBMITTED_DRAFTS');
    });

    it('chặn khi trang chưa nộp hoặc đã duyệt hết', () => {
      expect(
        getApprovalBlockReason({
          ...baseParams,
          pageTasks: [makeTask({ status: 'InProgress' })],
        })?.code,
      ).toBe('NOT_SUBMITTED');

      expect(
        getApprovalBlockReason({
          ...baseParams,
          pageTasks: [makeTask({ status: 'Approved' })],
        })?.code,
      ).toBe('ALREADY_APPROVED');
    });

    it('chặn tự duyệt theo lô (lot assignee)', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        currentUserId: 'user-artist',
      });
      expect(reason?.code).toBe('SELF_REVIEW');
    });

    it('chặn tự duyệt theo người nộp (submittedByUserId) kể cả khi lô gán người khác', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        currentUserId: 'user-submitter-guest',
        lots: [{ id: 'lot-1', assigneeUserId: 'user-someone-else' }],
        pendingSubmissionsMap: {
          't-1': { status: 'known' as const, submittedByUserId: 'user-submitter-guest' },
        },
      });
      expect(reason?.code).toBe('SELF_REVIEW');
    });

    it('chặn khi đầu vào của ô bị lỗi thời (isInputOutdated)', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        pageTasks: [
          makeTask({
            status: 'Submitted',
            isInputOutdated: true,
          }),
        ],
      });
      expect(reason?.code).toBe('INPUT_OUTDATED');
    });

    it('chặn khi còn chờ công đoạn khác (awaitingSiblingStageName)', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        awaitingSiblingStageName: 'Chữ',
      });
      expect(reason?.code).toBe('AWAITING_SIBLING_STAGE');
      expect(reason?.params?.stageName).toBe('Chữ');
    });

    it('chặn khi còn khung chờ kiểm tra bóng thoại, trước yêu cầu sửa mở (BR-27.2)', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        balloonCheckCount: 2,
        openCrCount: 1,
      });
      expect(reason?.code).toBe('BALLOON_CHECK_PENDING');
      expect(reason?.params?.count).toBe(2);
    });

    it('tự duyệt vẫn được báo trước cờ bóng thoại', () => {
      const reason = getApprovalBlockReason({
        ...baseParams,
        balloonCheckCount: 1,
        currentUserId: 'user-artist',
      });
      expect(reason?.code).toBe('SELF_REVIEW');
    });

    it('trả về null khi mọi điều kiện hợp lệ để duyệt', () => {
      expect(getApprovalBlockReason(baseParams)).toBeNull();
    });
  });

  describe('getRequestChangesBlockReason', () => {
    const targetTask = makeTask({
      id: 't-1',
      status: 'Submitted',
      lotId: 'lot-1',
    });

    const baseParams = {
      chapterPhase: 'production',
      selectedPanelIds: ['p-1'],
      comment: 'Cần vẽ lại khuôn mặt',
      targetTask,
      currentUserId: 'user-editor',
      lots: [{ id: 'lot-1', assigneeUserId: 'user-artist' }],
      pendingSubmissionsMap: {
        't-1': { status: 'known' as const, submittedByUserId: 'user-artist' },
      },
    };

    it('HELD_BY_OTHER được kiểm tra trước NO_PANELS_SELECTED và EMPTY_COMMENT', () => {
      const reason = getRequestChangesBlockReason({
        ...baseParams,
        selectedPanelIds: [],
        comment: '',
        targetTask: makeTask({
          id: 't-1',
          status: 'UnderReview',
          reviewerUserId: 'user-other',
        }),
        reviewerNamesMap: { 'user-other': 'Tuấn Anh' },
      });
      expect(reason?.code).toBe('HELD_BY_OTHER');
      expect(reason?.params?.reviewerName).toBe('Tuấn Anh');
    });

    it('chặn khi chưa chọn khung', () => {
      expect(getRequestChangesBlockReason({ ...baseParams, selectedPanelIds: [] })?.code).toBe(
        'NO_PANELS_SELECTED',
      );
    });

    it('chặn khi chưa nhập nội dung nhận xét', () => {
      expect(getRequestChangesBlockReason({ ...baseParams, comment: '   ' })?.code).toBe(
        'EMPTY_COMMENT',
      );
    });

    it('chặn tự gửi yêu cầu sửa cho chính mình', () => {
      expect(
        getRequestChangesBlockReason({ ...baseParams, currentUserId: 'user-artist' })?.code,
      ).toBe('SELF_REVIEW');
    });

    it('hợp lệ khi đủ điều kiện', () => {
      expect(getRequestChangesBlockReason(baseParams)).toBeNull();
    });
  });

  describe('findNextReviewPage (quay vòng theo số trang)', () => {
    const pages = [
      { id: 'p-1', pageNumber: 1 },
      { id: 'p-2', pageNumber: 2 },
      { id: 'p-3', pageNumber: 3 },
      { id: 'p-4', pageNumber: 4 },
      { id: 'p-5', pageNumber: 5 },
    ];

    it('tìm trang sau trang hiện tại trước', () => {
      const next = findNextReviewPage(pages, 2, (p) => p.pageNumber === 4 || p.pageNumber === 1);
      expect(next).toBe(4);
    });

    it('nếu phía sau không có trang chờ duyệt thì quay vòng về đầu', () => {
      const next = findNextReviewPage(pages, 4, (p) => p.pageNumber === 1);
      expect(next).toBe(1);
    });

    it('không có trang nào chờ duyệt thì trả về undefined', () => {
      const next = findNextReviewPage(pages, 3, () => false);
      expect(next).toBeUndefined();
    });
  });

  describe('isValidBoundingBox', () => {
    it('nhận diện đúng toạ độ normalized hợp lệ', () => {
      expect(isValidBoundingBox('{"normalized":{"x":0.1,"y":0.1,"w":0.8,"h":0.35}}')).toBe(true);
    });

    it('từ chối normalized có toạ độ hỏng hoặc <= 0', () => {
      expect(isValidBoundingBox('{"normalized":{"x":0,"y":0,"w":0,"h":0}}')).toBe(false);
      expect(isValidBoundingBox('{"normalized":{"x":0.1,"y":0.1,"w":-1,"h":0.3}}')).toBe(false);
      expect(isValidBoundingBox('{"normalized":{"x":"a","y":0.1,"w":0.8,"h":0.3}}')).toBe(false);
    });

    it('nhận diện đúng toạ độ pixel hợp lệ', () => {
      expect(isValidBoundingBox('{"x":100,"y":100,"width":800,"height":600}')).toBe(true);
      expect(isValidBoundingBox('{"x":50,"y":50,"w":400,"h":300}')).toBe(true);
    });

    it('từ chối dữ liệu rỗng hoặc JSON sai', () => {
      expect(isValidBoundingBox(null)).toBe(false);
      expect(isValidBoundingBox('')).toBe(false);
      expect(isValidBoundingBox('not a json')).toBe(false);
      expect(isValidBoundingBox('{}')).toBe(false);
    });
  });

  describe('formatBlockReason', () => {
    it('dịch đúng các mã lý do qua hàm t()', () => {
      const mockT = (key: string, paramsOrDef?: any, def?: string) => {
        if (typeof paramsOrDef === 'string') return paramsOrDef;
        if (def) return def;
        return key;
      };

      expect(formatBlockReason({ code: 'SELF_REVIEW' }, mockT)).toBe('Bạn là người nộp trang này');
      expect(formatBlockReason({ code: 'OPEN_CHANGE_REQUESTS', params: { count: 3 } }, mockT)).toBe(
        'Còn 3 yêu cầu sửa mở',
      );
      expect(
        formatBlockReason({ code: 'HELD_BY_OTHER', params: { reviewerName: 'Hồng Đào' } }, mockT),
      ).toBe('Hồng Đào đang duyệt');
      expect(formatBlockReason(null, mockT)).toBeNull();
    });
  });

  describe('duyệt & trả sửa bóng thoại độc lập', () => {
    const stages = [
      {
        id: 's-pencil',
        name: 'Pencil',
        stageOrder: 1,
        isApprovalGate: true,
        allowedRole: 'Artist',
      },
      { id: 's-letter', name: 'Lettering', stageOrder: 2, allowedRole: 'Letterer' },
    ] as any;

    it('getApprovableLetteringTask trả về ô Chữ đang chờ duyệt ngay cả khi Gate 1 đang chờ', () => {
      const tasks = [
        makeTask({ id: 't-p', pageId: 'page-1', pipelineStageId: 's-pencil', status: 'Submitted' }),
        makeTask({ id: 't-l', pageId: 'page-1', pipelineStageId: 's-letter', status: 'Submitted' }),
      ];
      expect(
        getApprovableLetteringTask({ tasks, pageId: 'page-1', stages, gate1StageId: 's-pencil' })
          ?.id,
      ).toBe('t-l');
    });

    it('getTargetTaskForLayer vẫn chọn được ô Lettering khi isGate1Review = true', () => {
      const tasks = [
        makeTask({ id: 't-p', pageId: 'page-1', pipelineStageId: 's-pencil', status: 'Submitted' }),
        makeTask({ id: 't-l', pageId: 'page-1', pipelineStageId: 's-letter', status: 'Submitted' }),
      ];
      const res = getTargetTaskForLayer({
        pageTasks: tasks,
        stages,
        layer: 'Lettering',
        isGate1Review: true,
        gate1StageId: 's-pencil',
      });
      expect(res.task?.id).toBe('t-l');
      expect(res.backendLayer).toBe('Lettering');
    });

    it('Letter đã nộp, Ink còn đang làm: trả sửa lớp Chữ được dù Duyệt còn chờ Ink', () => {
      const tasks = [
        makeTask({ id: 't-p', pipelineStageId: 'st-sketch', status: 'Approved' }),
        makeTask({ id: 't-i', pipelineStageId: 'st-ink', status: 'InProgress', lotId: 'lot-a' }),
        makeTask({ id: 't-l', pipelineStageId: 'st-letter', status: 'Submitted', lotId: 'lot-l' }),
      ];
      const lots = [
        { id: 'lot-a', assigneeUserId: 'artist' },
        { id: 'lot-l', assigneeUserId: 'letterer' },
      ];
      const art = getTargetTaskForLayer({ pageTasks: tasks, stages: mockStages, layer: 'Artwork' });
      expect(art.task?.id).toBe('t-l');
      expect(art.backendLayer).toBe('Artwork');
      const target = getTargetTaskForLayer({
        pageTasks: tasks,
        stages: mockStages,
        layer: 'Lettering',
      });
      expect(target.task?.id).toBe('t-l');

      expect(
        getApprovalBlockReason({
          chapterPhase: 'production',
          pageTasks: tasks,
          stages: mockStages,
          currentUserId: 'editor',
          lots,
          awaitingSiblingStageName: 'Đi nét',
        })?.code,
      ).toBe('AWAITING_SIBLING_STAGE');
      const base = {
        chapterPhase: 'production',
        selectedPanelIds: ['panel-1'],
        comment: 'Thoại tràn bóng',
        targetTask: target.task,
        lots,
      };
      expect(getRequestChangesBlockReason({ ...base, currentUserId: 'editor' })).toBeNull();
      expect(getRequestChangesBlockReason({ ...base, currentUserId: 'letterer' })?.code).toBe(
        'SELF_REVIEW',
      );
    });
  });
});
