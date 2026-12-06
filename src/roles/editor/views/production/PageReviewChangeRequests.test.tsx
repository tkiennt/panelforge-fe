import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PageReviewPanel, type PageReviewPanelProps } from './PageReviewPanel';
import { assignmentService } from '@/services/assignment.service';
import * as disputeAdapter from '@/services/pending/changeRequestDispute.adapter';
import { I18nProvider } from '@/lib/i18n';
import { ToastProvider } from '@/shared/context/ToastContext';
import type { ChangeRequestDto, ConsistencyFindingDto } from '@/types/pipeline';
import type { PanelDto } from '@/types';

const featureFlags = vi.hoisted(() => ({ crKeep: true }));
vi.mock('@/config/features', () => ({ features: featureFlags }));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    rejectChangeRequest: vi.fn(),
    keepChangeRequest: vi.fn(),
    verifyChangeRequest: vi.fn(),
    reopenChangeRequest: vi.fn(),
    triageConsistencyFinding: vi.fn(),
    getChangeRequests: vi.fn(),
    getConsistencyFindings: vi.fn(),
  },
  extractError: vi.fn(
    (err: any, fallback: string) => err?.response?.data?.message || err?.message || fallback,
  ),
}));

describe('PageReviewChangeRequests', () => {
  let queryClient: QueryClient;

  const mockPanels: PanelDto[] = [
    {
      id: 'panel-1',
      pageId: 'page-1',
      panelNumber: 1,
      readingOrder: 0,
      boundingBox: '0,0,100,100',
      createdAt: '2026-11-27T10:00:00Z',
    },
    {
      id: 'panel-2',
      pageId: 'page-1',
      panelNumber: 2,
      readingOrder: 1,
      boundingBox: '0,100,100,200',
      createdAt: '2026-11-27T10:00:00Z',
    },
  ];

  const panelNumberMap = new Map<string, number>([
    ['panel-1', 1],
    ['panel-2', 2],
  ]);

  const memberNamesMap = new Map<string, string>([
    ['user-artist', 'Minh Anh'],
    ['user-letterer', 'Tuấn Anh'],
  ]);

  const defaultProps: PageReviewPanelProps = {
    pageNumber: 1,
    panels: mockPanels,
    selectedPanelIds: [],
    onSelectPanel: vi.fn(),
    selectedLayer: 'Artwork',
    onLayerChange: vi.fn(),
    comment: '',
    onCommentChange: vi.fn(),
    isGate1Review: false,
    canReview: true,
    isSubmitting: false,
    approvalBlockText: null,
    approvalBlockReason: null,
    requestChangesBlockText: null,
    requestChangesBlockReason: null,
    approvableStagesText: 'Đi nét',
    onApprove: vi.fn(),
    onRequestChanges: vi.fn(),
    changeRequests: [],
    v3ReworkTasks: [],
    totalPageOpenCount: 0,
    isCrLoading: false,
    isCrError: false,
    isTaskGridError: false,
    onRetryCr: vi.fn(),
    panelNumberMap,
    onOpenHistory: vi.fn(),
    currentPhase: 'production',
    chapterId: 'chapter-1',
    workspaceId: 'ws-1',
    seriesId: 'series-1',
    currentUserId: 'user-editor',
    workspaceRole: 'Editor',
    memberNamesMap,
    consistencyFindings: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  afterEach(() => {
    featureFlags.crKeep = true;
  });

  const renderPanel = (props: Partial<PageReviewPanelProps> = {}) => {
    return render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <ToastProvider>
              <PageReviewPanel {...defaultProps} {...props} />
            </ToastProvider>
          </I18nProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
  };

  it('1. Mỗi trạng thái hiện đúng nút; chỉ xem không có nút', () => {
    const crOpen: ChangeRequestDto = {
      id: 'cr-open',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Sửa nét mặt nhân vật',
      status: 'Open',
      createdAt: '2026-11-27T10:00:00Z',
      panelId: 'panel-1',
      layer: 'Artwork',
    };

    const crResolved: ChangeRequestDto = {
      id: 'cr-resolved',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Đã vẽ lại mắt',
      status: 'Resolved',
      createdAt: '2026-11-27T10:00:00Z',
      panelId: 'panel-2',
      layer: 'Artwork',
    };

    const crVerified: ChangeRequestDto = {
      id: 'cr-verified',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Phiếu đã xác nhận',
      status: 'Verified',
      createdAt: '2026-11-27T10:00:00Z',
    };

    // Khi canReview = true:
    const { unmount } = renderPanel({
      changeRequests: [crOpen, crResolved, crVerified],
      canReview: true,
    });

    // crOpen hiện nút "Bỏ yêu cầu"
    const openCard = screen.getByTestId('cr-item-cr-open');
    expect(within(openCard).getByText('Bỏ yêu cầu')).toBeInTheDocument();

    // crResolved hiện nút "Đạt, đóng" và "Chưa đạt"
    const resolvedCard = screen.getByTestId('cr-item-cr-resolved');
    expect(within(resolvedCard).getByText('Đạt, đóng')).toBeInTheDocument();
    expect(within(resolvedCard).getByText('Chưa đạt')).toBeInTheDocument();

    // crVerified gập trong "Đã đóng (1)"
    expect(screen.getByText('Đã đóng (1)')).toBeInTheDocument();

    unmount();

    // Khi canReview = false (chỉ xem): không có nút hành động nào
    renderPanel({
      changeRequests: [crOpen, crResolved, crVerified],
      canReview: false,
    });

    expect(screen.queryByText('Bỏ yêu cầu')).not.toBeInTheDocument();
    expect(screen.queryByText('Đạt, đóng')).not.toBeInTheDocument();
    expect(screen.queryByText('Chưa đạt')).not.toBeInTheDocument();
  });

  it('2. Bỏ yêu cầu / Chưa đạt thiếu lý do không gửi; đủ lý do gọi đúng service với đúng tham số; thành công làm mới dữ liệu', async () => {
    const crOpen: ChangeRequestDto = {
      id: 'cr-open',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Sửa nét mặt',
      status: 'Open',
      createdAt: '2026-11-27T10:00:00Z',
      panelId: 'panel-1',
    };

    const crResolved: ChangeRequestDto = {
      id: 'cr-resolved',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Đã vẽ lại',
      status: 'Resolved',
      createdAt: '2026-11-27T10:00:00Z',
    };

    vi.mocked(assignmentService.rejectChangeRequest).mockResolvedValueOnce({
      ...crOpen,
      status: 'Rejected',
    });
    vi.mocked(assignmentService.reopenChangeRequest).mockResolvedValueOnce({
      ...crResolved,
      status: 'Open',
    });
    vi.mocked(assignmentService.verifyChangeRequest).mockResolvedValueOnce({
      ...crResolved,
      status: 'Verified',
    });

    renderPanel({
      changeRequests: [crOpen, crResolved],
      canReview: true,
    });

    // Test "Bỏ yêu cầu"
    const openCard = screen.getByTestId('cr-item-cr-open');
    fireEvent.click(within(openCard).getByText('Bỏ yêu cầu'));
    expect(within(openCard).getByText('Lý do bỏ yêu cầu sửa')).toBeInTheDocument();

    const textareasReject = within(openCard).getByRole('textbox');
    const submitRejectBtn = within(openCard).getByRole('button', { name: 'Bỏ yêu cầu' });
    expect(submitRejectBtn).toBeDisabled();

    // Nhập lý do và gửi
    fireEvent.change(textareasReject, { target: { value: 'Không cần sửa nữa' } });
    expect(submitRejectBtn).not.toBeDisabled();
    fireEvent.click(submitRejectBtn);

    await waitFor(() => {
      expect(assignmentService.rejectChangeRequest).toHaveBeenCalledWith(
        'chapter-1',
        'cr-open',
        'Không cần sửa nữa',
      );
    });

    // Test "Đạt, đóng" trên crResolved
    const resolvedCard = screen.getByTestId('cr-item-cr-resolved');
    fireEvent.click(within(resolvedCard).getByText('Đạt, đóng'));
    await waitFor(() => {
      expect(assignmentService.verifyChangeRequest).toHaveBeenCalledWith(
        'chapter-1',
        'cr-resolved',
        'Đạt',
      );
    });

    // Test "Chưa đạt" trên crResolved
    fireEvent.click(within(resolvedCard).getByText('Chưa đạt'));
    expect(
      within(resolvedCard).getByText('Lý do chưa đạt (mở lại yêu cầu sửa)'),
    ).toBeInTheDocument();

    const textareaReopen = within(resolvedCard).getByRole('textbox');
    const submitReopenBtn = within(resolvedCard).getByRole('button', { name: 'Chưa đạt' });
    expect(submitReopenBtn).toBeDisabled();

    fireEvent.change(textareaReopen, { target: { value: 'Mắt vẫn lệch' } });
    expect(submitReopenBtn).not.toBeDisabled();
    fireEvent.click(submitReopenBtn);

    await waitFor(() => {
      expect(assignmentService.reopenChangeRequest).toHaveBeenCalledWith(
        'chapter-1',
        'cr-resolved',
        'Mắt vẫn lệch',
      );
    });
  });

  it('3. 409 → tải lại + thông báo; 403 → hiện lý do', async () => {
    const crOpen: ChangeRequestDto = {
      id: 'cr-open',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Sửa nét mặt',
      status: 'Open',
      createdAt: '2026-11-27T10:00:00Z',
    };

    const crResolved: ChangeRequestDto = {
      id: 'cr-resolved',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Đã vẽ lại',
      status: 'Resolved',
      createdAt: '2026-11-27T10:00:00Z',
    };

    const retryCrSpy = vi.fn();

    // Mock 409 Conflict trên rejectChangeRequest
    // Service ném Error có `status` (xem assignment.service.ts)
    vi.mocked(assignmentService.rejectChangeRequest).mockRejectedValueOnce(
      Object.assign(new Error('Phiếu đã bị sửa bởi người khác'), { status: 409 }),
    );

    // Mock 403 Forbidden trên verifyChangeRequest
    vi.mocked(assignmentService.verifyChangeRequest).mockRejectedValueOnce(
      Object.assign(new Error('Không thể tự xác minh yêu cầu sửa của chính mình.'), {
        status: 403,
      }),
    );

    renderPanel({
      changeRequests: [crOpen, crResolved],
      canReview: true,
      onRetryCr: retryCrSpy,
    });

    // Bấm Bỏ yêu cầu và confirm -> 409
    const openCard = screen.getByTestId('cr-item-cr-open');
    fireEvent.click(within(openCard).getByText('Bỏ yêu cầu'));
    const textarea = within(openCard).getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'Bỏ phiếu' } });
    const submitBtn = within(openCard).getByRole('button', { name: 'Bỏ yêu cầu' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(retryCrSpy).toHaveBeenCalled();
      expect(screen.getByTestId('backend-error-notice')).toHaveTextContent(
        'Dữ liệu vừa thay đổi, đã tải lại',
      );
    });

    // Bấm Đạt, đóng -> 403
    const resolvedCard = screen.getByTestId('cr-item-cr-resolved');
    fireEvent.click(within(resolvedCard).getByText('Đạt, đóng'));

    await waitFor(() => {
      expect(screen.getByTestId('backend-error-notice')).toHaveTextContent(
        'Không thể tự xác minh yêu cầu sửa của chính mình.',
      );
    });
  });

  it('4. Còn phiếu Open → Duyệt bị khoá đúng lý do', () => {
    // Khi có approvalBlockReason với count = 1
    renderPanel({
      approvalBlockReason: { code: 'OPEN_CHANGE_REQUESTS', params: { count: 1 } },
      approvalBlockText: 'Còn 1 yêu cầu sửa mở',
      canReview: true,
    });

    const approveBtn = screen.getByRole('button', { name: 'Duyệt trang' });
    expect(approveBtn).toBeDisabled();
    expect(screen.getByTestId('approval-block-reason')).toHaveTextContent('Còn 1 yêu cầu sửa mở');
  });

  it('5. Tranh luận: mặc định không hiện; mock bật thì hiện chip + 2 nút; "Giữ yêu cầu" gọi keepChangeRequest', async () => {
    const crOpen: ChangeRequestDto = {
      id: 'cr-open',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Thiếu vết sẹo má trái',
      status: 'Open',
      createdAt: '2026-11-27T10:00:00Z',
    };

    // Mặc định: không tranh luận
    const { unmount } = renderPanel({
      changeRequests: [crOpen],
      canReview: true,
    });

    expect(screen.queryByTestId('dispute-note')).not.toBeInTheDocument();
    expect(screen.queryByText('Bị phản đối')).not.toBeInTheDocument();
    expect(screen.queryByText('Đồng ý, đóng')).not.toBeInTheDocument();
    expect(screen.queryByText('Giữ yêu cầu')).not.toBeInTheDocument();
    expect(screen.getByText('Bỏ yêu cầu')).toBeInTheDocument();

    unmount();

    // Bật tranh luận qua spy getDisputeInfo
    vi.spyOn(disputeAdapter, 'getDisputeInfo').mockReturnValue({
      isDisputed: true,
      disputeReason: 'Thiếu vết sẹo má trái · Minh Anh: sẹo chỉ có từ Ch.12',
      disputedAt: '2026-11-27T12:00:00Z',
      disputeRound: 1,
    });

    renderPanel({
      changeRequests: [crOpen],
      canReview: true,
    });

    const card = screen.getByTestId('cr-item-cr-open');

    // Hiện chip "Bị phản đối" và ghi chú phản đối
    expect(within(card).getByText('Bị phản đối')).toBeInTheDocument();
    expect(screen.getByTestId('dispute-note')).toHaveTextContent(
      'Thiếu vết sẹo má trái · Minh Anh: sẹo chỉ có từ Ch.12',
    );

    // Hiện 2 nút: "Đồng ý, đóng" và "Giữ yêu cầu"
    expect(within(card).getByText('Đồng ý, đóng')).toBeInTheDocument();
    expect(within(card).getByText('Giữ yêu cầu')).toBeInTheDocument();

    // Bấm "Đồng ý, đóng" -> mở ReasonForm với initialValue "Đồng ý với phản đối"
    fireEvent.click(within(card).getByText('Đồng ý, đóng'));
    const textarea = within(card).getByRole('textbox') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Đồng ý với phản đối');

    // Confirm "Đồng ý, đóng" gọi rejectChangeRequest
    vi.mocked(assignmentService.rejectChangeRequest).mockResolvedValueOnce({
      ...crOpen,
      status: 'Rejected',
    });
    const confirmAgreeBtn = within(card).getByRole('button', { name: 'Đồng ý, đóng' });
    fireEvent.click(confirmAgreeBtn);

    await waitFor(() => {
      expect(assignmentService.rejectChangeRequest).toHaveBeenCalledWith(
        'chapter-1',
        'cr-open',
        'Đồng ý với phản đối',
      );
    });

    await waitFor(() => {
      expect(within(card).getByText('Giữ yêu cầu')).toBeInTheDocument();
    });

    // Bấm "Giữ yêu cầu" -> mở ReasonForm, confirm gọi keepChangeRequest
    vi.mocked(assignmentService.keepChangeRequest).mockResolvedValueOnce({
      ...crOpen,
      status: 'Open',
    });
    fireEvent.click(within(card).getByText('Giữ yêu cầu'));
    const textareaKeep = within(card).getByRole('textbox');
    fireEvent.change(textareaKeep, { target: { value: 'Vẫn yêu cầu sửa' } });
    const confirmKeepBtn = within(card).getByRole('button', { name: 'Giữ yêu cầu' });
    fireEvent.click(confirmKeepBtn);

    await waitFor(() => {
      expect(assignmentService.keepChangeRequest).toHaveBeenCalledWith(
        'chapter-1',
        'cr-open',
        'Vẫn yêu cầu sửa',
      );
    });
  });

  it('5b. Cờ crKeep tắt: chỉ còn "Đồng ý, đóng" và dòng giải thích', () => {
    featureFlags.crKeep = false;
    const crOpen: ChangeRequestDto = {
      id: 'cr-open',
      assignmentId: 'task-1',
      chapterId: 'chapter-1',
      responsibleUserId: 'user-artist',
      createdByUserId: 'user-editor',
      description: 'Sai màu tóc',
      status: 'Open',
      createdAt: '2026-11-27T10:00:00Z',
    };
    vi.spyOn(disputeAdapter, 'getDisputeInfo').mockReturnValue({
      isDisputed: true,
      disputeReason: 'Sai màu tóc',
      disputedAt: '2026-11-27T12:00:00Z',
      disputeRound: 2,
    });

    renderPanel({ changeRequests: [crOpen], canReview: true });

    const card = screen.getByTestId('cr-item-cr-open');
    expect(within(card).getByText('Đồng ý, đóng')).toBeInTheDocument();
    expect(within(card).queryByText('Giữ yêu cầu')).not.toBeInTheDocument();
    expect(within(card).getByTestId('keep-cr-disabled-hint')).toBeInTheDocument();
    expect(within(card).getByTestId('dispute-note')).toHaveTextContent('Vòng tranh luận 2');
  });

  it('6. Kiểm tra nhất quán: Bỏ qua/Cần làm rõ bắt buộc lý do, gọi đúng service', async () => {
    const finding1: ConsistencyFindingDto = {
      id: 'f-1',
      chapterId: 'chapter-1',
      ruleCode: 'SPEAKER_MISSING',
      severity: 'Warning',
      message: 'Thiếu người nói ở bóng thoại',
      status: 'Open',
      lastDetectedAt: '2026-11-27T10:00:00Z',
      createdAt: '2026-11-27T10:00:00Z',
    };

    vi.mocked(assignmentService.triageConsistencyFinding).mockResolvedValueOnce({
      ...finding1,
      status: 'Confirmed',
    });
    vi.mocked(assignmentService.triageConsistencyFinding).mockResolvedValueOnce({
      ...finding1,
      status: 'Rejected',
    });
    vi.mocked(assignmentService.triageConsistencyFinding).mockResolvedValueOnce({
      ...finding1,
      status: 'Ignored',
    });
    vi.mocked(assignmentService.triageConsistencyFinding).mockResolvedValueOnce({
      ...finding1,
      status: 'NeedsClarification',
    });

    renderPanel({
      consistencyFindings: [finding1],
      findingFrameMap: new Map([['f-1', 1]]),
      canReview: true,
    });

    const findingCard = screen.getByTestId('finding-item-f-1');

    expect(screen.getByText('Kiểm tra nhất quán (1)')).toBeInTheDocument();
    expect(within(findingCard).getByText('SPEAKER_MISSING')).toBeInTheDocument();
    expect(within(findingCard).getByText('K1')).toBeInTheDocument();

    // 1. Xác nhận
    fireEvent.click(within(findingCard).getByText('Xác nhận'));
    await waitFor(() => {
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'chapter-1',
        'f-1',
        'Confirmed',
        undefined,
      );
    });

    // 2. Bác bỏ
    fireEvent.click(within(findingCard).getByText('Bác bỏ'));
    await waitFor(() => {
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'chapter-1',
        'f-1',
        'Rejected',
        undefined,
      );
    });

    // 3. Bỏ qua: bắt buộc lý do
    fireEvent.click(within(findingCard).getByText('Bỏ qua'));
    expect(within(findingCard).getByText('Lý do bỏ qua phát hiện (BR-21)')).toBeInTheDocument();

    const textareaIgnore = within(findingCard).getByRole('textbox');
    const submitIgnoreBtn = within(findingCard).getByRole('button', { name: 'Bỏ qua' });
    expect(submitIgnoreBtn).toBeDisabled();

    fireEvent.change(textareaIgnore, { target: { value: 'Bóng thoại độc thoại nội tâm' } });
    expect(submitIgnoreBtn).not.toBeDisabled();
    fireEvent.click(submitIgnoreBtn);

    await waitFor(() => {
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'chapter-1',
        'f-1',
        'Ignored',
        'Bóng thoại độc thoại nội tâm',
      );
    });

    await waitFor(() => {
      expect(within(findingCard).getByText('Cần làm rõ')).toBeInTheDocument();
    });

    // 4. Cần làm rõ: bắt buộc câu hỏi
    fireEvent.click(within(findingCard).getByText('Cần làm rõ'));
    expect(within(findingCard).getByText('Nội dung cần làm rõ / câu hỏi')).toBeInTheDocument();

    const textareaClarify = within(findingCard).getByRole('textbox');
    const submitClarifyBtn = within(findingCard).getByRole('button', { name: 'Cần làm rõ' });
    expect(submitClarifyBtn).toBeDisabled();

    fireEvent.change(textareaClarify, { target: { value: 'Ai nói câu này?' } });
    expect(submitClarifyBtn).not.toBeDisabled();
    fireEvent.click(submitClarifyBtn);

    await waitFor(() => {
      expect(assignmentService.triageConsistencyFinding).toHaveBeenCalledWith(
        'chapter-1',
        'f-1',
        'NeedsClarification',
        'Ai nói câu này?',
      );
    });
  });

  it('hiện nút Duyệt bóng thoại riêng và mở chọn lớp Chữ kể cả khi đang duyệt bố cục (Gate 1)', () => {
    const onApproveLettering = vi.fn();
    const onLayerChange = vi.fn();
    renderPanel({
      isGate1Review: true,
      canApproveLettering: true,
      onApproveLettering,
      onLayerChange,
    });

    const layerContainer = screen.getByTestId('layer-selection-container');
    expect(within(layerContainer).getByText('Bố cục')).toBeInTheDocument();
    const letterBtn = within(layerContainer).getByText('Chữ');
    fireEvent.click(letterBtn);
    expect(onLayerChange).toHaveBeenCalledWith('Lettering');

    const approveLetteringBtn = screen.getByTestId('approve-lettering-btn');
    fireEvent.click(approveLetteringBtn);
    expect(onApproveLettering).toHaveBeenCalledTimes(1);
  });
});
