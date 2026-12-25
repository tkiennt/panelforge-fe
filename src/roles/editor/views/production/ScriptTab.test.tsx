import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ScriptTab } from './ScriptTab';
import {
  chapterService,
  type ChapterDto,
  type ScriptCommentDto,
  type ScriptVersionDetailDto,
} from '@/services/chapter.service';
import { chapterCastService, type ChapterCastDto } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import { makeChapter, makeReadiness, renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChapterReadiness: vi.fn(),
    getScriptVersions: vi.fn(),
    getScriptVersion: vi.fn(),
    getScriptComments: vi.fn(),
    addScriptComment: vi.fn(),
  },
}));
vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: { getChapterCast: vi.fn() },
}));
vi.mock('@/services/bible.service', () => ({
  bibleService: { getSeriesBible: vi.fn() },
}));

const version: ScriptVersionDetailDto = {
  version: {
    id: 'ver-3',
    versionNumber: 3,
    message: 'Gửi duyệt',
    authorUserId: 'writer-1',
    authorName: 'Thảo My',
    createdAt: '2026-11-25T00:00:00Z',
    lineCount: 2,
    contentHash: 'h',
    submittedAt: '2026-11-25T00:00:00Z',
  },
  rows: [
    { key: 'page:1', type: 'page', page: 1, panel: 0, text: '' },
    { key: 'panel:1:1', type: 'panel', page: 1, panel: 1, text: 'Bến cảng lúc bình minh' },
    { key: 'line:l-1', type: 'Action', page: 1, panel: 1, text: 'Gió thổi mạnh qua bến.' },
    {
      key: 'line:l-2',
      type: 'Dialogue',
      page: 1,
      panel: 1,
      label: 'Kai',
      text: 'Bão sắp tới rồi.',
    },
  ],
};

const openComment: ScriptCommentDto = {
  status: 'Open',
  reopenCount: 0,
  scriptVersionId: 'ver-3',
  scriptVersionNumber: 3,
  id: 'c-1',
  chapterId: 'ch-13',
  scriptLineId: 'l-1',
  quotedText: 'Gió thổi mạnh qua bến.',
  body: 'Cần rõ hướng gió.',
  authorUserId: 'editor-1',
  authorName: 'Lan Chi',
  createdAt: '2026-11-26T00:00:00Z',
};

const cast: ChapterCastDto = {
  chapterId: 'ch-13',
  chapterNumber: 13,
  chapterTitle: 'Người lạ',
  entities: [],
  submitGate: { canSubmit: true, blockers: [] },
  gate: { canStart: false, blockers: [] },
};

const chapterOf = (overrides: Partial<ChapterDto>): ChapterDto =>
  makeChapter({
    id: 'ch-13',
    seriesId: 'ser-ksg',
    chapterNumber: 13,
    title: 'Người lạ',
    status: 'PreProduction',
    lastSubmittedVersionId: 'ver-3',
    ...overrides,
  });

const renderTab = (chapter: ChapterDto, isEditor = true) =>
  renderWithProviders(
    <ScriptTab
      chapter={chapter}
      workspaceId='ws-1'
      seriesId='ser-ksg'
      currentUserId='editor-1'
      isEditor={isEditor}
    />,
    {
      path: '/workspaces/:workspaceId/series/:seriesId/production',
      url: '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-13&tab=script',
    },
  );

