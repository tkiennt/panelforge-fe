import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { buildPageComposite } from '@/shared/utils/compositePageRenderer';
import { HandoverDetails } from './HandoverDetails';

vi.mock('@/services/assignment.service', () => ({
  assignmentService: { getChangeRequests: vi.fn() },
}));
vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    getArtworks: vi.fn(),
    getArtworkAccessLink: vi.fn().mockResolvedValue({ url: '/a.png' }),
  },
  resolveArtworkUrl: (u: string) => u,
}));
vi.mock('@/services/panel.service', () => ({
  panelService: { getPanelsByPage: vi.fn().mockResolvedValue([]) },
}));
vi.mock('@/shared/utils/compositePageRenderer', () => ({
  buildPageComposite: vi.fn().mockResolvedValue({ dataUrl: 'data:image/png;base64,DRAFT' }),
}));

const task = {
  id: 'task-1',
  pageId: 'page-1',
  pipelineStageId: 'stage-ink',
  status: 'InProgress',
  openChangeRequestCount: 1,
} as never;

describe('HandoverDetails (ASG-11)', () => {
  it('ghép ảnh bản đang làm từ artwork tải sau lần nộp và liệt kê yêu cầu sửa còn mở', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([
      { id: 'cr-1', status: 'Open', description: 'Lệch nét tay', dueDate: '2026-12-05T16:59:59Z' },
      { id: 'cr-2', status: 'Verified', description: 'Đã đóng' },
    ] as never);
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      { id: 'old', panelId: 'p1', createdAt: '2026-12-01T00:00:00Z' },
      { id: 'new', panelId: 'p1', createdAt: '2026-12-03T00:00:00Z' },
    ] as never);
    const onOpen = vi.fn();

    render(
      <I18nProvider>
        <HandoverDetails
          chapterId='ch-1'
          task={task}
          lastSubmittedAt='2026-12-02T00:00:00Z'
          onOpenSlides={onOpen}
        />
      </I18nProvider>,
    );

    expect(assignmentService.getChangeRequests).toHaveBeenCalledWith('ch-1', {
      stageTaskId: 'task-1',
    });
    const list = await screen.findByTestId('handover-open-requests-task-1');
    expect(list.textContent).toContain('Lệch nét tay');
    expect(list.textContent).not.toContain('Đã đóng');

    fireEvent.click(await screen.findByTestId('handover-draft-task-1'));
    expect(vi.mocked(buildPageComposite).mock.calls[0][0].artworks.map((a) => a.id)).toEqual([
      'new',
    ]);
    expect(onOpen).toHaveBeenCalledWith([
      expect.objectContaining({ src: 'data:image/png;base64,DRAFT' }),
    ]);
  });

  it('báo chưa có ảnh mới khi không có artwork sau lần nộp', async () => {
    vi.mocked(assignmentService.getChangeRequests).mockResolvedValue([]);
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      { id: 'old', panelId: 'p1', createdAt: '2026-12-01T00:00:00Z' },
    ] as never);

    render(
      <I18nProvider>
        <HandoverDetails
          chapterId='ch-1'
          task={task}
          lastSubmittedAt='2026-12-02T00:00:00Z'
          onOpenSlides={vi.fn()}
        />
      </I18nProvider>,
    );

    expect(await screen.findByTestId('handover-draft-empty-task-1')).toBeTruthy();
  });
});
