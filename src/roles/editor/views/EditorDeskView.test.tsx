import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { EditorDeskView } from './EditorDeskView';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { EditorReviewQueueItemDto } from '@/types';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const sampleItem = (
  overrides: Partial<EditorReviewQueueItemDto> = {},
): EditorReviewQueueItemDto => ({
  assignmentId: 'asg-001',
  chapterId: 'chap-101',
  chapterNumber: 12,
  chapterTitle: 'Trận Chiến Ở Đền Thờ',
  seriesId: 'series-001',
  seriesTitle: 'Đại Chiến Thần Binh',
  pipelineStageId: 'stg-storyboard',
  stageName: 'Storyboard',
  stageSlug: 'storyboard',
  stageOrder: 1,
  stageColorCode: '#9333EA',
  gate: 'gate1',
  status: 'Submitted',
  entityType: 'Page',
  targetEntityId: 'page-004',
  scopeLabel: 'Trang 4',
  assigneeUserId: 'usr-artist-1',
  assigneeName: 'Hoạ sĩ Tuấn',
  assigneeAvatarUrl: null,
  latestSubmissionId: 'sub-001',
  submissionAttempt: 1,
  submittedAt: '2026-11-10T08:30:00Z',
  isSelfSubmission: false,
  openChangeRequestsCount: 0,
  dueDate: '2026-11-15T00:00:00Z',
  priority: 'High',
  createdAt: '2026-11-09T00:00:00Z',
  artworkReferenceIds: ['art-001'],
  ...overrides,
});

const LocationConsumer: React.FC = () => {
  const location = useLocation();
  return <div data-testid='current-search'>{location.search}</div>;
};

