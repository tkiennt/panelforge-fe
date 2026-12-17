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
    expect(await screen.findAllByRole('button', { name: /Nhận xét/ })).toHaveLength(2);
    expect(screen.getByText('Bấm một dòng kịch bản để góp ý.')).toBeInTheDocument();
    const status = screen.getByTestId('script-status-block');
    expect(status).toHaveTextContent('Còn 1 góp ý mở — Writer cần xử lý.');
    expect(screen.queryByRole('button', { name: /Duyệt kịch bản|Trả về/ })).not.toBeInTheDocument();
  });

  it('InReview: gửi góp ý cho một dòng gọi addScriptComment', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const buttons = await screen.findAllByRole('button', { name: /Nhận xét/ });
    fireEvent.click(buttons[1]);
    const input = await screen.findByPlaceholderText('Nhập nhận xét...');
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

  it('InReview: Enter trong ô góp ý không gửi — chỉ nút (đặc tả E07)', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }));
    const buttons = await screen.findAllByRole('button', { name: /Nhận xét/ });
    fireEvent.click(buttons[1]);
    const input = await screen.findByPlaceholderText('Nhập nhận xét...');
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
    expect(screen.queryByRole('button', { name: /Nhận xét/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Bấm một dòng kịch bản để góp ý.')).not.toBeInTheDocument();
    expect(screen.queryByTestId('script-status-block')).not.toBeInTheDocument();
  });

  it('người xem không phải Editor không góp ý được dù InReview', async () => {
    renderTab(chapterOf({ scriptStatus: 'InReview' }), false);
    await screen.findByText(/Bão sắp tới rồi/);
    expect(screen.queryByRole('button', { name: /Nhận xét/ })).not.toBeInTheDocument();
  });
});
