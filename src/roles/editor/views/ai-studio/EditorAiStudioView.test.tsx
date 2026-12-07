import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditorAiStudioView } from './EditorAiStudioView';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import {
  AiImageApiError,
  aiImageDraftsService,
  type AiImageDraftDto,
} from '@/services/aiImageDrafts.service';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('@/services/series.service', () => ({ seriesService: { getSeriesById: vi.fn() } }));
vi.mock('@/services/chapter.service', () => ({
  chapterService: { getChaptersBySeries: vi.fn(), getScriptWorkingCopy: vi.fn() },
}));
vi.mock('@/services/page.service', () => ({ pageService: { getPagesByChapter: vi.fn() } }));
vi.mock('@/services/panel.service', () => ({ panelService: { getPanelsByPage: vi.fn() } }));
vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: {
      getDraftImagePath: (s: string, d: string) => `/api/series/${s}/ai-image-drafts/${d}/image`,
      listPanelDrafts: vi.fn(),
      previewPrompt: vi.fn(),
      createDraft: vi.fn(),
      useDraft: vi.fn(),
      discardDraft: vi.fn(),
      getChapterAiReview: vi.fn(),
    },
  };
});

const readyDraft = {
  id: 'd-1',
  panelId: 'pn-1',
  status: 'Ready',
  provider: 'gemini',
  model: 'img-1',
  seed: 42,
  createdAt: '2026-12-05T10:00:00Z',
  editablePrompt: '',
  lockedConstraints: '',
} as AiImageDraftDto;

const renderView = (aiImageLevel: 'Off' | 'DraftPerStep' = 'DraftPerStep') => {
  vi.mocked(seriesService.getSeriesById).mockResolvedValue({
    id: 'ser-1',
    title: 'Kiếm Sĩ',
    aiImageLevel,
  } as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/ai-images']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/ai-images'
            element={<EditorAiStudioView />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('EditorAiStudioView (Q45)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        { id: 'ch-1', chapterNumber: 1, title: 'Mở đầu', pagesCount: 1, status: 'InProduction' },
      ],
    } as never);
    vi.mocked(chapterService.getScriptWorkingCopy).mockResolvedValue({
      rows: [{ key: 'r1', type: 'Action', page: 1, panel: 1, text: 'Kiếm sĩ rút kiếm' }],
    } as never);
    vi.mocked(pageService.getPagesByChapter).mockResolvedValue([
      { id: 'pg-1', pageNumber: 1 },
    ] as never);
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'pn-1', pageId: 'pg-1', panelNumber: 1, readingOrder: 1, direction: 'Toàn cảnh' },
    ] as never);
    vi.mocked(aiImageDraftsService.listPanelDrafts).mockResolvedValue([readyDraft]);
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([]);
  });

  it('Series tắt AI: hiện trạng thái trống, không tải chương', async () => {
    renderView('Off');
    expect(await screen.findByTestId('ai-studio-off')).toBeInTheDocument();
    expect(chapterService.getChaptersBySeries).not.toHaveBeenCalled();
  });

  it('hiện panel, kịch bản panel và nguồn gốc ảnh của nháp', async () => {
    renderView();
    expect(await screen.findByTestId('ai-studio-panel-pn-1')).toBeInTheDocument();
    expect(await screen.findByText('Kiếm sĩ rút kiếm')).toBeInTheDocument();
    const provenance = await screen.findByTestId('ai-studio-provenance');
    expect(within(provenance).getByText(/gemini · img-1/)).toBeInTheDocument();
    expect(within(provenance).getByText('42')).toBeInTheDocument();
  });

  it('Sinh ảnh gửi ghi chú cho panel đang chọn', async () => {
    vi.mocked(aiImageDraftsService.createDraft).mockResolvedValue({
      ...readyDraft,
      id: 'd-2',
      status: 'Queued',
    });
    renderView();
    await screen.findByTestId('ai-studio-panel-pn-1');
    fireEvent.change(screen.getByTestId('ai-studio-instruction'), {
      target: { value: ' góc thấp ' },
    });
    fireEvent.click(screen.getByTestId('ai-studio-generate-btn'));
    await waitFor(() =>
      expect(aiImageDraftsService.createDraft).toHaveBeenCalledWith('ser-1', 'pn-1', {
        instruction: 'góc thấp',
        editedPrompt: null,
      }),
    );
  });

  it('chốt ảnh bị 409 AI_DRAFT_OUTDATED: hỏi lại rồi gửi acceptOutdatedContent', async () => {
    vi.mocked(aiImageDraftsService.useDraft)
      .mockRejectedValueOnce(new AiImageApiError('outdated', 'AI_DRAFT_OUTDATED', 409))
      .mockResolvedValueOnce({} as never);
    renderView();
    const useBtn = await screen.findByTestId('ai-studio-use-btn');
    await waitFor(() => expect(useBtn).not.toBeDisabled());
    fireEvent.click(useBtn);
    await waitFor(() =>
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledWith('ser-1', 'd-1', undefined),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Vẫn chọn' }));
    await waitFor(() =>
      expect(aiImageDraftsService.useDraft).toHaveBeenLastCalledWith('ser-1', 'd-1', {
        acceptOutdatedContent: true,
      }),
    );
  });

  it('Producer trả sửa trang: hiện lý do trên AI Studio', async () => {
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([
      {
        chapterId: 'ch-1',
        pageId: 'pg-1',
        pageNumber: 1,
        panelsTotal: 1,
        panelsChosen: 1,
        running: 0,
        state: 'ChangesRequested',
        latestReview: {
          decision: 'ChangesRequested',
          note: 'Sai màu tóc',
          reviewedByUserId: 'u-p',
          createdAt: '2026-12-06T08:00:00Z',
        },
      },
    ]);
    renderView();
    expect(await screen.findByTestId('ai-studio-returned')).toHaveTextContent('Sai màu tóc');
  });

  it('chương PreProduction: nút sinh ảnh bị khoá', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'ch-1',
          chapterNumber: 1,
          title: 'Mở đầu',
          pagesCount: 1,
          status: 'PreProduction',
          scriptStatus: 'Draft',
        },
      ],
    } as never);
    renderView();
    const generateBtn = await screen.findByTestId('ai-studio-generate-btn');
    expect(generateBtn).toBeDisabled();
  });
});