describe('E07–E08 · ScriptTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([version.version]);
    vi.mocked(chapterService.getChapterReadiness).mockResolvedValue(
      makeReadiness({
        chapterId: 'ch-13',
        bible: {
          requiredTotal: 5,
          readyCount: 2,
          missingDefinitionCount: 1,
          missingArtCount: 0,
          pendingApprovalCount: 2,
          reworkCount: 0,
          crowdOptionalCount: 0,
          nonVisualReadyCount: 0,
          byCategory: [],
        },
      }),
    );
    vi.mocked(chapterService.getScriptVersion).mockResolvedValue(version);
    vi.mocked(chapterService.getScriptComments).mockResolvedValue([openComment]);
    vi.mocked(chapterService.addScriptComment).mockResolvedValue({
      ...openComment,
      id: 'c-2',
      scriptLineId: 'l-2',
      body: 'Thêm dấu chấm than',
    });
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue(cast);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'ser-ksg',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: [],
    });
  });

  it('Draft: EmptyState Writer đang viết, không tải bản nộp', async () => {
    renderTab(chapterOf({ scriptStatus: 'Draft', lastSubmittedVersionId: null }));
    expect(await screen.findByText('Writer chưa gửi bản thảo đầu tiên')).toBeInTheDocument();
    expect(chapterService.getScriptVersion).not.toHaveBeenCalled();
    expect(screen.queryByTestId('script-status-block')).not.toBeInTheDocument();
  });

  it('shows the first-draft state when the version list returns 409', async () => {
    vi.mocked(chapterService.getScriptVersions).mockRejectedValue(
      Object.assign(new Error(), { status: 409 }),
    );
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    expect(await screen.findByText('Writer chưa gửi bản thảo đầu tiên')).toBeInTheDocument();
  });

  it('chip Series Bible đếm số mục chưa canon từ readiness', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    expect(
      await screen.findByText('3 mục Bible dùng trong chương chưa có canon'),
    ).toBeInTheDocument();
    const bibleTab = screen.getByRole('tab', { name: /Series Bible/ });
    expect(bibleTab).toHaveTextContent('3');
  });

  it('crowd entries are exempt: no "Chưa có Canon" chip in the chapter cast list', async () => {
    const entity = (id: string, name: string, isCrowd: boolean) =>
      ({
        bibleEntryId: id,
        code: id,
        name,
        category: 0,
        isStub: false,
        isCrowd,
        isCanonLocked: false,
        source: 'Speaker',
        bibleStatus: 'Draft',
        chosenByWriter: false,
        panelRevisions: [],
        availableRevisions: [],
        mentions: [],
      }) as ChapterCastDto['entities'][number];
    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      ...cast,
      entities: [entity('e-1', 'Lam Vũ', false), entity('e-2', 'Lính gác', true)],
    });
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const crowd = (await screen.findByText('Lính gác')).closest('button')!;
    expect(crowd).toHaveTextContent('Quần chúng');
    expect(crowd).not.toHaveTextContent(/Chưa có Canon/i);
    expect(screen.getByText('Lam Vũ').closest('button')).toHaveTextContent(/Chưa có Canon/i);
  });

  it('InReview: chip Chờ bạn duyệt, góp ý được, khối Trạng thái thay cho nút duyệt (5.1)', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    expect(await screen.findByText('Chờ bạn duyệt')).toBeInTheDocument();
    expect(await screen.findAllByRole('button', { name: 'Góp ý' })).toHaveLength(2);
    expect(screen.getByText(/Góp ý chung cho cả chương/)).toBeInTheDocument();
    const status = screen.getByTestId('script-status-block');
    expect(status).toHaveTextContent('Còn 1 góp ý mở — Writer cần xử lý.');
    expect(screen.queryByRole('button', { name: /Duyệt kịch bản|Trả về/ })).not.toBeInTheDocument();
  });

  it('InReview: gửi góp ý cho một dòng gọi addScriptComment', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const buttons = await screen.findAllByRole('button', { name: 'Góp ý' });
    fireEvent.click(buttons[1]);
    const input = await screen.findByPlaceholderText('Viết góp ý…');
    fireEvent.change(input, { target: { value: 'Thêm dấu chấm than' } });
    fireEvent.click(screen.getByTestId('comment-submit-btn'));
    await waitFor(() =>
      expect(chapterService.addScriptComment).toHaveBeenCalledWith('ch-13', {
        scriptLineId: 'l-2',
        quotedText: expect.any(String),
        body: 'Thêm dấu chấm than',
      }),
    );
  });

  it('InReview: không chọn dòng thì gửi góp ý chung; gửi lỗi vẫn giữ chữ đã viết', async () => {
    vi.mocked(chapterService.addScriptComment).mockRejectedValueOnce(new Error('Mất mạng'));
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const input = await screen.findByPlaceholderText('Viết góp ý…');
    fireEvent.change(input, { target: { value: 'Nhịp chương hơi nhanh' } });
    fireEvent.click(screen.getByTestId('comment-submit-btn'));
    await waitFor(() =>
      expect(chapterService.addScriptComment).toHaveBeenCalledWith('ch-13', {
        scriptLineId: undefined,
        quotedText: undefined,
        body: 'Nhịp chương hơi nhanh',
      }),
    );
    await waitFor(() => expect(screen.getByTestId('comment-submit-btn')).toBeEnabled());
    expect(screen.getByPlaceholderText('Viết góp ý…')).toHaveValue('Nhịp chương hơi nhanh');
  });

  it('InReview: Enter trong ô góp ý không gửi — chỉ nút (đặc tả E07)', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const buttons = await screen.findAllByRole('button', { name: 'Góp ý' });
    fireEvent.click(buttons[1]);
    const input = await screen.findByPlaceholderText('Viết góp ý…');
    fireEvent.change(input, { target: { value: 'Thêm dấu chấm than' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    await new Promise((r) => setTimeout(r, 20));
    expect(chapterService.addScriptComment).not.toHaveBeenCalled();
  });

  it('Frozen (E07): chỉ đọc — chip Đã khoá, không có nút góp ý, không có khối Trạng thái', async () => {
    renderTab(chapterOf({ status: 'InProduction', scriptStatus: 'Frozen', isScriptFrozen: true }));
    expect(await screen.findByText('Kịch bản đã khoá')).toBeInTheDocument();
    const script = await screen.findByTestId('editor-script-tab');
    await within(script).findByText(/Bão sắp tới rồi/);
    expect(screen.queryByRole('button', { name: 'Góp ý' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Góp ý chung cho cả chương/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('script-status-block')).not.toBeInTheDocument();
  });

  it('người xem không phải Editor không góp ý được dù InReview', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }), false);
    await screen.findByText(/Bão sắp tới rồi/);
    expect(screen.queryByRole('button', { name: 'Góp ý' })).not.toBeInTheDocument();
  });

  it('VER-2: counts open/fixed comments per version, filters on click, clears on button or version change', async () => {
    const v2 = {
      ...version.version,
      id: 'ver-2',
      versionNumber: 2,
      createdAt: '2026-11-24T00:00:00Z',
      submittedAt: '2026-11-24T00:00:00Z',
    };
    const v3Open: ScriptCommentDto = {
      ...openComment,
      id: 'c-v3-open',
      scriptVersionId: 'ver-3',
      scriptVersionNumber: 3,
      status: 'Open',
      body: 'V3 open comment',
    };
    const v3Fixed: ScriptCommentDto = {
      ...openComment,
      id: 'c-v3-fixed',
      scriptVersionId: 'ver-2',
      scriptVersionNumber: 2,
      resolvedInVersionId: 'ver-3',
      resolvedInVersionNumber: 3,
      status: 'Resolved',
      resolution: 'Fixed',
      body: 'Fixed in v3 comment',
    };
    const v2Reopened: ScriptCommentDto = {
      ...openComment,
      id: 'c-v2-reopened',
      scriptVersionId: 'ver-2',
      scriptVersionNumber: 2,
      status: 'Reopened',
      body: 'V2 reopened comment',
    };

    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([version.version, v2]);
    vi.mocked(chapterService.getScriptComments).mockResolvedValue([v3Open, v3Fixed, v2Reopened]);

    renderTab(chapterOf({ scriptStatus: 'InReview' }));

    const openBtn = await screen.findByTestId('version-open-comments-btn');
    const resolvedBtn = screen.getByTestId('version-resolved-comments-btn');
    expect(openBtn).toHaveTextContent('1 góp ý mở');
    expect(resolvedBtn).toHaveTextContent('1 góp ý đã sửa');

    const commentList = within(screen.getByTestId('script-comments-section'));

    // Filter by open comments on v3
    fireEvent.click(openBtn);
    expect(screen.getByTestId('script-comments-filter')).toHaveTextContent('Góp ý mở trên v3');
    expect(commentList.getByText('V3 open comment')).toBeInTheDocument();
    expect(commentList.queryByText('Fixed in v3 comment')).not.toBeInTheDocument();
    expect(commentList.queryByText('V2 reopened comment')).not.toBeInTheDocument();

    // Clear goes back to the status tabs, open comments first
    fireEvent.click(screen.getByTestId('clear-version-comment-filter-btn'));
    expect(screen.queryByTestId('script-comments-filter')).not.toBeInTheDocument();
    expect(commentList.getByText('V3 open comment')).toBeInTheDocument();
    expect(commentList.getByText('V2 reopened comment')).toBeInTheDocument();
    expect(commentList.queryByText('Fixed in v3 comment')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Đã đóng (1)' }));
    expect(commentList.getByText('Fixed in v3 comment')).toBeInTheDocument();

    // Filter by fixed comments in v3
    fireEvent.click(resolvedBtn);
    expect(screen.getByTestId('script-comments-filter')).toHaveTextContent('Góp ý đã sửa trong v3');
    expect(commentList.getByText('Fixed in v3 comment')).toBeInTheDocument();
    expect(commentList.queryByText('V3 open comment')).not.toBeInTheDocument();

    // Changing version clears filter and updates counts (0 fixed is plain text, not a button)
    fireEvent.change(screen.getByLabelText('Phiên bản'), { target: { value: 'ver-2' } });
    expect(screen.queryByTestId('script-comments-filter')).not.toBeInTheDocument();
    expect(screen.getByTestId('version-open-comments-btn')).toHaveTextContent('1 góp ý mở');
    expect(screen.queryByTestId('version-resolved-comments-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('version-resolved-comments-count')).toHaveTextContent(
      '0 góp ý đã sửa',
    );
  });
});
