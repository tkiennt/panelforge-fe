import { describe, it, expect } from 'vitest';
import {
  getApprovablePageTasks,
  getTargetTaskForLayer,
  getApprovalBlockReason,
  getRequestChangesBlockReason,
  formatBlockReason,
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

    it('không có ô Chữ thì tắt lớp Chữ kèm lý do', () => {
      const pageTasks = [makeTask({ id: 't-ink', pipelineStageId: 'st-ink', status: 'Submitted' })];

      const result = getTargetTaskForLayer({
        pageTasks,
        stages: mockStages,
        layer: 'Lettering',
      });

      expect(result.task).toBeNull();
      expect(result.disabledReason?.code).toBe('NO_TARGET_TASK_FOR_LAYER');
      expect(result.disabledReason?.params?.layer).toBe('Lettering');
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
        't-1': { submittedByUserId: 'user-artist' },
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
          't-1': { submittedByUserId: 'user-submitter-guest' },
        },
      });
      expect(reason?.code).toBe('SELF_REVIEW');
    });

    it('chặn khi ô do người khác đang giữ khoá duyệt', () => {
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
      });
      expect(reason?.code).toBe('HELD_BY_OTHER');
      expect(reason?.params?.reviewerName).toBe('Minh Anh');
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
        't-1': { submittedByUserId: 'user-artist' },
      },
    };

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

    it('chặn khi targetTask do người khác đang duyệt', () => {
      const reason = getRequestChangesBlockReason({
        ...baseParams,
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

    it('hợp lệ khi đủ điều kiện', () => {
      expect(getRequestChangesBlockReason(baseParams)).toBeNull();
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
});