const renderView = (props: Partial<React.ComponentProps<typeof EditorDeskView>> = {}) =>
  render(
    <MemoryRouter initialEntries={['/workspaces/ws-1/series/series-001/editor/desk']}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/editor/desk'
          element={<EditorDeskView workspaceRole='EDITOR' {...props} />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('EditorDeskView Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockNavigate.mockClear();
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([]);
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue(null as any);
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
      items: [],
      totalCount: 0,
      page: 1,
      pageSize: 100,
    } as any);
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue(null as any);
  });

  it('renders loading state initially and then displays queue items', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([
      sampleItem(),
      sampleItem({
        assignmentId: 'asg-002',
        chapterNumber: 12,
        stageName: 'Mực & Thoại',
        stageSlug: 'letter',
        scopeLabel: 'Trang 5',
        status: 'UnderReview',
      }),
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 'series-001',
      title: 'Đại Chiến Thần Binh',
    } as any);

    renderView();

    expect(screen.getByText(/Đang nạp hàng đợi duyệt bài của Editor/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Kiểm tra & Hiệu đính/i)).toBeInTheDocument();
      expect(screen.getByText('Trang 4')).toBeInTheDocument();
      expect(screen.getByText('Trang 5')).toBeInTheDocument();
    });

    // Check Stage Badges
    expect(screen.getAllByText('Storyboard').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Mực & Thoại').length).toBeGreaterThanOrEqual(1);
  });

  it('hiển thị số đếm hàng đợi trên các nút lọc gate và trạng thái các mục duyệt (không còn dải KPI trên header)', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([
      sampleItem({ status: 'Submitted' }),
      sampleItem({
        assignmentId: 'asg-002',
        status: 'UnderReview',
      }),
      sampleItem({
        assignmentId: 'asg-003',
        status: 'Submitted',
        isSelfSubmission: true,
      }),
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getAllByText(/Chờ mở duyệt/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Đang thẩm định/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Quy tắc 4 mắt \(BR-26\)/i)).toBeInTheDocument();
    });

    // Count checks on phase tabs
    expect(screen.getByTestId('editor-phase-pre')).toHaveTextContent(/Tiền kỳ \(0\)/i);
    expect(screen.getByTestId('editor-phase-in')).toHaveTextContent(/Sản xuất \(3\)/i);
    expect(screen.getByTestId('editor-phase-post')).toHaveTextContent(/Hậu kỳ \(0\)/i);
  });

  it('enforces Rule BR-26 Anti-Self-Approval by locking self-submitted assignments', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([
      sampleItem({
        assignmentId: 'asg-self',
        isSelfSubmission: true,
        scopeLabel: 'Trang 1 Bản Vẽ Tự Làm',
      }),
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Trang 1 Bản Vẽ Tự Làm')).toBeInTheDocument();
    });

    // Verify warning banner is displayed
    expect(screen.getByText(/Quy tắc 4 mắt \(BR-26\)/i)).toBeInTheDocument();

    // Verify button is disabled with lock text
    const lockedBtn = screen.getByRole('button', {
      name: /Khóa: Cần Editor khác duyệt/i,
    });
    expect(lockedBtn).toBeInTheDocument();
    expect(lockedBtn).toBeDisabled();

    // Ensure clicking locked button does nothing
    fireEvent.click(lockedBtn);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('allows opening review for non-self submissions and transitions to review screen', async () => {
    const item = sampleItem({
      assignmentId: 'asg-open-me',
      chapterId: 'chap-101',
      status: 'Submitted',
      isSelfSubmission: false,
    });
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([item]);
    vi.spyOn(assignmentService, 'openReview').mockResolvedValue({} as any);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    const onShowToast = vi.fn();
    renderView({ onShowToast });

    await waitFor(() => {
      expect(screen.getByText('Trang 4')).toBeInTheDocument();
    });

    const openBtn = screen.getByRole('button', { name: /Mở Thẩm Định/i });
    expect(openBtn).toBeInTheDocument();
    expect(openBtn).not.toBeDisabled();

    fireEvent.click(openBtn);

    await waitFor(() => {
      expect(assignmentService.openReview).toHaveBeenCalledWith('chap-101', 'asg-open-me');
      expect(mockNavigate).toHaveBeenCalledWith(
        '/workspaces/ws-1/series/series-001/chapters/chap-101/review/asg-open-me',
      );
      expect(onShowToast).toHaveBeenCalledWith(
        'Bắt đầu thẩm định',
        expect.stringContaining('Trang 4'),
      );
    });
  });

  it('allows continuing review directly for UnderReview assignments without calling openReview', async () => {
    const item = sampleItem({
      assignmentId: 'asg-under-review',
      status: 'UnderReview',
      isSelfSubmission: false,
    });
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([item]);
    const openReviewSpy = vi.spyOn(assignmentService, 'openReview');
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Trang 4')).toBeInTheDocument();
    });

    const continueBtn = screen.getByRole('button', { name: /Tiếp tục thẩm định/i });
    expect(continueBtn).toBeInTheDocument();

    fireEvent.click(continueBtn);

    expect(openReviewSpy).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/series-001/chapters/chap-101/review/asg-under-review',
    );
  });

  it('chuyển đổi 3 tab giai đoạn Tiền kỳ / Sản xuất / Hậu kỳ, cập nhật query ?phase= và nội dung tương ứng', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([sampleItem()]);
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
      items: [
        {
          id: 'chap-pre-1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          scriptStatus: 'InReview',
          scriptSubmittedAt: '2026-11-20T10:00:00Z',
        },
      ],
      totalCount: 1,
      page: 1,
      pageSize: 100,
    } as any);
    vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue({
      entries: [
        {
          id: 'bible-1',
          effectiveRevision: {
            isLocked: false,
            reviewStatus: 'ConceptSubmitted',
          },
        },
      ],
    } as any);
    vi.spyOn(assignmentService, 'getSeriesReviewStats').mockResolvedValue({
      seriesId: 'series-001',
      generatedAt: '2026-11-28T12:00:00Z',
      decisions: [],
      chapters: [
        {
          chapterId: 'chap-post-1',
          chapterNumber: 10,
          title: 'Ấn bản Anh ngữ',
          status: 'InProduction',
          scriptStatus: 'Frozen',
          waitingReview: 0,
          inReview: 0,
          openChangeRequests: 0,
          resolvedChangeRequests: 0,
          verifiedChangeRequests: 0,
          overdueChangeRequests: 0,
          openFindings: 0,
          blockingFindings: 0,
          approved: 5,
          rejected: 0,
          firstPassApproved: 5,
          tasksTotal: 5,
          tasksApproved: 5,
          editionsInReview: 2,
        },
        {
          chapterId: 'chap-post-2',
          chapterNumber: 11,
          title: 'Chương hoàn tất',
          status: 'ChapterApproved',
          scriptStatus: 'Frozen',
          waitingReview: 0,
          inReview: 0,
          openChangeRequests: 0,
          resolvedChangeRequests: 0,
          verifiedChangeRequests: 0,
          overdueChangeRequests: 0,
          openFindings: 0,
          blockingFindings: 0,
          approved: 8,
          rejected: 0,
          firstPassApproved: 8,
          tasksTotal: 8,
          tasksApproved: 8,
          editionsInReview: 0,
        },
      ],
    } as any);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/series-001/editor/desk']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/editor/desk'
            element={
              <>
                <EditorDeskView workspaceRole='EDITOR' />
                <LocationConsumer />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Trang 4')).toBeInTheDocument();
    });

    const preTab = screen.getByTestId('editor-phase-pre');
    const inTab = screen.getByTestId('editor-phase-in');
    const postTab = screen.getByTestId('editor-phase-post');

    // Counts: Tiền kỳ = 1 script + 1 concept = 2, Sản xuất = 1, Hậu kỳ = 2 editions
    expect(preTab).toHaveTextContent(/Tiền kỳ \(2\)/i);
    expect(inTab).toHaveTextContent(/Sản xuất \(1\)/i);
    expect(postTab).toHaveTextContent(/Hậu kỳ \(2\)/i);

    // Default tab when inCount > 0 is 'in'
    expect(inTab).toHaveAttribute('aria-selected', 'true');
    expect(preTab).toHaveAttribute('aria-selected', 'false');
    expect(postTab).toHaveAttribute('aria-selected', 'false');

    // Chuyển sang Tiền kỳ
    fireEvent.click(preTab);
    await waitFor(() => {
      expect(preTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('current-search')).toHaveTextContent('?phase=pre');
      expect(screen.getByTestId('scripts-in-review')).toBeInTheDocument();
      expect(screen.getByTestId('concept-bible-pending-row')).toHaveTextContent(
        /Concept Bible chờ xác nhận \(1\)/i,
      );
    });

    // Chuyển sang Hậu kỳ
    fireEvent.click(postTab);
    await waitFor(() => {
      expect(postTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('current-search')).toHaveTextContent('?phase=post');
      expect(screen.getByTestId('editions-in-review')).toBeInTheDocument();
      expect(screen.getByTestId('edition-review-chapter-chap-post-1')).toHaveTextContent(
        /Chương 10: 2 bản dịch chờ duyệt/i,
      );
      expect(screen.getByTestId('chapter-close-badge-chap-post-1')).toHaveTextContent(
        /Chờ Producer chốt chương/i,
      );
      expect(screen.getByTestId('chapter-close-badge-chap-post-2')).toHaveTextContent(
        /Đã chốt, chờ bàn giao/i,
      );
    });

    // Chuyển lại Sản xuất
    fireEvent.click(inTab);
    await waitFor(() => {
      expect(inTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByTestId('current-search')).toHaveTextContent('?phase=in');
      expect(screen.getByText('Trang 4')).toBeInTheDocument();
    });
  });

  it('displays empty state when queue is empty', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Hàng Đợi Thẩm Định Đang Sạch (Inbox Zero)')).toBeInTheDocument();
    });
  });

  it('Lát cắt 4 (Clean Cutover): đọc hàng đợi từ getTaskGridReviewQueue, khoá tự duyệt BR-06 và cho Duyệt / Yêu cầu sửa ô Lưới V3 khi đang được chính mình duyệt (D5)', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-1',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        chapterTitle: 'Trận Chiến Ở Đền Thờ',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-007',
        pageNumber: 7,
        status: 'UnderReview',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-self',
        attemptNumber: 2,
        submittedAt: '2026-11-14T09:00:00Z',
      },
      {
        taskId: 'grid-task-self',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-ink',
        stageName: 'Ink',
        pageId: 'page-008',
        pageNumber: 8,
        status: 'Submitted',
        assigneeUserId: 'usr-editor-self',
        attemptNumber: 1,
        submittedAt: '2026-11-14T09:30:00Z',
      },
    ]);
    const approveSpy = vi
      .spyOn(assignmentService, 'approveStageTask')
      .mockResolvedValue({ id: 'grid-task-1', status: 'Approved' } as any);
    const rejectSpy = vi
      .spyOn(assignmentService, 'requestStageTaskChanges')
      .mockResolvedValue({ id: 'grid-task-1', status: 'ReworkRequired' } as any);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView({ currentUserId: 'usr-editor-self', onShowToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByText('Trang 7')).toBeInTheDocument();
      expect(screen.getByText('Trang 8')).toBeInTheDocument();
    });

    // Ô do chính Editor nộp bị khoá theo BR-06
    expect(screen.queryByTestId('editor-approve-grid-grid-task-self')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Khóa: Cần Editor khác duyệt/i })).toBeDisabled();

    // Yêu cầu sửa bắt buộc phải nhập nhận xét (BR-06)
    fireEvent.click(screen.getByTestId('editor-reject-toggle-grid-task-1'));
    const confirmRejectBtn = screen.getByTestId('editor-confirm-reject-grid-task-1');
    expect(confirmRejectBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Nhận xét yêu cầu sửa'), {
      target: { value: 'Chỉnh lại tỉ lệ bàn tay ở khung 2' },
    });
    expect(confirmRejectBtn).not.toBeDisabled();
    fireEvent.click(confirmRejectBtn);

    await waitFor(() => {
      expect(rejectSpy).toHaveBeenCalledWith(
        'chap-101',
        'grid-task-1',
        expect.objectContaining({
          comment: 'Chỉnh lại tỉ lệ bàn tay ở khung 2',
        }),
      );
      expect(screen.queryByTestId('editor-confirm-reject-grid-task-1')).not.toBeInTheDocument();
    });

    // Duyệt trực tiếp ô Lưới V3
    fireEvent.click(screen.getByTestId('editor-approve-grid-grid-task-1'));
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith('chap-101', 'grid-task-1');
    });
  });

  it('calls openStageTaskReview before navigating to V3 detail review and blocks navigation on 409', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    const queueSpy = vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-open',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-009',
        pageNumber: 9,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:00:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);
    const conflictErr = Object.assign(new Error('Ô này vừa được Editor khác mở duyệt.'), {
      status: 409,
    });
    const openSpy = vi
      .spyOn(assignmentService, 'openStageTaskReview')
      .mockRejectedValueOnce(conflictErr)
      .mockResolvedValueOnce({
        id: 'grid-task-open',
        status: 'UnderReview',
        reviewerUserId: 'usr-editor-1',
      } as any);

    const onShowToast = vi.fn();
    renderView({ currentUserId: 'usr-editor-1', onShowToast });

    await waitFor(() => {
      expect(screen.getByText('Trang 9')).toBeInTheDocument();
    });

    // Lần 1: 409 -> báo đúng message BE, không điều hướng, nạp lại hàng đợi
    fireEvent.click(screen.getByTestId('editor-open-grid-review-grid-task-open'));
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith('chap-101', 'grid-task-open');
      expect(onShowToast).toHaveBeenCalledWith(
        'Lỗi mở duyệt',
        'Ô này vừa được Editor khác mở duyệt.',
      );
      expect(queueSpy).toHaveBeenCalledTimes(2);
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    // Lần 2: 200 OK -> điều hướng vào màn duyệt chi tiết
    fireEvent.click(screen.getByTestId('editor-open-grid-review-grid-task-open'));
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        '/workspaces/ws-1/series/series-001/chapters/chap-101/review/grid-task-open',
      );
    });
  });

  it('locks UnderReview cells held by another Editor and lets Producer force-release lock', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-locked',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-ink',
        stageName: 'Ink',
        pageId: 'page-010',
        pageNumber: 10,
        status: 'UnderReview',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-2',
        reviewerName: 'Biên tập Minh',
        isInputOutdated: false,
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:30:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);
    const releaseSpy = vi
      .spyOn(assignmentService, 'releaseStageTaskReview')
      .mockResolvedValue({ id: 'grid-task-locked', status: 'Submitted' } as any);

    const { unmount } = renderView({ currentUserId: 'usr-editor-1', workspaceRole: 'EDITOR' });

    await waitFor(() => {
      expect(screen.getByTestId('editor-locked-by-other-grid-task-locked')).toHaveTextContent(
        /Đang được duyệt bởi Biên tập Minh/i,
      );
    });
    expect(screen.getByTestId('editor-open-grid-review-grid-task-locked')).toBeDisabled();
    expect(screen.queryByTestId('editor-reject-toggle-grid-task-locked')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-approve-grid-grid-task-locked')).not.toBeInTheDocument();
    expect(screen.queryByTestId('editor-force-release-grid-task-locked')).not.toBeInTheDocument();

    unmount();

    renderView({ currentUserId: 'usr-producer-1', workspaceRole: 'PRODUCER' });
    const forceReleaseBtn = await screen.findByTestId('editor-force-release-grid-task-locked');
    fireEvent.click(forceReleaseBtn);
    await waitFor(() => {
      expect(releaseSpy).toHaveBeenCalledWith('chap-101', 'grid-task-locked');
    });
  });

  it('TASK-360: hiển thị chip "Được phân cho bạn" cho gợi ý mềm (Submitted), lọc "Của tôi / Tất cả" và không khoá ô Submitted gợi ý cho Editor khác', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-mine',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-001',
        pageNumber: 1,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-1',
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:00:00Z',
      },
      {
        taskId: 'grid-other-suggested',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-ink',
        stageName: 'Ink',
        pageId: 'page-002',
        pageNumber: 2,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-2',
        reviewerName: 'Biên tập Minh',
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:05:00Z',
      },
      {
        taskId: 'grid-unassigned-reviewer',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-color',
        stageName: 'Color',
        pageId: 'page-003',
        pageNumber: 3,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: null,
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:10:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView({ currentUserId: 'usr-editor-1', workspaceRole: 'EDITOR' });

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
      expect(screen.getByText('Trang 2')).toBeInTheDocument();
      expect(screen.getByText('Trang 3')).toBeInTheDocument();
    });

    const scopeAllBtn = screen.getByTestId('editor-scope-all');
    const scopeMineBtn = screen.getByTestId('editor-scope-mine');
    expect(scopeAllBtn).toHaveAttribute('aria-pressed', 'true');
    expect(scopeMineBtn).toHaveAttribute('aria-pressed', 'false');

    // Chỉ ô có reviewerUserId === currentUserId ở trạng thái Submitted mới hiện chip "Được phân cho bạn"
    expect(screen.getByTestId('editor-assigned-to-you-grid-mine')).toHaveTextContent(
      'Được phân cho bạn',
    );
    expect(
      screen.queryByTestId('editor-assigned-to-you-grid-other-suggested'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-assigned-to-you-grid-unassigned-reviewer'),
    ).not.toBeInTheDocument();

    // Gợi ý mềm cho Editor khác khi status = Submitted KHÔNG khoá thao tác mở duyệt (R2), không hiện nút Duyệt/Trả nhanh trước khi mở duyệt (D5)
    expect(
      screen.queryByTestId('editor-locked-by-other-grid-other-suggested'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('editor-open-grid-review-grid-other-suggested')).not.toBeDisabled();
    expect(
      screen.queryByTestId('editor-approve-grid-grid-other-suggested'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-reject-toggle-grid-other-suggested'),
    ).not.toBeInTheDocument();

    // Lọc "Của tôi" chỉ giữ lại các mục có reviewerUserId === currentUserId
    fireEvent.click(scopeMineBtn);
    expect(scopeMineBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Trang 1')).toBeInTheDocument();
    expect(screen.queryByText('Trang 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Trang 3')).not.toBeInTheDocument();

    // Chuyển lại "Tất cả" hiện đủ cả 3 mục
    fireEvent.click(scopeAllBtn);
    expect(screen.getByText('Trang 1')).toBeInTheDocument();
    expect(screen.getByText('Trang 2')).toBeInTheDocument();
    expect(screen.getByText('Trang 3')).toBeInTheDocument();
  });

  it('AG-P2: hiển thị badge "Chờ {stage}" và khoá nút Duyệt khi awaitingStageName khác null khi đang duyệt', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-awaiting-letter',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-color',
        stageName: 'Color',
        pageId: 'page-005',
        pageNumber: 5,
        status: 'UnderReview',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-1',
        isInputOutdated: false,
        awaitingStageName: 'Letter',
        attemptNumber: 1,
        submittedAt: '2026-11-14T10:30:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView({ currentUserId: 'usr-editor-1', workspaceRole: 'EDITOR' });

    await waitFor(() => {
      expect(screen.getByText('Trang 5')).toBeInTheDocument();
    });

    expect(screen.getByTestId('editor-awaiting-stage-grid-task-awaiting-letter')).toHaveTextContent(
      'Chờ Letter',
    );
    expect(screen.getByTestId('editor-approve-grid-grid-task-awaiting-letter')).toBeDisabled();
    expect(screen.getByTestId('editor-reject-toggle-grid-task-awaiting-letter')).not.toBeDisabled();
  });

  it('không có nút Duyệt nhanh / Trả nhanh cho ô Lưới V3 Submitted (chưa ai mở duyệt) và ô UnderReview của Editor khác, chỉ có nút Mở duyệt', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-submitted-unopened',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        chapterTitle: 'Trận Chiến Ở Đền Thờ',
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-011',
        pageNumber: 11,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: null,
        attemptNumber: 1,
        submittedAt: '2026-11-14T11:00:00Z',
      },
      {
        taskId: 'grid-task-other-review',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        chapterTitle: 'Trận Chiến Ở Đền Thờ',
        pipelineStageId: 'stg-ink',
        stageName: 'Ink',
        pageId: 'page-012',
        pageNumber: 12,
        status: 'UnderReview',
        assigneeUserId: 'usr-artist-1',
        reviewerUserId: 'usr-editor-2',
        reviewerName: 'Biên tập Minh',
        attemptNumber: 1,
        submittedAt: '2026-11-14T11:15:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView({ currentUserId: 'usr-editor-1', workspaceRole: 'EDITOR' });

    await waitFor(() => {
      expect(screen.getByText('Trang 11')).toBeInTheDocument();
      expect(screen.getByText('Trang 12')).toBeInTheDocument();
    });

    // Ô Submitted (chưa ai mở duyệt): không có nút Duyệt nhanh / Trả nhanh, chỉ có nút Mở duyệt (enabled)
    expect(
      screen.queryByTestId('editor-approve-grid-grid-task-submitted-unopened'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-reject-toggle-grid-task-submitted-unopened'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-confirm-reject-grid-task-submitted-unopened'),
    ).not.toBeInTheDocument();
    const openSubmittedBtn = screen.getByTestId(
      'editor-open-grid-review-grid-task-submitted-unopened',
    );
    expect(openSubmittedBtn).toBeInTheDocument();
    expect(openSubmittedBtn).not.toBeDisabled();

    // Ô UnderReview do Editor khác giữ: không có nút Duyệt nhanh / Trả nhanh, chỉ có nút Mở duyệt (disabled)
    expect(
      screen.queryByTestId('editor-approve-grid-grid-task-other-review'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-reject-toggle-grid-task-other-review'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('editor-confirm-reject-grid-task-other-review'),
    ).not.toBeInTheDocument();
    const openOtherBtn = screen.getByTestId('editor-open-grid-review-grid-task-other-review');
    expect(openOtherBtn).toBeInTheDocument();
    expect(openOtherBtn).toBeDisabled();
    expect(screen.getByTestId('editor-locked-by-other-grid-task-other-review')).toHaveTextContent(
      /Đang được duyệt bởi Biên tập Minh/i,
    );
  });

  it('D4: hiển thị chip "Chương {number} ✕" khi có query param ?chapterId= và xóa param khi click ✕', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-chap-1',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-001',
        pageNumber: 1,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        submittedAt: '2026-11-14T09:00:00Z',
      },
      {
        taskId: 'grid-task-chap-2',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-102',
        chapterNumber: 13,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-002',
        pageNumber: 2,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        submittedAt: '2026-11-14T09:00:00Z',
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/series-001/editor/desk?chapterId=chap-101']}
      >
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/editor/desk'
            element={
              <>
                <EditorDeskView workspaceRole='EDITOR' />
                <LocationConsumer />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('editor-chapter-filter-chip')).toBeInTheDocument();
      expect(screen.getByTestId('editor-chapter-filter-chip')).toHaveTextContent(/Chương 12/i);
      expect(screen.getByTestId('current-search')).toHaveTextContent('?chapterId=chap-101');
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
      expect(screen.queryByText('Trang 2')).not.toBeInTheDocument();
    });

    // Click ✕ to clear
    const clearBtn = screen.getByLabelText(/Bỏ lọc chương/i);
    fireEvent.click(clearBtn);

    await waitFor(() => {
      expect(screen.queryByTestId('editor-chapter-filter-chip')).not.toBeInTheDocument();
      expect(screen.getByTestId('current-search')).not.toHaveTextContent('chapterId');
      expect(screen.getByTestId('current-search').textContent).toBe('');
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
      expect(screen.getByText('Trang 2')).toBeInTheDocument();
    });
  });

  it('D8: ô lưới không có submittedAt thì hiện "—", không hiển thị ưu tiên khi không có', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([
      {
        taskId: 'grid-task-no-date',
        seriesId: 'series-001',
        seriesTitle: 'Đại Chiến Thần Binh',
        chapterId: 'chap-101',
        chapterNumber: 12,
        pipelineStageId: 'stg-pencil',
        stageName: 'Pencil',
        pageId: 'page-001',
        pageNumber: 1,
        status: 'Submitted',
        assigneeUserId: 'usr-artist-1',
        submittedAt: null,
      },
    ]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByText('Trang 1')).toBeInTheDocument();
    });

    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('D9: nếu cả 2 nguồn hàng đợi đều lỗi thì hiện Alert tone="danger" với nút Thử lại', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockRejectedValue(
      new Error('Editor queue failed'),
    );
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockRejectedValue(
      new Error('Task grid failed'),
    );
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
      expect(
        screen.queryByText('Hàng Đợi Thẩm Định Đang Sạch (Inbox Zero)'),
      ).not.toBeInTheDocument();
    });
  });

  it('thêm link "Tổng quan series" trong actions của header', async () => {
    vi.spyOn(assignmentService, 'getEditorReviewQueue').mockResolvedValue([]);
    vi.spyOn(assignmentService, 'getTaskGridReviewQueue').mockResolvedValue([]);
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({ id: 'series-001' } as any);

    renderView();

    await waitFor(() => {
      const link = screen.getByRole('link', { name: /Tổng quan series/i });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', '/workspaces/ws-1/series/series-001/editor/dashboard');
    });
  });
});
