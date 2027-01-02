import React from 'react';
import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import LettererTranslationMode from './LettererTranslationMode';
import { authService } from '@/services/auth.service';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { aiAgentsService } from '@/services/aiAgents.service';

vi.mock('@/services/auth.service');
vi.mock('@/services/series.service');
vi.mock('@/services/chapter.service');
vi.mock('@/services/assignment.service');
vi.mock('@/services/bible.service');
vi.mock('@/services/chapter-edition.service');

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    measureText: vi.fn().mockReturnValue({ width: 100 }),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    getImageData: vi.fn(),
    putImageData: vi.fn(),
    createImageData: vi.fn(),
    setTransform: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
  });
});

function renderTranslationMode() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = () => {
    const [zoom, setZoom] = React.useState(1);
    return (
      <LettererTranslationMode
        chapterId='chap-1'
        lang='en'
        zoom={zoom}
        setZoom={setZoom}
        selectMode={vi.fn()}
      />
    );
  };

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[
          '/workspaces/ws-1/series/series-1/letterer/desk?chapter=chap-1&lang=en&page=1',
        ]}
      >
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
            element={<Wrapper />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LettererTranslationMode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();

    vi.mocked(authService.getMe).mockResolvedValue({ id: 'user-1' } as any);
    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'series-1',
      title: 'Bão Cát',
      originalLanguage: 'vi',
      readingDirection: 'RightToLeft',
    } as any);
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'series-1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          status: 'InProduction',
          isScriptFrozen: true,
          scriptStatus: 'Frozen',
          versionVector: 1,
          pagesCount: 2,
          createdAt: '2026-10-08T00:00:00Z',
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(assignmentService.getMyTaskLots).mockResolvedValue([]);
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({ entries: [] } as any);
    vi.mocked(chapterEditionService.getMyEditionTasks).mockResolvedValue([]);
    vi.mocked(chapterEditionService.getChapterEditions).mockResolvedValue([
      { languageCode: 'en', isOpened: true } as any,
    ]);
    vi.mocked(chapterEditionService.getPageArtUrl).mockResolvedValue(null);
    vi.mocked(chapterEditionService.getEditionPages).mockResolvedValue([
      {
        pageId: 'page-1',
        pageNumber: 1,
        status: 'InProgress',
        translatedBalloons: 0,
        totalBalloons: 1,
        isGate2Approved: true,
        hasStaleBalloons: false,
        hasHardOverflow: false,
        assigneeUserId: 'user-1',
        assigneeName: 'An',
        isLeadAssignee: false,
      },
      {
        pageId: 'page-2',
        pageNumber: 2,
        status: 'InProgress',
        translatedBalloons: 0,
        totalBalloons: 1,
        isGate2Approved: true,
        hasStaleBalloons: false,
        hasHardOverflow: false,
        assigneeUserId: 'user-1',
        assigneeName: 'An',
        isLeadAssignee: false,
      },
    ]);
    vi.mocked(chapterEditionService.getTranslationWorkspace).mockResolvedValue({
      edition: {
        id: 'ed-1',
        chapterId: 'chap-1',
        languageCode: 'en',
        status: 'Draft',
        isPaid: false,
        priceVnd: 0,
        freePreviewPages: 0,
        version: 1,
        createdAt: '2026-11-01T00:00:00Z',
        assigneeUserId: 'user-1',
      },
      originalLanguage: 'vi',
      canEdit: true,
      pages: [
        {
          pageId: 'page-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          canEdit: true,
          sourceElements: [
            {
              elementId: 's1',
              elementType: 'SPEECH_BALLOON',
              x: 40,
              y: 40,
              width: 300,
              height: 160,
              rotation: 0,
              zIndex: 1,
              text: 'Xin chào 1',
            },
          ],
          elements: [],
          warnings: [],
          untranslatedSourceElementIds: ['s1'],
        },
        {
          pageId: 'page-2',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          canEdit: true,
          sourceElements: [
            {
              elementId: 's2',
              elementType: 'SPEECH_BALLOON',
              x: 40,
              y: 40,
              width: 300,
              height: 160,
              rotation: 0,
              zIndex: 1,
              text: 'Xin chào 2',
            },
          ],
          elements: [],
          warnings: [],
          untranslatedSourceElementIds: ['s2'],
        },
      ],
    });
  });

  it('mặc định tắt applyAiDirectly, ẩn nút Lịch sử và không gọi provenance', async () => {
    const provenanceSpy = vi.spyOn(aiAgentsService, 'getProvenanceReport');
    renderTranslationMode();

    const checkbox = await screen.findByTestId('translation-ai-apply-directly');
    expect(checkbox).not.toBeChecked();
    expect(screen.queryByRole('menuitem', { name: /Lịch sử/i, hidden: true })).toBeNull();
    expect(screen.queryByText('Lịch sử')).toBeNull();
    expect(provenanceSpy).not.toHaveBeenCalled();
  });

  it('translateRemainingPages không gọi saveTranslationElement trước khi chấp nhận; chấp nhận sau khi chuyển trang gửi kèm acceptanceToken', async () => {
    vi.mocked(chapterEditionService.requestTranslationBatch)
      .mockResolvedValueOnce({
        provider: 'Gemini',
        isFallbackUsed: false,
        elements: [
          {
            elementId: 's1',
            text: 'Hello 1',
            sourceText: 'Xin chào 1',
            acceptanceToken: 'token-page-1',
          },
        ],
      })
      .mockResolvedValueOnce({
        provider: 'Gemini',
        isFallbackUsed: false,
        elements: [
          {
            elementId: 's2',
            text: 'Hello 2',
            sourceText: 'Xin chào 2',
            acceptanceToken: 'token-page-2',
          },
        ],
      });

    vi.mocked(chapterEditionService.saveTranslationElement)
      .mockResolvedValueOnce({
        elementId: 'tr-1',
        sourceElementId: 's1',
        elementType: 'SPEECH_BALLOON',
        x: 40,
        y: 40,
        width: 300,
        height: 160,
        rotation: 0,
        zIndex: 1,
        text: 'Hello 1',
        sourceText: 'Xin chào 1',
        isSourceChanged: false,
        version: 1,
      })
      .mockResolvedValueOnce({
        elementId: 'tr-2',
        sourceElementId: 's2',
        elementType: 'SPEECH_BALLOON',
        x: 40,
        y: 40,
        width: 300,
        height: 160,
        rotation: 0,
        zIndex: 1,
        text: 'Hello 2',
        sourceText: 'Xin chào 2',
        isSourceChanged: false,
        version: 1,
      });

    renderTranslationMode();

    const translateChapterBtn = await screen.findByTestId('translation-translate-chapter');
    fireEvent.click(translateChapterBtn);

    await waitFor(() => {
      expect(chapterEditionService.requestTranslationBatch).toHaveBeenCalledTimes(2);
    });
    expect(chapterEditionService.requestTranslationBatch).toHaveBeenNthCalledWith(
      1,
      'chap-1',
      'en',
      'page-1',
      ['s1'],
    );
    expect(chapterEditionService.requestTranslationBatch).toHaveBeenNthCalledWith(
      2,
      'chap-1',
      'en',
      'page-2',
      ['s2'],
    );

    // Chưa chấp nhận: tuyệt đối không gọi saveTranslationElement
    expect(chapterEditionService.saveTranslationElement).not.toHaveBeenCalled();

    // Danh sách trang cho biết cả hai trang (kể cả trang chưa mở) có gợi ý chờ duyệt
    await waitFor(() => expect(screen.getAllByText(/0\/1 câu · 1 gợi ý đang chờ/)).toHaveLength(2));

    // Bấm dịch cả chương lần nữa: không xin lại ô đang có gợi ý chờ
    fireEvent.click(await screen.findByTestId('translation-translate-chapter'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(chapterEditionService.requestTranslationBatch).toHaveBeenCalledTimes(2);

    // Chấp nhận gợi ý trên trang 1
    const acceptAllPage1 = await screen.findByRole('button', { name: /Dùng tất cả/i });
    fireEvent.click(acceptAllPage1);

    await waitFor(() => {
      expect(chapterEditionService.saveTranslationElement).toHaveBeenCalledWith(
        'page-1',
        'en',
        's1',
        expect.objectContaining({
          text: 'Hello 1',
          acceptanceToken: 'token-page-1',
        }),
      );
    });

    // Chuyển sang trang 2: gợi ý trang 2 vẫn còn và chưa lưu cho tới khi Letterer chấp nhận
    expect(chapterEditionService.saveTranslationElement).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Trang 2/i }));

    const acceptAllPage2 = await screen.findByRole('button', { name: /Dùng tất cả/i });
    expect(chapterEditionService.saveTranslationElement).toHaveBeenCalledTimes(1);

    fireEvent.click(acceptAllPage2);

    await waitFor(() => {
      expect(chapterEditionService.saveTranslationElement).toHaveBeenCalledWith(
        'page-2',
        'en',
        's2',
        expect.objectContaining({
          text: 'Hello 2',
          acceptanceToken: 'token-page-2',
        }),
      );
    });
  });
});
