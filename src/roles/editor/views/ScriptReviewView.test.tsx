import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ScriptReviewView } from './ScriptReviewView';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { assignmentService } from '@/services/assignment.service';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const EDITOR_ID = 'usr-editor';

const mockChapter = {
  id: 'chap-101',
  seriesId: 'series-001',
  chapterNumber: 5,
  title: 'Hồi Kết Ở Đỉnh Núi Tuyết',
  isScriptFrozen: false,
  scriptStatus: 'InReview',
  lastSubmittedVersionId: 'ver-submitted-1',
  previousSubmittedVersionId: null,
  scriptContentHash: null,
  scriptReopenStatus: 'None',
};

const mockScriptVersionDetail = {
  version: {
    id: 'ver-submitted-1',
    chapterId: 'chap-101',
    versionNumber: 1,
    commitMessage: 'Bản nộp duyệt 1',
    contentHash: 'abcdef123456',
    isSubmitted: true,
    createdAt: '2026-11-10T08:00:00Z',
    authorName: 'Writer Name',
  },
  rows: [
    { key: 'page:1', type: 'page', page: 1, panel: 0, text: 'Trang 1' },
    { key: 'panel:1:1', type: 'panel', page: 1, panel: 1, text: 'Panel 1' },
    {
      key: 'line:line-1',
      type: 'Dialogue',
      page: 1,
      panel: 1,
      character: 'Ren Kusanagi',
      text: 'Ngươi không thể thoát khỏi đây đâu!',
    },
    {
      key: 'line:line-2',
      type: 'Action',
      page: 1,
      panel: 1,
      text: 'Gió tuyết rít từng cơn lạnh buốt',
    },
  ],
};

const mockChapterCast = {
  chapterId: 'chap-101',
  chapterNumber: 5,
  chapterTitle: 'Hồi Kết Ở Đỉnh Núi Tuyết',
  entities: [
    {
      bibleEntryId: 'b-1',
      code: 'HERO_REN',
      name: 'Ren Kusanagi',
      category: 'Character',
      isStub: false,
      isCrowd: false,
      source: 'Speaker' as const,
      bibleStatus: 'Active',
      chosenByWriter: false,
      panelRevisions: [],
      availableRevisions: [],
      mentions: [],
    },
  ],
  submitGate: {
    canSubmit: true,
    blockers: [],
  },
  gate: {
    canStart: true,
    blockers: [],
  },
};

const renderView = (
  query = '',
  props: Partial<React.ComponentProps<typeof ScriptReviewView>> = {},
) =>
  render(
    <MemoryRouter
      initialEntries={[
        `/workspaces/ws-1/series/series-001/chapters/chap-101/script/review${query}`,
      ]}
    >
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/script/review'
          element={<ScriptReviewView workspaceRole='Editor' currentUserId={EDITOR_ID} {...props} />}
        />
      </Routes>
    </MemoryRouter>,
  );

