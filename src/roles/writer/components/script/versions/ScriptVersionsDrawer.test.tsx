import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chapterService } from '@/services/chapter.service';
import { ScriptVersionsDrawer } from './ScriptVersionsDrawer';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptVersions: vi.fn(),
    restoreScriptVersion: vi.fn(),
  },
}));

const mockVersions = [
  {
    id: 'ver-2',
    versionNumber: 2,
    message: 'Bản mới nhất',
    authorUserId: 'u-1',
    authorName: 'Writer A',
    createdAt: '2026-11-28T11:00:00Z',
    lineCount: 12,
    contentHash: 'hash-2',
  },
  {
    id: 'ver-1',
    versionNumber: 1,
    message: 'Bản gốc',
    authorUserId: 'u-1',
    authorName: 'Writer A',
    createdAt: '2026-11-28T10:00:00Z',
    lineCount: 10,
    contentHash: 'hash-1',
  },
];

describe('ScriptVersionsDrawer (SCR-23)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue(mockVersions as any);
  });

  it('hiện nút khôi phục trên bản cũ (không hiện trên bản mới nhất), gọi restoreScriptVersion và hiển thị warnings', async () => {
    const onRestored = vi.fn().mockResolvedValue(undefined);
    vi.mocked(chapterService.restoreScriptVersion).mockResolvedValueOnce({
      revisionId: 'ver-3',
      versionNumber: 3,
      created: true,
      warnings: ['2 dòng của phiên bản cũ chưa thuộc panel nào nên không được khôi phục.'],
    });

    render(
      <ScriptVersionsDrawer
        chapterId='chap-1'
        expectedRevisionId='ver-2'
        canRestore={true}
        onRestored={onRestored}
        onClose={vi.fn()}
      />,
    );

    const restoreV1 = await screen.findByTestId('restore-script-version-ver-1');
    expect(screen.queryByTestId('restore-script-version-ver-2')).not.toBeInTheDocument();

    fireEvent.click(restoreV1);

    await waitFor(() => {
      expect(chapterService.restoreScriptVersion).toHaveBeenCalledWith('chap-1', 'ver-1', 'ver-2');
      expect(onRestored).toHaveBeenCalledWith(
        expect.objectContaining({ revisionId: 'ver-3', versionNumber: 3 }),
        1,
      );
    });
    expect(screen.getByTestId('script-versions-restore-warnings')).toHaveTextContent(
      /2 dòng của phiên bản cũ chưa thuộc panel nào/,
    );
  });

  it('409 (có người lưu trước / Frozen) hiện thông báo lỗi và nút gợi ý tải lại', async () => {
    const onConflict = vi.fn().mockResolvedValue(undefined);
    const conflictErr: any = new Error('Kịch bản đã bị người khác lưu trước đó.');
    conflictErr.status = 409;
    conflictErr.code = 'CONFLICT';
    vi.mocked(chapterService.restoreScriptVersion).mockRejectedValueOnce(conflictErr);

    render(
      <ScriptVersionsDrawer
        chapterId='chap-1'
        expectedRevisionId='ver-2'
        canRestore={true}
        onConflict={onConflict}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(await screen.findByTestId('restore-script-version-ver-1'));

    expect(await screen.findByTestId('script-versions-restore-error')).toHaveTextContent(
      /Kịch bản đã bị người khác lưu trước đó/i,
    );
    expect(onConflict).toHaveBeenCalled();

    const reloadBtn = screen.getByTestId('script-versions-reload-btn');
    fireEvent.click(reloadBtn);
    await waitFor(() => {
      expect(chapterService.getScriptVersions).toHaveBeenCalledTimes(3);
    });
  });

  it('hiện 20 bản đầu, "Xem thêm" mở tiếp phần còn lại', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      ...mockVersions[0],
      id: `ver-${25 - i}`,
      versionNumber: 25 - i,
      message: `Lưu lần ${25 - i}`,
      contentHash: `hash-${25 - i}`,
    }));
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue(many as any);

    render(<ScriptVersionsDrawer chapterId='chap-1' onClose={vi.fn()} />);

    const more = await screen.findByTestId('script-versions-load-more');
    expect(more).toHaveTextContent('20/25');
    expect(screen.queryByText('Lưu lần 1')).not.toBeInTheDocument();

    fireEvent.click(more);
    expect(await screen.findByText('Lưu lần 1')).toBeInTheDocument();
    expect(screen.queryByTestId('script-versions-load-more')).not.toBeInTheDocument();
  });
  it('VER-1/2: hiện nhãn nguồn và số góp ý, bấm số góp ý mở danh sách lọc theo bản', async () => {
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      { ...mockVersions[0], source: 'Restore', restoredFromVersionNumber: 1 },
      { ...mockVersions[1], source: 'Import', openCommentCount: 2, resolvedCommentCount: 1 },
    ] as any);
    const onShowComments = vi.fn();

    render(
      <ScriptVersionsDrawer chapterId='chap-1' onShowComments={onShowComments} onClose={vi.fn()} />,
    );

    expect(await screen.findByText('Khôi phục từ v1')).toBeInTheDocument();
    expect(screen.getByText('Nhập từ nguyên tác')).toBeInTheDocument();
    expect(screen.queryByTestId('version-open-comments-ver-2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('version-open-comments-ver-1'));
    expect(onShowComments).toHaveBeenCalledWith(expect.objectContaining({ id: 'ver-1' }), 'open');
    expect(screen.getByTestId('version-resolved-comments-ver-1')).toHaveTextContent('1 đã sửa');
  });

  it('đánh dấu hai bản rồi so sánh bản cũ với bản mới', async () => {
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue(mockVersions as any);
    render(<ScriptVersionsDrawer chapterId='chap-1' onClose={vi.fn()} />);

    const compare = await screen.findByTestId('compare-picked-versions-btn');
    expect(compare).toBeDisabled();
    expect(compare).toHaveTextContent('Chọn 2 bản để so sánh');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn v2 để so sánh' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn v1 để so sánh' }));
    expect(compare).toHaveTextContent('So sánh v1 và v2');
    fireEvent.click(compare);
    expect(await screen.findByRole('button', { name: 'Danh sách phiên bản' })).toBeInTheDocument();
  });
});