describe('ScriptReviewView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('user', JSON.stringify({ fullName: 'Trung Kiên' }));
    vi.spyOn(chapterService, 'getChapterById').mockResolvedValue(mockChapter as any);
    vi.spyOn(chapterService, 'getScriptVersion').mockResolvedValue(mockScriptVersionDetail as any);
    vi.spyOn(chapterService, 'getScriptComments').mockResolvedValue([] as any);
    vi.spyOn(chapterCastService, 'getChapterCast').mockResolvedValue(mockChapterCast as any);
    vi.spyOn(assignmentService, 'getConsistencyFindings').mockResolvedValue([] as any);
    vi.spyOn(assignmentService, 'runConsistencyCheck').mockResolvedValue({
      checkedAt: '2026-11-11T08:00:00Z',
      findings: [],
    } as any);
  });

  it('renders the manuscript with pushed version rows and speaker names', async () => {
    renderView();

    expect(await screen.findByText(/Chương 5: Hồi Kết Ở Đỉnh Núi Tuyết/)).toBeInTheDocument();
    expect(screen.getByText(/Panel 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Ngươi không thể thoát khỏi đây đâu!/)).toBeInTheDocument();
    expect(screen.getByText('Gió tuyết rít từng cơn lạnh buốt')).toBeInTheDocument();
  });

  it('displays empty state when chapter has no submitted version', async () => {
    vi.spyOn(chapterService, 'getChapterById').mockResolvedValue({
      ...mockChapter,
      scriptStatus: 'Draft',
      lastSubmittedVersionId: null,
    } as any);

    renderView();

    expect(await screen.findAllByText(/Writer chưa gửi duyệt bản nào cho chương này/)).toHaveLength(
      2,
    );
  });

  it('returns to the chapter script tab instead of browser history', async () => {
    vi.mocked(chapterService.getChapterById).mockRejectedValueOnce(new Error('load failed'));
    renderView();

    await screen.findByText(/Không mở được kịch bản/i);
    fireEvent.click(screen.getByRole('button', { name: /Về Sản xuất chương/i }));

    expect(mockNavigate).toHaveBeenCalledWith(
      '/workspaces/ws-1/series/series-001/production?chapter=chap-101&tab=script',
    );
  });

  it('can open comment composer and submit a comment using modern composer card', async () => {
    const addCommentSpy = vi.spyOn(chapterService, 'addScriptComment').mockResolvedValue({
      id: 'cmt-1',
      chapterId: 'chap-101',
      authorUserId: EDITOR_ID,
      authorName: 'Trung Kiên',
      body: 'Sửa lại câu này ngắn gọn hơn',
      quotedText: 'Ngươi không thể thoát khỏi đây đâu!',
      scriptLineId: 'line-1',
      createdAt: '2026-11-13T10:00:00Z',
      resolvedAt: null,
    } as any);

    renderView();

    await screen.findByText(/Ngươi không thể thoát khỏi đây đâu!/);

    const commentBtns = screen.getAllByTitle('Góp ý dòng này');
    expect(commentBtns.length).toBeGreaterThan(0);
    fireEvent.click(commentBtns[0]);

    // Composer card appears with user's name
    expect(screen.getByText('Trung Kiên')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Nhập nhận xét...');
    fireEvent.change(input, { target: { value: 'Sửa lại câu này ngắn gọn hơn' } });

    const submitBtn = screen.getByTestId('comment-submit-btn');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(addCommentSpy).toHaveBeenCalledWith('chap-101', {
        sceneId: null,
        scriptLineId: 'line-1',
        quotedText: expect.any(String),
        body: 'Sửa lại câu này ngắn gọn hơn',
      });
    });

    // The comment item card appears inline on the script line and in the comments panel
    expect(
      (await screen.findAllByText('Sửa lại câu này ngắn gọn hơn')).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('shows three tabs and keeps automatic checks inside the references tab', async () => {
    renderView();

    await screen.findByText(/Chương 5: Hồi Kết Ở Đỉnh Núi Tuyết/);

    const tabs = screen.getAllByRole('tab').map((el) => el.textContent ?? '');
    expect(tabs).toHaveLength(3);
    expect(tabs[0]).toMatch(/Tài liệu tham chiếu/);
    expect(tabs[2]).toMatch(/Phiên bản/);

    fireEvent.click(screen.getByRole('tab', { name: /Phiên bản/i }));
    expect(screen.queryByRole('region', { name: /Kiểm tra/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Tài liệu tham chiếu/i }));
    expect(await screen.findByRole('region', { name: /Kiểm tra/i })).toBeInTheDocument();
  });

  it('shows warning with 2 unresolved comments and button stays enabled; hidden when 0', async () => {
    const unresolvedComments = [
      {
        id: 'c-1',
        chapterId: 'chap-101',
        authorUserId: 'usr-editor',
        authorName: 'Editor 1',
        body: 'Góp ý 1',
        createdAt: '2026-11-13T10:00:00Z',
        resolvedAt: null,
      },
      {
        id: 'c-2',
        chapterId: 'chap-101',
        authorUserId: 'usr-editor',
        authorName: 'Editor 2',
        body: 'Góp ý 2',
        createdAt: '2026-11-13T10:05:00Z',
        resolvedAt: null,
      },
    ];

    vi.spyOn(chapterService, 'getScriptComments').mockResolvedValue(unresolvedComments as any);

    const { unmount } = renderView('', { workspaceRole: 'Producer' });

    // Warning shows with 2 unresolved comments
    expect(await screen.findByTestId('open-comments-warning')).toHaveTextContent(
      'Còn 2 góp ý tham khảo; không chặn Gate 1',
    );

    // Button stays enabled
    const startBtn = screen.getByRole('button', { name: /Bắt đầu sản xuất/i });
    expect(startBtn).toBeInTheDocument();
    expect(startBtn).toBeEnabled();

    unmount();

    // Hidden when 0 unresolved comments
    vi.spyOn(chapterService, 'getScriptComments').mockResolvedValue([]);
    renderView('', { workspaceRole: 'Producer' });

    await screen.findByRole('button', { name: /Bắt đầu sản xuất/i });
    expect(screen.queryByTestId('open-comments-warning')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bắt đầu sản xuất/i })).toBeEnabled();
  });

  it('ChecksTab (TASK-396/398): hiển thị ghi chú tự kiểm đúng, panel theo panelId, bắt buộc lý do Rejected và báo tải lại khi 409', async () => {
    const imageFinding = {
      id: 'f-img-1',
      chapterId: 'chap-101',
      ruleCode: 'IMAGE_INCONSISTENCY',
      severity: 'Warning',
      message: 'Thiết kế địa điểm sân ga lệch chi tiết mái vòm',
      sceneId: null,
      panelId: 'panel-guid-123456',
      scriptLineId: null,
      status: 'Open',
      lastDetectedAt: '2026-11-30T08:00:00Z',
      createdAt: '2026-11-30T08:00:00Z',
    };
    const conflictErr: any = new Error(
      'Finding vừa được cập nhật bởi lượt kiểm khác hoặc người khác. Tải lại rồi quyết định lại.',
    );
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';

    const getFindingsSpy = vi
      .spyOn(assignmentService, 'getConsistencyFindings')
      .mockResolvedValueOnce([imageFinding] as any)
      .mockResolvedValueOnce([{ ...imageFinding, status: 'Confirmed' }] as any);
    const triageSpy = vi
      .spyOn(assignmentService, 'triageConsistencyFinding')
      .mockRejectedValueOnce(conflictErr)
      .mockResolvedValueOnce({
        ...imageFinding,
        status: 'Rejected',
        triageNote: 'Góc máy xa',
      } as any);

    renderView();
    await screen.findByText(/Chương 5: Hồi Kết Ở Đỉnh Núi Tuyết/);
    fireEvent.click(screen.getByRole('tab', { name: /Tài liệu tham chiếu/i }));

    // TASK-396: không còn ghi chú sai "tự chạy khi mở duyệt"
    expect(
      await screen.findByText(
        /Tự kiểm khi bắt đầu sản xuất, khi Accept kịch bản AI và khi Producer duyệt chương/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Tự chạy khi mở duyệt/i)).not.toBeInTheDocument();

    // TASK-398: finding ảnh hiển thị panel theo panelId (sceneId = null)
    const panelEl = screen.getByText(/khung #panel-gu/i);
    expect(panelEl).toHaveAttribute('data-panel-id', 'panel-guid-123456');

    // TASK-398: bấm Không phải lỗi (Rejected) phải mở ô lý do bắt buộc
    fireEvent.click(screen.getByRole('button', { name: 'Không phải lỗi' }));
    const reasonInput = screen.getByLabelText(/Lý do không phải lỗi/i);
    const submitRejectBtn = screen.getAllByRole('button', { name: 'Không phải lỗi' }).at(-1)!;
    expect(submitRejectBtn).toBeDisabled();
    fireEvent.change(reasonInput, { target: { value: 'Góc máy xa' } });
    expect(submitRejectBtn).toBeEnabled();

    // Lần 1 gặp 409 xmin → báo người dùng tải lại
    fireEvent.click(submitRejectBtn);
    expect(await screen.findByTestId('checks-triage-conflict')).toHaveTextContent(
      /Tải lại rồi quyết định lại/i,
    );
    expect(triageSpy).toHaveBeenCalledWith('chap-101', 'f-img-1', 'Rejected', 'Góc máy xa');

    // Bấm Tải lại nạp danh sách mới và ẩn cảnh báo
    fireEvent.click(screen.getByTestId('checks-triage-reload-btn'));
    await waitFor(() => expect(getFindingsSpy).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('checks-triage-conflict')).not.toBeInTheDocument();
  });
});
