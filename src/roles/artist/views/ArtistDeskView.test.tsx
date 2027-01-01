import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  act,
  render as renderUi,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { buildArtistDeskUrl } from '@/app/routePaths';
import { ArtistDeskView } from './ArtistDeskView';
import { cropNormalizedBoxes } from '../utils/cropPanelArtwork';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService } from '@/services/chapter-edition.service';
import { elementService } from '@/services/element.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { scriptLineService } from '@/services/scriptLine.service';
import { bibleService } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { pipelineService } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { frameTemplateService } from '@/services/frameTemplate.service';
import { artworkService } from '@/services/artwork.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';

// The real hook opens a SignalR connection. Against a running API its 401 ends the session and
// removes `user` from localStorage mid-test, which hides the Artist AI buttons in later tests.
vi.mock('@/shared/features/production-workspace/useChapterLiveUpdates', () => ({
  useChapterLiveUpdates: () => {},
}));
import { FocusWorkspaceLayout } from '@/app/FocusWorkspaceLayout';
import { FocusHeaderContext, type FocusHeaderConfig } from '@/app/focusHeaderContext';
import { ToastProvider } from '@/shared/context/ToastContext';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';
import { beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('../utils/cropPanelArtwork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/cropPanelArtwork')>()),
  cropNormalizedBoxes: vi.fn(),
}));

const render = (ui: React.ReactElement) =>
  renderUi(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

beforeEach(() => {
  vi.spyOn(assignmentService, 'getMyWork').mockResolvedValue([]);
  vi.spyOn(chapterEditionService, 'getMyEditionTasks').mockResolvedValue([]);
  vi.spyOn(assignmentService, 'getChangeRequests').mockResolvedValue([]);
  vi.spyOn(assignmentService, 'getVisualConsistencyReport').mockResolvedValue(null as any);
  vi.spyOn(chapterEditionService, 'getChapterEditions').mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ArtistDeskView - Integrated Canva Sidebar (Script & Bible) + Bottom Page Manager', () => {
  it('renders no AI tools for a legacy series still at DraftPerStep (X12a)', async () => {
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 'ser-1',
      workspaceId: 'ws-1',
      title: 'AI-enabled series',
      readingDirection: 0,
      genre: 'Action',
      format: 'Manga',
      // Giá trị cũ không còn trong kiểu AiImageLevel (spec V3 §6.3 X12a)
      aiImageLevel: 'DraftPerStep' as never,
      createdAt: '2026-01-01T00:00:00Z',
      chaptersCount: 0,
      chapters: [],
    });

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(seriesService.getSeriesById).toHaveBeenCalledWith('ser-1'));
    expect(screen.queryByTestId('panel-ai-tools')).not.toBeInTheDocument();
    expect(screen.queryByTestId('inspector-tab-ai')).not.toBeInTheDocument();
  });

  it('renders ArtistCanvaSidebar with Script and Series Bible tabs beside the page list', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    // Main desk container
    expect(screen.getByTestId('artist-desk')).toBeInTheDocument();

    // Left Sidebar (ArtistCanvaSidebar) exists with Pages, Script, and Bible tabs (Stitch rail)
    expect(screen.getByTestId('artist-desk-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('canva-tab-pages')).toBeInTheDocument();
    expect(screen.getByTestId('canva-tab-script')).toBeInTheDocument();
    expect(screen.getByTestId('canva-tab-bible')).toBeInTheDocument();
    // Cột phải mở sẵn ở tab Trang này.
    expect(screen.getByTestId('canva-tab-pages')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('split-panel-strip')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('canva-tab-script'));
    expect(screen.getByTestId('canva-secondary-drawer')).not.toHaveClass('w-0');
    expect(screen.getByTestId('canva-drawer-script')).toBeInTheDocument();

    // Canvas Shell & Clean Blank Manga Paper
    expect(screen.getByTestId('artist-canvas-shell')).toBeInTheDocument();
    expect(screen.getByTestId('artist-blank-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('artist-canvas-surface')).toBeInTheDocument();

    // Cột trang bên trái và cụm thu phóng trên thanh trên trang
    expect(screen.getByTestId('canva-drawer-pages')).toBeInTheDocument();
    expect(screen.getByTestId('canva-bottom-bar')).toBeInTheDocument();

    // Page thumbnails are rendered
    expect(screen.getByTestId('canva-page-card-1')).toBeInTheDocument();
    expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 6');
  });

  it('switches between Script and Bible tabs in sidebar drawer', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId('canva-tab-script'));
    expect(screen.getByTestId('canva-secondary-drawer')).not.toHaveClass('w-0');

    // Switch to Bible tab
    fireEvent.click(screen.getByTestId('canva-tab-bible'));
    expect(screen.getByTestId('canva-secondary-drawer')).not.toHaveClass('w-0');
  });

  it('selects a different page and hides add, duplicate and delete page buttons (TASK-74.3)', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    const card2 = screen.getByTestId('canva-page-card-2');
    fireEvent.click(card2);
    expect(card2).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('2 / 6');

    expect(screen.queryByTestId('canva-add-page-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canva-btn-add-page-header')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Xoá trang')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Nhân bản trang')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Nhân đôi trang')).not.toBeInTheDocument();
  });

  it('defaults script to the current page and supports the full chapter mode', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    // Script opens as one continuous chapter.
    fireEvent.click(screen.getByTestId('canva-tab-script'));
    expect(screen.getByTestId('canva-script-mode-all')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-line-line-1')).toBeInTheDocument();
    expect(screen.getByTestId('script-line-line-6')).toBeInTheDocument();

    // Filter to current page mode -> shows Page 1 only, then updates to Page 2 when page 2 selected
    fireEvent.click(screen.getByTestId('canva-script-mode-current-page'));
    expect(screen.getByTestId('script-line-line-1')).toBeInTheDocument();
    expect(screen.queryByTestId('script-line-line-6')).not.toBeInTheDocument();

    const card2 = screen.getByTestId('canva-page-card-2');
    fireEvent.click(card2);
    expect(screen.getByTestId('script-passage-2-1')).toBeInTheDocument();
    expect(screen.getByTestId('script-line-line-6')).toBeInTheDocument();
    expect(screen.queryByTestId('script-line-line-1')).not.toBeInTheDocument();
  });
});

describe('ArtistDeskView - Tải ảnh cả trang rồi tự tách khung', () => {
  const pageId = '11111111-1111-1111-1111-111111111111';
  const box = (order: number, y: number) => ({ order, bbox: [0, y, 1200, 900], polygon: [] });

  const openDesk = async () => {
    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
      {
        id: pageId,
        chapterId: 'chap-1',
        pageNumber: 1,
        widthPx: 1200,
        heightPx: 1800,
        layoutFormat: 'B5',
        dpi: 300,
        elementsCount: 1,
      },
    ]);
    // Trang đã có sẵn một khung từ kịch bản nhưng chưa có tranh.
    vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
      {
        id: '22222222-2222-2222-2222-222222222221',
        pageId,
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
        createdAt: new Date().toISOString(),
      },
    ]);
    vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
    const uploadSpy = vi.spyOn(artworkService, 'uploadArtwork');
    vi.stubGlobal('fetch', async () => ({
      ok: true,
      blob: async () => new Blob(['page'], { type: 'image/png' }),
    }));
    vi.mocked(cropNormalizedBoxes).mockImplementation(
      async (_image, boxes) =>
        boxes.map((_, i) => ({
          url: `blob:cut-${i + 1}`,
          file: new File(['cut'], `panel-${i + 1}.png`),
          oversized: false,
        })) as any,
    );
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:page', revokeObjectURL: () => undefined }),
    );
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
        <ToastProvider>
          <ConfirmProvider>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
              />
            </Routes>
          </ConfirmProvider>
        </ToastProvider>
      </MemoryRouter>,
    );
    await screen.findByTestId('canvas-panel-frame-1');
    return uploadSpy;
  };

  const dropPage = () =>
    fireEvent.drop(screen.getByTestId('artist-canvas-surface'), {
      dataTransfer: { files: [new File(['page'], 'page.png', { type: 'image/png' })] },
    });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(cropNormalizedBoxes).mockReset();
  });

  it('thả ảnh lên trang có khung trống thì tách ngay, chưa lưu gì lên máy chủ', async () => {
    const splitSpy = vi.spyOn(panelService, 'splitArtwork').mockResolvedValue({
      width: 1200,
      height: 1800,
      panels: [box(1, 0), box(2, 900)],
      bubbles: [],
    } as any);
    const uploadSpy = await openDesk();
    expect(screen.getByTestId('canvas-drop-page-upload-btn')).toBeInTheDocument();

    dropPage();

    expect(await screen.findByTestId('composed-panel-image-2')).toBeInTheDocument();
    expect(splitSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByAltText('page.png')).toHaveStyle({ opacity: '0' });
    expect(screen.getByTestId('canvas-btn-save-layout')).toBeEnabled();
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it('không tách được thì giữ ảnh gốc và khung cũ để bấm tách lại', async () => {
    vi.spyOn(panelService, 'splitArtwork').mockRejectedValue(new Error('Máy chủ bận'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await openDesk();

    dropPage();

    expect(await screen.findByText('Máy chủ bận')).toBeInTheDocument();
    expect(screen.getByAltText('page.png')).toHaveStyle({ opacity: '1' });
    expect(screen.getByTestId('btn-split-panels-simple')).toBeEnabled();
  });
});

describe('ArtistDeskView - Real API Series Bible & Continuous Script Integration', () => {
  it('fetches real Series Bible and Script across pages and panels without card boxes', async () => {
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValueOnce({
      id: 'ser-real',
      workspaceId: 'ws-1',
      title: 'Huyền Thoại Phương Đông',
      readingDirection: 0,
      genre: 'Action',
      format: 'Manga',
      createdAt: '2026-01-01T00:00:00Z',
      chaptersCount: 1,
      chapters: [],
    });

    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValueOnce({
      items: [
        {
          id: 'chap-real-1',
          seriesId: 'ser-real',
          chapterNumber: 1,
          title: 'Khởi Hành Lúc Bình Minh',
          // The desk reads the frozen script (or the last submitted version), never the draft.
          isScriptFrozen: true,
          versionVector: 1,
          createdAt: '2026-01-01T00:00:00Z',
          pagesCount: 2,
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });

    vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValueOnce({
      id: 'bible-real',
      seriesId: 'ser-real',
      workspaceId: 'ws-1',
      name: 'Huyền Thoại Phương Đông',
      version: 1,
      entries: [
        {
          id: 'char-kuro',
          seriesBibleId: 'bible-real',
          category: 'Character',
          code: 'CHAR-01',
          name: 'Kurogane',
          subtitle: 'Thợ Rèn Kiếm',
          description: 'Thợ rèn ẩn danh mang cánh tay máy.',
          detailsJson: JSON.stringify({
            attributes: {
              appearance: 'Tóc bạc cắt ngắn, áo choàng đen',
            },
            visualNotes: ['Vết sẹo chữ X ở cổ tay trái'],
          }),
          referenceImageUrl: 'https://example.com/kurogane.png',
          priority: 'CanonCritical',
          strictCheck: true,
          isActive: true,
          createdAt: '2026-01-01T00:00:00Z',
          effectiveRevision: {
            id: 'rev-1',
            bibleEntryId: 'char-kuro',
            versionNumber: 1,
            summary: 'Bản canon đầu tiên',
            snapshotJson: '{}',
            contentHash: 'hash-1',
            stageName: 'Mặc định',
            isInitialVersion: true,
            createdAt: '2026-01-01T00:00:00Z',
            reviewStatus: 'CanonLocked',
          },
        },
      ],
    });

    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValueOnce([
      {
        id: 'pg-1',
        chapterId: 'chap-real-1',
        pageNumber: 1,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 1,
      },
      {
        id: 'pg-2',
        chapterId: 'chap-real-1',
        pageNumber: 2,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 1,
      },
    ]);

    vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pageId: string) => {
      if (pageId === 'pg-1') {
        return [
          {
            id: 'pnl-1-1',
            pageId: 'pg-1',
            panelNumber: 1,
            boundingBox: '{}',
            readingOrder: 1,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ];
      }
      if (pageId === 'pg-2') {
        return [
          {
            id: 'pnl-2-2',
            pageId: 'pg-2',
            panelNumber: 2,
            boundingBox: '{}',
            readingOrder: 2,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ];
      }
      return [];
    });

    vi.spyOn(scriptLineService, 'getChapterScriptLines').mockResolvedValueOnce([
      {
        id: 'ln-1',
        lineOrder: 1,
        stageDirection: 'Tia lửa bắn tung toé trên mặt đe.',
        dialogueText: 'Thanh kiếm này vẫn chưa đủ sắc.',
        speakerLabel: 'char-kuro',
        panelId: 'pnl-1-1',
        narrationMode: 'Present',
      },
      {
        id: 'ln-2',
        lineOrder: 2,
        dialogueText: 'Chúng ta cần thêm tinh thể băng.',
        speakerLabel: 'char-kuro',
        panelId: 'pnl-2-2',
        narrationMode: 'Flashback',
      },
      {
        id: 'ln-3',
        lineOrder: 3,
        stageDirection: 'Cảnh chuyển sang bầu trời đầy mây xám (chưa gán trang).',
        panelId: null,
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-real/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByTestId('canva-tab-script'));
    await waitFor(() => {
      expect(screen.getByTestId('script-line-ln-1')).toBeInTheDocument();
    });

    // Opt into the full chapter before verifying cross-page and unpaged content.
    fireEvent.click(screen.getByTestId('canva-script-mode-all'));
    expect(screen.getByTestId('script-passage-1-1')).toBeInTheDocument();
    expect(screen.getByTestId('script-passage-2-2')).toBeInTheDocument();
    // Character name resolved from Bible entry ID
    expect(screen.getAllByText('Kurogane').length).toBeGreaterThanOrEqual(2);
    expect(
      within(screen.getByTestId('canva-drawer-script')).getByText(
        /Thanh kiếm này vẫn chưa đủ sắc\./i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Chúng ta cần thêm tinh thể băng\./i)).toBeInTheDocument();
    // Unpaged line still flows cleanly under the unpaged section
    expect(screen.getByTestId('script-unpaged-lines')).toBeInTheDocument();
    expect(
      screen.getAllByText(/Cảnh chuyển sang bầu trời đầy mây xám/i).length,
    ).toBeGreaterThanOrEqual(1);

    // Open Series Bible tab & verify parsed visualNotes + image + CanonLocked badge
    fireEvent.click(screen.getByTestId('canva-tab-bible'));
    await waitFor(() => {
      expect(screen.getByTestId('bible-entity-char-kuro')).toBeInTheDocument();
    });
    expect(screen.getAllByText('Thợ rèn ẩn danh mang cánh tay máy.').length).toBeGreaterThan(0);
    expect(screen.getByText('Ngoại hình: Tóc bạc cắt ngắn, áo choàng đen')).toBeInTheDocument();
    expect(screen.getByText('Vết sẹo chữ X ở cổ tay trái')).toBeInTheDocument();
    expect(screen.getByText('Đã chốt')).toBeInTheDocument();
    expect(screen.getByTestId('bible-entity-char-kuro').querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/kurogane.png',
    );
  });
});

describe('ArtistDeskView - Header Colors, Stage Progression & Series/Chapter Paths', () => {
  it('shows a waiting state when a pre-production chapter is opened directly', async () => {
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValueOnce({
      items: [
        {
          id: 'chap-draft',
          seriesId: 'ser-1',
          chapterNumber: 2,
          status: 'PreProduction',
          isScriptFrozen: false,
          versionVector: 1,
          createdAt: '2026-01-01T00:00:00Z',
          pagesCount: 0,
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });

    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/artist/desk?chapterId=chap-draft']}
      >
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByTestId('artist-desk-chapter-blocked')).toHaveTextContent(
      'Chờ Producer bắt đầu sản xuất',
    );
    expect(screen.queryByTestId('artist-desk')).not.toBeInTheDocument();
  });

  it('displays system warm-paper header with series link, chapter switcher, and advances Pencil -> Ink and completes without a Letter stage', async () => {
    vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
      id: 'ser-1',
      workspaceId: 'ws-1',
      title: 'Kiếm Sĩ Phương Đông',
      readingDirection: 0,
      genre: 'Action',
      format: 'Manga',
      createdAt: '2026-01-01T00:00:00Z',
      chaptersCount: 2,
      chapters: [],
    });

    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'ser-1',
          chapterNumber: 1,
          title: 'Khởi Hành',
          versionVector: 1,
          createdAt: '2026-01-01T00:00:00Z',
          pagesCount: 1,
        },
        {
          id: 'chap-2',
          seriesId: 'ser-1',
          chapterNumber: 2,
          title: 'Cơn Bão Đêm',
          versionVector: 1,
          createdAt: '2026-01-02T00:00:00Z',
          pagesCount: 1,
        },
      ],
      totalCount: 2,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });

    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
      id: 'pipe-1',
      seriesId: 'ser-1',
      name: 'Quy trình chuẩn',
      stages: [
        {
          id: 'st-script',
          name: 'Kịch bản (Script)',
          slug: 'script',
          stageOrder: 1,
          allowedRole: 'Writer',
          isApprovalGate: false,
          isInitial: true,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-pencil',
          name: 'Nét chì (Pencil)',
          slug: 'pencil',
          stageOrder: 2,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-ink',
          name: 'Đi nét mực (Ink)',
          slug: 'ink',
          stageOrder: 3,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-dialogue',
          name: 'Dialogue',
          slug: 'lettering',
          stageOrder: 4,
          allowedRole: 'Letterer',
          isApprovalGate: true,
          isInitial: false,
          isTerminal: true,
          isEnabled: true,
        },
      ],
      transitions: [],
    });

    const gridCell = (id: string, stage: string, status: string) => ({
      id,
      pipelineStageId: stage,
      pageId: null,
      status,
      lotId: `lot-${id}`,
      assigneeUserId: 'user-1',
      isInputOutdated: false,
      isStartable: true,
      rowVersion: 1,
    });
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      lots: [],
      tasks: [
        gridCell('cell-pencil', 'st-pencil', 'InProgress'),
        gridCell('cell-ink', 'st-ink', 'Assigned'),
        gridCell('cell-letter', 'st-dialogue', 'Assigned'),
      ],
    } as any);
    vi.spyOn(assignmentService, 'startStageTask').mockResolvedValue(undefined as any);
    const submitSpy = vi
      .spyOn(assignmentService, 'submitStageTasks')
      .mockImplementation(async (_, ids) =>
        ids.map((id) => ({ ...gridCell(id, '', 'Submitted') }) as any),
      );

    const pagesSpy = vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([]);

    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/chapters/chap-1/artist?from=grid']}
      >
        <Routes>
          <Route
            element={
              <FocusWorkspaceLayout
                currentUser={{
                  name: 'Họa Sĩ A',
                  role: 'USER',
                  workspaceRole: 'ARTIST' as any,
                  activeRoles: ['ARTIST'],
                  avatarInitials: 'HA',
                }}
              />
            }
          >
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/chapters/:chapterId/artist'
              element={<ArtistDeskView workspaceRole='ARTIST' />}
            />
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
              element={<div data-testid='letterer-destination' />}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    // Only a single system-colored header renders
    const headers = screen.getAllByTestId('focus-studio-header');
    expect(headers).toHaveLength(1);
    expect(headers[0]).toHaveClass('bg-studio-paper-pure', 'border-studio-line-soft');

    // Nút quay về ghi "‹ Ch.N" và mở khung chương; tên series nằm ở tooltip (plan 17 §4.3).
    await waitFor(() => {
      expect(screen.getByTestId('focus-series-link')).toHaveTextContent('‹ Ch.1');
    });
    expect(screen.getByTestId('focus-series-link')).toHaveAttribute(
      'title',
      expect.stringContaining('Kiếm Sĩ Phương Đông'),
    );
    expect(screen.getByTestId('focus-series-link')).toHaveAttribute(
      'href',
      expect.stringContaining('/workspaces/ws-1/series/ser-1/production?chapter=chap-1&tab=grid'),
    );

    const chapterSelect = await screen.findByTestId('focus-chapter-select');
    expect(chapterSelect).toHaveValue('chap-1');
    expect(pagesSpy).toHaveBeenCalledWith('chap-1');
    expect(chapterSelect).toHaveTextContent('Chương 1: Khởi Hành');
    expect(chapterSelect).toHaveTextContent('Chương 2: Cơn Bão Đêm');

    // Artist production has only Pencil and Ink for this pipeline.
    await waitFor(() => {
      expect(screen.getByTestId('focus-stage-step-0')).toHaveTextContent('Phác thảo');
    });
    expect(screen.getByTestId('focus-stage-step-1')).toHaveTextContent('Đi nét');
    expect(screen.queryByTestId('focus-stage-step-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute('data-stage-state', 'current');
    expect(screen.getByTestId('focus-stage-step-1')).toHaveAttribute(
      'data-stage-state',
      'upcoming',
    );
    expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute('data-stage-state', 'current');
    expect(screen.queryByText(/SHA-256|CAS|DPI|Canon|Zen Mode/i)).not.toBeInTheDocument();

    // Submit 1: Pencil -> Ink
    fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-pencil']);
      expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
        'data-stage-state',
        'completed',
      );
      expect(screen.getByTestId('focus-stage-step-1')).toHaveAttribute(
        'data-stage-state',
        'current',
      );
    });

    // Stage status bar is read-only: clicking previous Pencil stage must NOT revert from Ink
    expect(screen.getByTestId('focus-stage-step-0')).not.toHaveClass('cursor-pointer');
    fireEvent.click(screen.getByTestId('focus-stage-step-0'));
    expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
      'data-stage-state',
      'completed',
    );
    expect(screen.getByTestId('focus-stage-step-1')).toHaveAttribute('data-stage-state', 'current');

    // Submit 2: Ink completes the Artist workflow.
    fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-ink']);
      expect(submitSpy).not.toHaveBeenCalledWith('chap-1', ['cell-letter']);
      expect(screen.getByTestId('focus-stage-completed-badge')).toHaveTextContent(
        'Đã nộp chờ duyệt',
      );
    });

    // Switching chapter reloads the selected chapter
    fireEvent.change(screen.getByTestId('focus-chapter-select'), { target: { value: 'chap-2' } });
    await waitFor(() => {
      expect(pagesSpy).toHaveBeenCalledWith('chap-2');
    });
  });

  it('warns instead of advancing when the active stage has no matching assignment', async () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
        <ToastProvider>
          <ConfirmProvider>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
              />
            </Routes>
          </ConfirmProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

    expect(await screen.findByText('Không thể nộp công đoạn')).toBeInTheDocument();
    expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute('data-stage-state', 'current');
  });

  it('redirects a legacy Artist Lettering entry without submitting a Letter cell', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 'letterer-1' }));
    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
      id: 'pipe-1',
      seriesId: 'ser-1',
      name: 'Quy trình chuẩn',
      stages: [
        {
          id: 'st-pencil',
          name: 'Pencil',
          slug: 'pencil',
          stageOrder: 1,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: true,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-ink',
          name: 'Ink',
          slug: 'ink',
          stageOrder: 2,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-letter',
          name: 'Lettering',
          slug: 'lettering',
          stageOrder: 3,
          allowedRole: 'Letterer',
          isApprovalGate: true,
          isInitial: false,
          isTerminal: true,
          isEnabled: true,
        },
      ],
      transitions: [],
    } as any);
    const cell = (id: string, stage: string, assignee: string, status: string) => ({
      id,
      pipelineStageId: stage,
      pageId: null,
      status,
      lotId: `lot-${id}`,
      assigneeUserId: assignee,
      isInputOutdated: false,
      isStartable: true,
      rowVersion: 1,
    });
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      lots: [],
      tasks: [
        cell('c-pencil', 'st-pencil', 'artist-1', 'InProgress'),
        cell('c-letter', 'st-letter', 'letterer-1', 'Assigned'),
      ],
    } as any);
    vi.spyOn(assignmentService, 'startStageTask').mockResolvedValue(undefined as any);
    const submitSpy = vi
      .spyOn(assignmentService, 'submitStageTasks')
      .mockRejectedValue(new Error('Bạn không phải người nhận ô này.'));

    try {
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/letterer?chapterId=chap-1']}>
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/letterer'
                  element={
                    <ArtistDeskView
                      workspaceRole='LETTERER'
                      initialScriptLines={[]}
                      initialSidebarTab='lettering'
                    />
                  }
                />
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
                  element={<div data-testid='letterer-destination' />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

      expect(await screen.findByTestId('letterer-destination')).toBeInTheDocument();
      expect(submitSpy).not.toHaveBeenCalled();
    } finally {
      localStorage.removeItem('user');
    }
  });

  it('TASK-74.1: artist cannot reopen an approved Pencil from the desk', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
    vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
      id: 'pipe-1',
      seriesId: 'ser-1',
      name: 'Quy trình chuẩn',
      stages: [
        {
          id: 'st-pencil',
          name: 'Pencil',
          slug: 'pencil',
          stageOrder: 1,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: true,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-ink',
          name: 'Ink',
          slug: 'ink',
          stageOrder: 2,
          allowedRole: 'Artist',
          isApprovalGate: false,
          isInitial: false,
          isTerminal: false,
          isEnabled: true,
        },
        {
          id: 'st-letter',
          name: 'Lettering',
          slug: 'lettering',
          stageOrder: 3,
          allowedRole: 'Letterer',
          isApprovalGate: true,
          isInitial: false,
          isTerminal: true,
          isEnabled: true,
        },
      ],
      transitions: [],
    } as any);
    const cell = (id: string, stage: string, assignee: string, status: string) => ({
      id,
      pipelineStageId: stage,
      pageId: null,
      status,
      lotId: `lot-${id}`,
      assigneeUserId: assignee,
      isInputOutdated: false,
      isStartable: true,
      rowVersion: 1,
    });
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'chap-1',
      pages: [],
      lots: [],
      stages: [
        { id: 'st-pencil', name: 'Pencil', stageOrder: 1, allowedRole: 'Artist', isEnabled: true },
        { id: 'st-ink', name: 'Ink', stageOrder: 2, allowedRole: 'Artist', isEnabled: true },
      ],
      tasks: [
        { ...cell('c-pencil', 'st-pencil', 'artist-1', 'Approved'), pageId: 'pg-r1' },
        { ...cell('c-ink', 'st-ink', 'artist-1', 'Assigned'), pageId: 'pg-r1' },
      ],
    } as any);
    vi.spyOn(assignmentService, 'startStageTask').mockResolvedValue(undefined as any);
    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
      {
        id: 'pg-r1',
        chapterId: 'chap-1',
        pageNumber: 1,
        widthPx: 1200,
        heightPx: 1800,
        layoutFormat: 'PORTRAIT',
        dpi: 300,
        elementsCount: 0,
      },
    ] as any);
    const rollbackSpy = vi
      .spyOn(assignmentService, 'rollbackToPencil')
      .mockResolvedValue({ task: {} as any, outdatedTaskIds: [] } as any);
    try {
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist'
                  element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

      // Pencil đã duyệt chỉ Editor/Producer mở lại; Artist chỉ rút bài khi Pencil còn chờ duyệt.
      fireEvent.click(await screen.findByTestId('focus-stage-menu-btn'));
      expect(await screen.findByRole('button', { name: /Rút bài/ })).toBeDisabled();
      expect(screen.queryByRole('button', { name: /Sửa lại Pencil/ })).toBeNull();
      expect(rollbackSpy).not.toHaveBeenCalled();
    } finally {
      localStorage.removeItem('user');
    }
  });

  it('TASK-74.3: submits Pencil to the backend even when dialogue lines are not mapped to panels', async () => {
    localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
    vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      lots: [],
      tasks: [
        {
          id: 'cell-p1-pencil',
          pipelineStageId: 'stage-pencil',
          pageId: null,
          status: 'InProgress',
          lotId: 'lot-1',
          assigneeUserId: 'artist-1',
          isInputOutdated: false,
          isStartable: false,
          rowVersion: 1,
        },
      ],
    } as any);
    const submitSpy = vi.spyOn(assignmentService, 'submitStageTasks').mockResolvedValue([] as any);

    try {
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist'
                  element={
                    <ArtistDeskView
                      workspaceRole='ARTIST'
                      initialScriptLines={[
                        { id: 'line-1', dialogueText: 'Đã gán', panelId: 'panel-1' },
                        { id: 'line-2', dialogueText: 'Chưa gán' },
                      ]}
                    />
                  }
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
          'data-stage-state',
          'current',
        );
      });
      fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

      await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-p1-pencil']));
    } finally {
      localStorage.removeItem('user');
    }
  });
});

describe('ArtistDeskView - Panel Template Tab Effective on Current Page', () => {
  it('applies selected template immediately on the currently selected page only', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );

    // Initially blank paper has no template overlay
    expect(screen.queryByTestId('canvas-panel-template-overlay')).not.toBeInTheDocument();

    // Open Templates tab and select 3 Khung Shonen for Page 1
    fireEvent.click(screen.getByTestId('canva-tab-templates'));
    expect(screen.getByTestId('canva-drawer-templates')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-000000000004'));

    // Page 1 sheet now renders 3 panels
    expect(screen.getByTestId('canvas-panel-template-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-2')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-3')).toBeInTheDocument();

    // Switch to Page 2 -> Page 2 is still blank until user applies template to Page 2
    const card2 = screen.getByTestId('canva-page-card-2');
    fireEvent.click(card2);
    expect(screen.queryByTestId('canvas-panel-template-overlay')).not.toBeInTheDocument();

    // Apply 4 Khung Yonkoma to Page 2
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-00000000000c'));
    expect(screen.getByTestId('canvas-panel-frame-4')).toBeInTheDocument();

    // Clear template on Page 2 -> Page 2 returns to blank, while Page 1 keeps its 3-panel template
    fireEvent.click(screen.getByTestId('canva-btn-clear-template'));
    expect(screen.queryByTestId('canvas-panel-template-overlay')).not.toBeInTheDocument();

    const card1 = screen.getByTestId('canva-page-card-1');
    fireEvent.click(card1);
    expect(screen.getByTestId('canvas-panel-template-overlay')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-3')).toBeInTheDocument();
  });

  it('fetches workspace frame templates and calls applyFrameTemplate API for real backend page', async () => {
    const pageGuid = '11111111-1111-1111-1111-111111111111';
    const chapGuid = '22222222-2222-2222-2222-222222222222';
    const tplGuid = '33333333-3333-3333-3333-333333333333';

    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValueOnce({
      items: [
        {
          id: chapGuid,
          seriesId: 'ser-real',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
          isScriptFrozen: true,
          versionVector: 1,
          createdAt: '2026-01-01T00:00:00Z',
          pagesCount: 1,
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });

    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValueOnce([
      {
        id: pageGuid,
        chapterId: chapGuid,
        pageNumber: 1,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
    ]);

    const savedPanels = [
      {
        id: 'created-pnl-1',
        pageId: pageGuid,
        panelNumber: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.4 } }),
        readingOrder: 1,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'created-pnl-2',
        pageId: pageGuid,
        panelNumber: 2,
        boundingBox: JSON.stringify({
          normalized: { x: 0.05, y: 0.5, w: 0.9, h: 0.45 },
          borderless: true,
        }),
        readingOrder: 2,
        createdAt: '2026-01-01T00:00:00Z',
      },
    ];
    vi.spyOn(panelService, 'getPanelsByPage')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(savedPanels);

    vi.spyOn(frameTemplateService, 'getFrameTemplates').mockResolvedValueOnce([
      {
        id: tplGuid,
        workspaceId: 'ws-real',
        name: 'Mẫu 2 Khung API',
        layoutFormat: 'StandardPage',
        isBuiltIn: false,
        panelCount: 2,
        slots: [
          { x: 0.05, y: 0.05, w: 0.9, h: 0.4, borderless: false },
          { x: 0.05, y: 0.5, w: 0.9, h: 0.45, borderless: true },
        ],
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);

    const getArtworksSpy = vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);

    const applySpy = vi.spyOn(frameTemplateService, 'applyFrameTemplate').mockResolvedValueOnce({
      panels: savedPanels,
      unassignedArtworkCount: 2,
    });

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/workspaces/ws-real/series/ser-real/artist']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist'
              element={<ArtistDeskView workspaceRole='ARTIST' />}
            />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByTestId('canva-tab-templates'));

    await waitFor(() => {
      expect(screen.getByTestId(`canva-template-card-${tplGuid}`)).toBeInTheDocument();
      expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 1');
    });

    fireEvent.click(screen.getByTestId(`canva-template-card-${tplGuid}`));

    // Save layout to persist on server
    fireEvent.click(screen.getByTestId('canvas-btn-save-layout'));

    await waitFor(() => {
      expect(applySpy).toHaveBeenCalledWith(pageGuid, tplGuid);
      expect(panelService.getPanelsByPage).toHaveBeenCalledTimes(2);
      expect(getArtworksSpy).toHaveBeenCalledWith(chapGuid, pageGuid, undefined);
    });
    expect(screen.getByText('2 tranh chưa có khung')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-panel-frame-2')).toBeInTheDocument();
  });

  it('warns for a mismatched panel image and keeps it when the artist confirms', async () => {
    const pageGuid = '11111111-1111-1111-1111-111111111111';
    const chapGuid = '22222222-2222-2222-2222-222222222222';
    const tplGuid = '33333333-3333-3333-3333-333333333333';
    vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValueOnce({
      items: [
        {
          id: chapGuid,
          seriesId: 'ser-real',
          chapterNumber: 1,
          title: 'Chương 1',
          status: 'InProduction',
          isScriptFrozen: true,
          versionVector: 1,
          createdAt: '2026-01-01T00:00:00Z',
          pagesCount: 1,
        },
      ],
      totalCount: 1,
      pageIndex: 1,
      pageSize: 20,
      totalPages: 1,
    });
    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValueOnce([
      {
        id: pageGuid,
        chapterId: chapGuid,
        pageNumber: 1,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
    ]);
    const savedPanels = [1, 2].map((n) => ({
      id: `created-pnl-${n}`,
      pageId: pageGuid,
      panelNumber: n,
      boundingBox: JSON.stringify({
        normalized: { x: 0.05, y: n === 1 ? 0.05 : 0.5, w: 0.9, h: 0.4 },
      }),
      readingOrder: n,
      createdAt: '2026-01-01T00:00:00Z',
    }));
    vi.spyOn(panelService, 'getPanelsByPage')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(savedPanels);
    vi.spyOn(frameTemplateService, 'getFrameTemplates').mockResolvedValueOnce([
      {
        id: tplGuid,
        workspaceId: 'ws-real',
        name: 'Mẫu 2 Khung API',
        layoutFormat: 'StandardPage',
        isBuiltIn: false,
        panelCount: 2,
        slots: [
          { x: 0.05, y: 0.05, w: 0.9, h: 0.4, borderless: false },
          { x: 0.05, y: 0.5, w: 0.9, h: 0.4, borderless: false },
        ],
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);
    vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
    vi.spyOn(frameTemplateService, 'applyFrameTemplate').mockResolvedValueOnce({
      panels: savedPanels,
      unassignedArtworkCount: 0,
    });
    const uploadSpy = vi.spyOn(artworkService, 'uploadArtwork').mockResolvedValue({} as any);
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(['png'], { type: 'image/png' }),
      json: async () => ({}),
    })) as any;
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 1000;
        naturalHeight = 1000;
        width = 1000;
        height = 1000;
        complete = false;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        decode = async () => undefined;
        set src(_value: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );

    try {
      render(
        <ToastProvider>
          <ConfirmProvider>
            <MemoryRouter initialEntries={['/workspaces/ws-real/series/ser-real/artist']}>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist'
                  element={<ArtistDeskView workspaceRole='ARTIST' />}
                />
              </Routes>
            </MemoryRouter>
          </ConfirmProvider>
        </ToastProvider>,
      );
      fireEvent.click(screen.getByTestId('canva-tab-templates'));
      await waitFor(() => {
        expect(screen.getByTestId(`canva-template-card-${tplGuid}`)).toBeInTheDocument();
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 1');
      });
      fireEvent.click(screen.getByTestId(`canva-template-card-${tplGuid}`));
      fireEvent.click(await screen.findByTestId('upload-mode-panel'));

      // Bố cục nháp: nạp ảnh vào khung 2 → giữ ở máy, chưa gọi server
      fireEvent.drop(await screen.findByTestId('panel-dropzone-2'), {
        dataTransfer: { files: [new File(['art'], 'panel2-new.png', { type: 'image/png' })] },
      });

      expect(
        await screen.findByText('Ảnh panel 2 lệch tỉ lệ khung (khung 1.5, ảnh 1). Vẫn giữ ảnh?'),
      ).toBeInTheDocument();
      expect(screen.queryByAltText('panel2-new.png')).not.toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: 'Vẫn giữ ảnh' }));

      expect(await screen.findByAltText('panel2-new.png')).toBeInTheDocument();
      expect(
        screen.getByText('Đã nạp panel2-new.png vào Khung #2. Ảnh sẽ được tải lên khi lưu bố cục.'),
      ).toBeInTheDocument();
      expect(uploadSpy).not.toHaveBeenCalled();

      // Lưu bố cục → ảnh được tải lên đúng khung đã lưu cùng vị trí
      fireEvent.click(screen.getByTestId('canvas-btn-save-layout'));
      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledTimes(1);
      });
      const [chapterId, pageId, file, , , , panelId] = uploadSpy.mock.calls[0];
      expect([chapterId, pageId, panelId]).toEqual([chapGuid, pageGuid, 'created-pnl-2']);
      expect((file as File).name).toBe('panel2-new.png');
    } finally {
      globalThis.fetch = realFetch;
      vi.unstubAllGlobals();
    }
  });

  it('keeps artwork mapped by reading order when re-templating and marks layout dirty again', async () => {
    render(
      <ConfirmProvider>
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist'
              element={<ArtistDeskView workspaceRole='ARTIST' />}
            />
          </Routes>
        </MemoryRouter>
      </ConfirmProvider>,
    );

    // Open templates tab and select 3 Khung Shonen for Page 1
    fireEvent.click(screen.getByTestId('canva-tab-templates'));
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-000000000004'));

    // Save button is rendered at bottom-right beside the sheet
    expect(screen.getByTestId('artist-layout-toolbar')).toBeInTheDocument();
    const saveBtn = screen.getByTestId('canvas-btn-save-layout');
    expect(saveBtn).toBeInTheDocument();
    expect(saveBtn).toHaveTextContent('Lưu bố cục');

    // Chọn bố cục chuyển sang Từng khung và cho phép nạp ảnh vào đúng khung.
    expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('panel-dropzone-1')).toBeEnabled();

    // Verify smooth template switching in draft mode (switch to 4-Koma without any modal blocking)
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-00000000000c'));
    expect(screen.getByTestId('canvas-panel-frame-4')).toBeInTheDocument();

    // Switch back to 3 Khung Shonen
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-000000000004'));
    expect(screen.getByTestId('canvas-panel-frame-3')).toBeInTheDocument();
    expect(screen.queryByTestId('canvas-panel-frame-4')).not.toBeInTheDocument();

    // Verify page switching persistence: switch to Page 2 then back to Page 1
    const card2 = screen.getByTestId('canva-page-card-2');
    fireEvent.click(card2.querySelector('[role="button"]') || card2);
    expect(screen.queryByTestId('canvas-panel-template-overlay')).not.toBeInTheDocument();

    // Return to Page 1 -> 3-panel template is still preserved and save button remains visible
    const card1 = screen.getByTestId('canva-page-card-1');
    fireEvent.click(card1.querySelector('[role="button"]') || card1);
    expect(screen.getByTestId('canvas-panel-frame-3')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-btn-save-layout')).toBeInTheDocument();

    // Save layout -> saves and button turns off (disappears)
    fireEvent.click(screen.getByTestId('canvas-btn-save-layout'));

    await waitFor(() => {
      expect(screen.queryByTestId('canvas-btn-save-layout')).not.toBeInTheDocument();
      expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');
    });

    // Dropzone is now enabled for each panel
    expect(screen.getByTestId('panel-dropzone-1')).toBeInTheDocument();
    expect(screen.getByTestId('panel-dropzone-2')).toBeInTheDocument();
    expect(screen.getByTestId('panel-dropzone-3')).toBeInTheDocument();

    // Simulate uploading artwork by dropping a mock image file onto panel 1 dropzone
    const mockFile = new File(['artwork content'], 'panel1-sketch.png', { type: 'image/png' });
    fireEvent.drop(screen.getByTestId('panel-dropzone-1'), {
      dataTransfer: { files: [mockFile] },
    });

    // Panel 1 now displays the artwork image and action buttons (view, replace, remove)
    await waitFor(() => {
      expect(screen.getByAltText('panel1-sketch.png')).toBeInTheDocument();
      expect(screen.getByTestId('panel-btn-view-1')).toBeInTheDocument();
      expect(screen.getByTestId('panel-btn-replace-1')).toBeInTheDocument();
      expect(screen.getByTestId('panel-btn-remove-1')).toBeInTheDocument();
    });

    // Switch to templates tab to select another template
    fireEvent.click(screen.getByTestId('canva-tab-templates'));

    // When artist tries to switch template while page has artwork, confirmation modal appears
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-00000000000c'));
    expect(await screen.findByText('Đổi mẫu khung và giữ tranh?')).toBeInTheDocument();

    // Cancel preserves locked layout and artwork
    fireEvent.click(screen.getByRole('button', { name: 'Giữ bố cục hiện tại' }));
    expect(screen.getByAltText('panel1-sketch.png')).toBeInTheDocument();

    // Confirm unlock resets artwork and returns to draft template selection -> Save button reappears
    fireEvent.click(screen.getByTestId('canva-template-card-f0000000-0000-0000-0000-00000000000c'));
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi mẫu khung' }));
    await waitFor(() => expect(screen.getByTestId('canvas-panel-frame-4')).toBeInTheDocument());
    expect(screen.getByAltText('panel1-sketch.png')).toBeInTheDocument();
    expect(screen.getByTestId('canvas-btn-save-layout')).toBeEnabled();
  });

  describe('ArtistDeskView - Artwork Persistence & Error Notification (CF2 / WAITING_FE Fix)', () => {
    it('keeps the Lettering drawer and its actions out of the Artist desk', async () => {
      const mockPageId = '11111111-1111-1111-1111-111111111111';
      const mockChapterId = 'chap-1';
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPageId,
          chapterId: mockChapterId,
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'PORTRAIT',
          dpi: 300,
          elementsCount: 1,
        },
      ]);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: 'panel-flagged',
          pageId: mockPageId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 50 } }),
          createdAt: new Date().toISOString(),
          balloonCheckRequired: true,
        },
      ]);
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      const ackSpy = vi
        .spyOn(assignmentService, 'acknowledgeBalloonCheck')
        .mockResolvedValue({ cleared: 1 });

      render(
        <ToastProvider>
          <MemoryRouter
            initialEntries={[`/workspaces/ws-1/series/ser-1/artist?chapterId=${mockChapterId}`]}
          >
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' />}
              />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      );

      await screen.findByTestId('artist-desk');
      expect(screen.queryByTestId('canva-tab-lettering')).not.toBeInTheDocument();
      expect(screen.queryByTestId('balloon-check-ack')).not.toBeInTheDocument();
      expect(ackSpy).not.toHaveBeenCalled();
    });

    it('loads existing artworks from R2 on page load and hydrates panels with latest version', async () => {
      const mockPageId = '11111111-1111-1111-1111-111111111111';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';
      const mockPanel2Id = '22222222-2222-2222-2222-222222222222';
      const mockChapterId = 'chap-1';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPageId,
          chapterId: mockChapterId,
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'PORTRAIT',
          dpi: 300,
          elementsCount: 2,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPageId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 50 } }),
          createdAt: new Date().toISOString(),
        },
        {
          id: mockPanel2Id,
          pageId: mockPageId,
          panelNumber: 2,
          readingOrder: 2,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 50, w: 100, h: 50 } }),
          createdAt: new Date().toISOString(),
        },
      ]);

      const getArtworksSpy = vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([
        {
          id: 'art-ref-v1',
          assetId: 'asset-1',
          chapterId: mockChapterId,
          pageId: mockPageId,
          pipelineStageId: 'stage-pencil',
          versionNumber: 1,
          fileName: 'panel1-draft-v1.png',
          contentType: 'image/png',
          sizeBytes: 1024,
          sha256: 'sha-v1',
          reused: false,
          uploadedByUserId: 'user-1',
          createdAt: new Date().toISOString(),
          panelId: mockPanel1Id,
        },
        {
          id: 'art-ref-v2',
          assetId: 'asset-2',
          chapterId: mockChapterId,
          pageId: mockPageId,
          pipelineStageId: 'stage-pencil',
          versionNumber: 2,
          fileName: 'panel1-latest-v2.png',
          contentType: 'image/png',
          sizeBytes: 2048,
          sha256: 'sha-v2',
          reused: false,
          uploadedByUserId: 'user-1',
          createdAt: new Date().toISOString(),
          panelId: mockPanel1Id,
        },
        {
          id: 'art-ref-panel2',
          assetId: 'asset-3',
          chapterId: mockChapterId,
          pageId: mockPageId,
          pipelineStageId: 'stage-pencil',
          versionNumber: 1,
          fileName: 'panel2-art.png',
          contentType: 'image/png',
          sizeBytes: 3072,
          sha256: 'sha-v3',
          reused: false,
          uploadedByUserId: 'user-1',
          createdAt: new Date().toISOString(),
          panelId: mockPanel2Id,
        },
      ]);

      const getLinkSpy = vi
        .spyOn(artworkService, 'getArtworkAccessLink')
        .mockImplementation(async (_chap, id) => {
          return {
            url: `/api/assets/download?token=token-for-${id}`,
            expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
          };
        });

      render(
        <ToastProvider>
          <MemoryRouter
            initialEntries={[`/workspaces/ws-1/series/ser-1/artist?chapterId=${mockChapterId}`]}
          >
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' />}
              />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      );

      await waitFor(() => {
        expect(getArtworksSpy).toHaveBeenCalled();
      });

      // Verify latest version v2 was requested, not v1
      await waitFor(() => {
        expect(getLinkSpy).toHaveBeenCalledWith(mockChapterId, 'art-ref-v2');
        expect(getLinkSpy).toHaveBeenCalledWith(mockChapterId, 'art-ref-panel2');
        expect(getLinkSpy).not.toHaveBeenCalledWith(mockChapterId, 'art-ref-v1');
      });

      // Check images are displayed in panels with access link
      await waitFor(() => {
        const img1 = screen.getByAltText('panel1-latest-v2.png');
        expect(img1).toBeInTheDocument();
        expect(img1).toHaveAttribute('src', expect.stringContaining('token-for-art-ref-v2'));

        const img2 = screen.getByAltText('panel2-art.png');
        expect(img2).toBeInTheDocument();
        expect(img2).toHaveAttribute('src', expect.stringContaining('token-for-art-ref-panel2'));
      });
    });

    it('displays toast error notification when artwork upload fails instead of silently swallowing', async () => {
      const mockPageId = '11111111-1111-1111-1111-111111111111';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';
      const mockChapterId = 'chap-1';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPageId,
          chapterId: mockChapterId,
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'PORTRAIT',
          dpi: 300,
          elementsCount: 1,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPageId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);

      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      vi.spyOn(artworkService, 'uploadArtwork').mockRejectedValue(
        new Error('Network error or R2 quota exceeded'),
      );

      render(
        <ToastProvider>
          <MemoryRouter
            initialEntries={[`/workspaces/ws-1/series/ser-1/artist?chapterId=${mockChapterId}`]}
          >
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' />}
              />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      );

      await screen.findByTestId('canvas-panel-frame-1');
      fireEvent.click(screen.getByTestId('upload-mode-panel'));

      const mockFile = new File(['image byte content'], 'fail-test.png', { type: 'image/png' });
      fireEvent.drop(screen.getByTestId('panel-dropzone-1'), {
        dataTransfer: { files: [mockFile] },
      });

      // Verify toast error is shown
      await waitFor(() => {
        expect(screen.getByText('Lỗi lưu tranh lên máy chủ')).toBeInTheDocument();
        expect(screen.getByText(/Network error or R2 quota exceeded/i)).toBeInTheDocument();
      });
    });

    it('reloads artwork when stage is switched from Pencil to Ink', async () => {
      const mockPageId = '11111111-1111-1111-1111-111111111111';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';
      const mockChapterId = 'chap-1';
      const pencilStageId = 'a1111111-1111-1111-1111-111111111111';
      const inkStageId = 'b2222222-2222-2222-2222-222222222222';
      const letterStageId = 'c3333333-3333-3333-3333-333333333333';

      vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
        id: 'pipe-1',
        seriesId: 'ser-1',
        name: 'Default Manga',
        stages: [
          { id: pencilStageId, stageOrder: 1, name: 'Pencil', isEnabled: true },
          { id: inkStageId, stageOrder: 2, name: 'Ink', isEnabled: true },
          { id: letterStageId, stageOrder: 3, name: 'Letter', isEnabled: true },
        ],
        transitions: [],
      } as any);

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPageId,
          chapterId: mockChapterId,
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'PORTRAIT',
          dpi: 300,
          elementsCount: 1,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPageId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);

      const getArtworksSpy = vi
        .spyOn(artworkService, 'getArtworks')
        .mockImplementation(async (_chap, _pg, stageId) => {
          if (!stageId || stageId === pencilStageId) {
            return [
              {
                id: 'art-pencil-1',
                assetId: 'asset-pencil-1',
                chapterId: mockChapterId,
                pageId: mockPageId,
                pipelineStageId: pencilStageId,
                versionNumber: 1,
                fileName: 'pencil-sketch.png',
                contentType: 'image/png',
                sizeBytes: 1000,
                sha256: 'sha-p',
                reused: false,
                uploadedByUserId: 'u1',
                createdAt: new Date().toISOString(),
                panelId: mockPanel1Id,
              },
            ];
          }
          if (stageId === inkStageId) {
            return [
              {
                id: 'art-ink-1',
                assetId: 'asset-ink-1',
                chapterId: mockChapterId,
                pageId: mockPageId,
                pipelineStageId: inkStageId,
                versionNumber: 1,
                fileName: 'ink-drawing.png',
                contentType: 'image/png',
                sizeBytes: 2000,
                sha256: 'sha-i',
                reused: false,
                uploadedByUserId: 'u1',
                createdAt: new Date().toISOString(),
                panelId: mockPanel1Id,
              },
            ];
          }
          return [];
        });

      vi.spyOn(artworkService, 'getArtworkAccessLink').mockImplementation(async (_chap, id) => {
        return {
          url: `/api/assets/download?token=${id}`,
          expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
        };
      });
      const gridCell = (id: string, stage: string, status: string) => ({
        id,
        pipelineStageId: stage,
        pageId: mockPageId,
        status,
        lotId: `lot-${id}`,
        assigneeUserId: 'user-1',
        isInputOutdated: false,
        isStartable: true,
        rowVersion: 1,
      });
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: mockChapterId,
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          gridCell('cell-pencil', pencilStageId, 'Submitted'),
          gridCell('cell-ink', inkStageId, 'Assigned'),
        ],
      } as any);
      render(
        <ToastProvider>
          <MemoryRouter
            initialEntries={[`/workspaces/ws-1/series/ser-1/artist?chapterId=${mockChapterId}`]}
          >
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist'
                element={<ArtistDeskView workspaceRole='ARTIST' />}
              />
            </Routes>
          </MemoryRouter>
        </ToastProvider>,
      );

      // Initial Pencil stage loads pencil artwork
      await waitFor(() => {
        expect(screen.getByAltText('pencil-sketch.png')).toBeInTheDocument();
      });

      // A submitted Pencil cell unlocks Ink; saved artwork reloads for the new stage.
      await waitFor(() => {
        expect(getArtworksSpy).toHaveBeenCalledWith(mockChapterId, mockPageId, inkStageId);
        expect(screen.getByAltText('ink-drawing.png')).toBeInTheDocument();
        expect(screen.queryByAltText('pencil-sketch.png')).not.toBeInTheDocument();
      });
    });
  });

  describe('ArtistDeskView - Consolidated Script Drawer', () => {
    it('uses the left script drawer as the single script reference surface', () => {
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist'
              element={<ArtistDeskView workspaceRole='ARTIST' />}
            />
          </Routes>
        </MemoryRouter>,
      );

      expect(screen.queryByTestId('artist-script-ref-sidebar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('artist-script-ref-collapsed')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('canva-tab-script'));
      expect(screen.getByTestId('canva-drawer-script')).toBeInTheDocument();
      expect(screen.getByTestId('script-line-line-1')).toBeInTheDocument();
      expect(screen.getByTestId('script-line-line-2')).toBeInTheDocument();
    });

    it('filters by pageId/pageNumber from GET /api/chapters/{chapterId}/script-lines (TASK-6)', async () => {
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
        items: [
          {
            id: 'chap-t6',
            seriesId: 'ser-1',
            chapterNumber: 1,
            title: 'Chương 1',
            isScriptFrozen: true,
            versionVector: 1,
            createdAt: '2026-01-01T00:00:00Z',
            pagesCount: 3,
          },
        ],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 20,
        totalPages: 1,
      } as any);
      Element.prototype.scrollIntoView = vi.fn();
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      vi.spyOn(elementService, 'getPageSnapshot').mockResolvedValue({
        pageId: 'pg-1',
        elements: [],
      } as any);
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValueOnce({
        items: [
          {
            id: 'chap-t6',
            seriesId: 'ser-1',
            chapterNumber: 1,
            status: 'InProduction',
            isScriptFrozen: true,
            versionVector: 1,
            createdAt: '2026-01-01T00:00:00Z',
            pagesCount: 3,
          },
        ],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 20,
        totalPages: 1,
      });
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValueOnce([
        {
          id: 'pg-1',
          chapterId: 'chap-t6',
          pageNumber: 1,
          layoutFormat: 'B5',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 2,
        },
        {
          id: 'pg-2',
          chapterId: 'chap-t6',
          pageNumber: 2,
          layoutFormat: 'B5',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 1,
        },
        {
          id: 'pg-3',
          chapterId: 'chap-t6',
          pageNumber: 3,
          layoutFormat: 'B5',
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 0,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pageId: string) => {
        if (pageId === 'pg-1') {
          return [
            {
              id: 'pnl-1-1',
              pageId: 'pg-1',
              panelNumber: 1,
              boundingBox: '{}',
              readingOrder: 1,
              createdAt: '2026-01-01T00:00:00Z',
            },
            {
              id: 'pnl-1-2',
              pageId: 'pg-1',
              panelNumber: 2,
              boundingBox: '{}',
              readingOrder: 2,
              createdAt: '2026-01-01T00:00:00Z',
            },
          ];
        }
        return [];
      });

      vi.spyOn(scriptLineService, 'getChapterScriptLines').mockResolvedValueOnce([
        {
          id: 'ln-p1-k1',
          lineOrder: 1,
          dialogueText: 'Trang 1 khung 1',
          panelId: 'pnl-1-1',
          pageId: 'pg-1',
          pageNumber: 1,
          panelNumber: 1,
        },
        {
          id: 'ln-p1-k2',
          lineOrder: 2,
          dialogueText: 'Trang 1 khung 2',
          panelId: 'pnl-1-2',
          pageId: 'pg-1',
          pageNumber: 1,
          panelNumber: 2,
        },
        {
          id: 'ln-p2-k3',
          lineOrder: 3,
          dialogueText: 'Trang 2 khung 3 (không cần panelPageMap)',
          panelId: 'pnl-2-3',
          pageId: 'pg-2',
          pageNumber: 2,
          panelNumber: 3,
        },
        {
          id: 'ln-unpaged',
          lineOrder: 4,
          stageDirection: 'Dòng chưa gán khung',
          panelId: null,
          pageId: null,
          pageNumber: null,
          panelNumber: null,
        },
      ]);

      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-t6']}>
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/artist'
              element={<ArtistDeskView workspaceRole='ARTIST' />}
            />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.click(await screen.findByTestId('canva-tab-script'));
      // Page 1 shows only Page 1 lines (filtered by pageId/pageNumber)
      await waitFor(() => {
        expect(screen.getByTestId('script-line-ln-p1-k1')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId('canva-script-mode-current-page'));
      expect(screen.getByTestId('script-line-ln-p1-k2')).toBeInTheDocument();
      expect(screen.queryByTestId('script-line-ln-p2-k3')).not.toBeInTheDocument();
      expect(screen.queryByTestId('script-line-ln-unpaged')).not.toBeInTheDocument();

      // Switch to Page 2 -> shows Page 2 line
      const card2 = screen.getByTestId('canva-page-card-2');
      fireEvent.click(card2);
      expect(screen.getByTestId('script-passage-2-3')).toBeInTheDocument();
      expect(screen.getByTestId('script-line-ln-p2-k3')).toBeInTheDocument();
      expect(screen.queryByTestId('script-line-ln-p1-k1')).not.toBeInTheDocument();

      // Page 3 has no assigned lines; the unpaged scene remains available in whole-chapter mode.
      const card3 = screen.getByTestId('canva-page-card-3');
      fireEvent.click(card3);
      expect(screen.queryByTestId('script-line-ln-p2-k3')).not.toBeInTheDocument();
      expect(screen.queryByTestId('script-line-ln-unpaged')).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('canva-script-mode-all'));
      expect(screen.getByTestId('script-unpaged-lines')).toBeInTheDocument();
      expect(screen.getByTestId('script-line-ln-unpaged')).toBeInTheDocument();
    });
  });

  it('opens the page named in the link instead of always page 1', async () => {
    vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([]);
    vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
    vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue(
      [1, 2, 3].map((pageNumber) => ({
        id: `pg-${pageNumber}`,
        chapterId: 'chap-link',
        pageNumber,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      })),
    );
    render(
      <MemoryRouter
        initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-link&page=2']}
      >
        <Routes>
          <Route
            path='/workspaces/:workspaceId/series/:seriesId/artist'
            element={<ArtistDeskView workspaceRole='ARTIST' />}
          />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByTestId('canva-tab-pages'));
    await waitFor(() =>
      expect(screen.getByTestId('canva-page-card-2')).toHaveAttribute('aria-current', 'page'),
    );
  });

  describe('ArtistDeskView - Task Grid V3 Guards (Items A, B, C)', () => {
    it('Item A: shows exact Backend 409 message when submitStageTasks fails with 409 and keeps stage unchanged', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const conflictErr: any = new Error('Trang 1: Chưa đủ artwork cho tất cả các khung.');
      conflictErr.status = 409;
      conflictErr.code = 'CONFLICT';

      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          {
            id: 'cell-p1-pencil',
            pipelineStageId: 'stage-pencil',
            pageId: null,
            status: 'InProgress',
            lotId: 'lot-1',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      } as any);
      const submitSpy = vi
        .spyOn(assignmentService, 'submitStageTasks')
        .mockRejectedValueOnce(conflictErr);

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => {
          expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
            'data-stage-state',
            'current',
          );
        });

        fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

        expect(
          await screen.findByText('Trang 1: Chưa đủ artwork cho tất cả các khung.'),
        ).toBeInTheDocument();
        expect(screen.queryByText('Không nộp được công đoạn')).not.toBeInTheDocument();
        expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-p1-pencil']);
        expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
          'data-stage-state',
          'current',
        );
      } finally {
        localStorage.removeItem('user');
      }
    });

    const renderArtistDesk = () =>
      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist'
                  element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

    const pencilCell = (overrides: Record<string, unknown>) => ({
      pipelineStageId: 'stage-pencil',
      lotId: 'lot-1',
      assigneeUserId: 'artist-1',
      isInputOutdated: false,
      rowVersion: 1,
      ...overrides,
    });

    it('warns and does not submit when the cell still waits for the previous stage approval', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          pencilCell({ id: 'cell-waiting', pageId: null, status: 'Assigned', isStartable: false }),
        ],
      } as any);
      const startSpy = vi.spyOn(assignmentService, 'startStageTask');
      const submitSpy = vi.spyOn(assignmentService, 'submitStageTasks');

      try {
        renderArtistDesk();
        await waitFor(() => {
          expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
            'data-stage-state',
            'current',
          );
        });

        fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

        expect(
          await screen.findByText(/Công đoạn trước của trang này chưa được Editor duyệt/),
        ).toBeInTheDocument();
        expect(startSpy).not.toHaveBeenCalled();
        expect(submitSpy).not.toHaveBeenCalled();
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('leaves pages waiting for the previous stage out of the batch submit list', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          pencilCell({ id: 'cell-ready', pageId: null, status: 'InProgress', isStartable: false }),
          pencilCell({
            id: 'cell-waiting',
            pageId: 'page-2',
            status: 'Assigned',
            isStartable: false,
          }),
        ],
      } as any);
      const submitSpy = vi
        .spyOn(assignmentService, 'submitStageTasks')
        .mockResolvedValue([] as any);

      try {
        renderArtistDesk();
        await waitFor(() => {
          expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
            'data-stage-state',
            'current',
          );
        });

        fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

        await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-ready']));
        expect(screen.queryByText('Nộp các trang hoàn tất')).not.toBeInTheDocument();
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('TASK-31/TASK-74.3: opens right drawer for multi-page submit, shows the backend reason, and an unfinished page does not block another', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const p1Id = '11111111-1111-1111-1111-111111111111';
      const p2Id = '11111111-1111-1111-1111-111111111112';
      const panel1Id = '22222222-2222-2222-2222-222222222221';
      const panel2Id = '22222222-2222-2222-2222-222222222222';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: p1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 0,
        } as any,
        {
          id: p2Id,
          chapterId: 'chap-1',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          dpi: 600,
          elementsCount: 0,
        } as any,
      ]);
      vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pageId: string) => {
        if (pageId === p1Id) {
          return [{ id: panel1Id, pageId: p1Id, panelNumber: 1, readingOrder: 1 } as any];
        }
        return [{ id: panel2Id, pageId: p2Id, panelNumber: 1, readingOrder: 1 } as any];
      });
      vi.spyOn(artworkService, 'getArtworks').mockImplementation(async (_chapId, pageId) => {
        if (pageId === p1Id) {
          return [
            {
              id: 'art-1',
              pageId: p1Id,
              panelId: panel1Id,
              pipelineStageId: 'stage-pencil',
              imageUrl: '/api/art-1.png',
              isCurrent: true,
            } as any,
          ];
        }
        return [];
      });
      vi.spyOn(artworkService, 'getArtworkAccessLink').mockResolvedValue({
        url: '/api/art-1.png',
      } as any);
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          pencilCell({ id: 'cell-p1', pageId: p1Id, status: 'InProgress', isStartable: false }),
          pencilCell({ id: 'cell-p2', pageId: p2Id, status: 'InProgress', isStartable: false }),
        ],
      } as any);
      const submitSpy = vi
        .spyOn(assignmentService, 'submitStageTasks')
        .mockResolvedValue([] as any);

      try {
        renderArtistDesk();
        await waitFor(() => {
          expect(screen.getByTestId('focus-stage-step-0')).toHaveAttribute(
            'data-stage-state',
            'current',
          );
        });

        fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));

        const drawer = await screen.findByTestId('batch-submit-drawer');
        expect(drawer).toBeInTheDocument();
        expect(within(drawer).getByText('Trang #1')).toBeInTheDocument();
        expect(within(drawer).getByText('Trang #2')).toBeInTheDocument();
        expect(within(drawer).queryByText('Thiếu 1 khung')).not.toBeInTheDocument();

        // TASK-74.3: FE không tự chặn; bản nộp đi thẳng lên BE và lý do BE trả về được hiện nguyên văn
        const conflictErr: any = new Error('Trang 2: Khung 1 chưa có artwork ở công đoạn này.');
        conflictErr.status = 409;
        conflictErr.code = 'CONFLICT';
        submitSpy.mockRejectedValueOnce(conflictErr);
        fireEvent.click(within(drawer).getByTestId('batch-submit-confirm-btn'));
        await waitFor(() =>
          expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-p1', 'cell-p2']),
        );
        expect(
          await screen.findByText('Trang 2: Khung 1 chưa có artwork ở công đoạn này.'),
        ).toBeInTheDocument();
        submitSpy.mockClear();

        // Closing drawer via Cancel does not submit anything
        fireEvent.click(within(drawer).getByRole('button', { name: 'Huỷ' }));
        await waitFor(() => {
          expect(screen.queryByTestId('batch-submit-drawer')).not.toBeInTheDocument();
        });
        expect(submitSpy).not.toHaveBeenCalled();

        // Trang 2 chưa xong không chặn trang 1: bỏ chọn trang 2 rồi nộp riêng trang 1
        fireEvent.click(screen.getByTestId('focus-submit-stage-btn'));
        const reopened = await screen.findByTestId('batch-submit-drawer');
        const checkboxes = within(reopened).getAllByRole('checkbox');
        fireEvent.click(checkboxes[1]);
        fireEvent.click(within(reopened).getByTestId('batch-submit-confirm-btn'));

        await waitFor(() => expect(submitSpy).toHaveBeenCalledWith('chap-1', ['cell-p1']));
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('TASK-41.7: shows chapter-bound and inherited era in left rail Profile panel instead of default effectiveRevision', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      vi.spyOn(bibleService, 'getSeriesBible').mockResolvedValue({
        id: 'bible-1',
        seriesId: 'ser-1',
        name: 'Dragonball',
        entries: [
          {
            id: 'entry-goku',
            seriesBibleId: 'bible-1',
            category: 1,
            code: 'CHR_GOKU',
            name: 'GOKU',
            description: 'Nhân vật chính',
            detailsJson: '{}',
            isActive: true,
            createdAt: '2026-12-01T00:00:00Z',
            effectiveRevision: {
              id: 'rev-default',
              bibleEntryId: 'entry-goku',
              versionNumber: 2,
              stageName: 'Mặc định',
              reviewStatus: 'CanonLocked',
              referenceImageUrl: '/api/goku-default.png',
              summary: '',
              snapshotJson: '{}',
              contentHash: '',
              isInitialVersion: true,
              createdAt: '2026-12-01T00:00:00Z',
            },
          },
          {
            id: 'entry-bulma',
            seriesBibleId: 'bible-1',
            category: 1,
            code: 'CHR_BULMA',
            name: 'BULMA',
            description: 'Bạn đồng hành',
            detailsJson: '{}',
            isActive: true,
            createdAt: '2026-12-01T00:00:00Z',
            effectiveRevision: {
              id: 'rev-bulma-default',
              bibleEntryId: 'entry-bulma',
              versionNumber: 3,
              stageName: 'Mặc định',
              reviewStatus: 'CanonLocked',
              referenceImageUrl: '/api/bulma-default.png',
              summary: '',
              snapshotJson: '{}',
              contentHash: '',
              isInitialVersion: true,
              createdAt: '2026-12-01T00:00:00Z',
            },
          },
        ],
      } as any);
      vi.spyOn(chapterCastService, 'getChapterCast').mockResolvedValue({
        chapterId: 'chap-1',
        chapterNumber: 2,
        chapterTitle: 'Ch2',
        entities: [
          {
            bibleEntryId: 'entry-goku',
            code: 'CHR_GOKU',
            name: 'GOKU',
            category: 1,
            isStub: false,
            isCrowd: false,
            source: 'Speaker',
            bibleStatus: 'CanonLocked',
            chosenByWriter: true,
            inheritedFromChapterNumber: null,
            boundRevision: {
              revisionId: 'rev-goku-kid',
              versionNumber: 1,
              variantLabel: 'Thiếu niên',
              status: 'CanonLocked',
              isCanonLocked: true,
              referenceImageUrl: '/api/goku-kid.png',
            },
            panelRevisions: [],
            availableRevisions: [],
            mentions: [],
          },
          {
            bibleEntryId: 'entry-bulma',
            code: 'CHR_BULMA',
            name: 'BULMA',
            category: 1,
            isStub: false,
            isCrowd: false,
            source: 'Speaker',
            bibleStatus: 'CanonLocked',
            chosenByWriter: false,
            inheritedFromChapterNumber: 1,
            boundRevision: {
              revisionId: 'rev-bulma-teen',
              versionNumber: 1,
              variantLabel: 'Thiếu nữ',
              status: 'CanonLocked',
              isCanonLocked: true,
              referenceImageUrl: '/api/bulma-teen.png',
            },
            panelRevisions: [],
            availableRevisions: [],
            mentions: [],
          },
        ],
        submitGate: { canSubmit: true, blockers: [] },
        gate: { canStart: true, blockers: [] },
      });

      try {
        renderArtistDesk();
        fireEvent.click(await screen.findByTestId('canva-tab-bible'));

        const gokuCard = await screen.findByTestId('bible-entity-entry-goku');
        expect(gokuCard).toHaveTextContent('GOKU');
        expect(gokuCard).toHaveTextContent('Nhân vật · Thiếu niên');
        expect(gokuCard).not.toHaveTextContent('Mặc định');
        expect(gokuCard).not.toHaveTextContent('v1');

        const bulmaCard = await screen.findByTestId('bible-entity-entry-bulma');
        expect(bulmaCard).toHaveTextContent('BULMA');
        expect(bulmaCard).toHaveTextContent('Nhân vật · Thiếu nữ');
        expect(bulmaCard).not.toHaveTextContent('Mặc định');
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('Items B & C: puts editor in read-only mode and disables upload when user does not hold an InProgress/ReworkRequired cell on the page', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const mockPage1Id = '11111111-1111-1111-1111-111111111111';
      const mockPage2Id = '11111111-1111-1111-1111-111111111112';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPage1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
        {
          id: mockPage2Id,
          chapterId: 'chap-1',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPage1Id,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);

      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          {
            id: 'cell-p1-pencil',
            pipelineStageId: 'stage-pencil',
            pageId: mockPage1Id,
            status: 'Assigned',
            lotId: 'lot-1',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 'cell-p2-pencil',
            pipelineStageId: 'stage-pencil',
            pageId: mockPage2Id,
            status: 'InProgress',
            lotId: 'lot-1',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      } as any);

      const startSpy = vi.spyOn(assignmentService, 'startStageTask').mockResolvedValue({
        id: 'cell-p1-pencil',
        status: 'InProgress',
      } as any);

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        // Ô Assigned đã đến lượt → mở trang là tự bắt đầu (UIQ-11e), không còn nút Bắt đầu làm
        expect(screen.queryByTestId('artist-start-cell-btn')).not.toBeInTheDocument();
        await waitFor(() => {
          expect(startSpy).toHaveBeenCalledWith('chap-1', 'cell-p1-pencil');
          expect(screen.queryByTestId('artist-page-readonly-banner')).not.toBeInTheDocument();
        });
        fireEvent.click(screen.getByTestId('upload-mode-panel'));
        expect(screen.getByTestId('panel-dropzone-1')).not.toBeDisabled();

        // Switch to Page 2 (status InProgress) -> editable & upload enabled
        const card2 = screen.getByTestId('canva-page-card-2');
        fireEvent.click(card2);

        await waitFor(() => {
          expect(screen.queryByTestId('artist-page-readonly-banner')).not.toBeInTheDocument();
        });
        fireEvent.click(screen.getByTestId('upload-mode-panel'));
        expect(screen.getByTestId('panel-dropzone-1')).not.toBeDisabled();
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('shows a start button to retry when auto-start fails', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const mockPage1Id = '11111111-1111-1111-1111-111111111111';
      const mockPage2Id = '11111111-1111-1111-1111-111111111112';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPage1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
        {
          id: mockPage2Id,
          chapterId: 'chap-1',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ]);

      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPage1Id,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);

      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [],
        pages: [],
        lots: [],
        tasks: [
          {
            id: 'cell-p1-pencil',
            pipelineStageId: 'stage-pencil',
            pageId: mockPage1Id,
            status: 'Assigned',
            lotId: 'lot-1',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: true,
            rowVersion: 1,
          },
          {
            id: 'cell-p2-pencil',
            pipelineStageId: 'stage-pencil',
            pageId: mockPage2Id,
            status: 'InProgress',
            lotId: 'lot-1',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
            rowVersion: 1,
          },
        ],
      } as any);

      const startSpy = vi
        .spyOn(assignmentService, 'startStageTask')
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValue({ id: 'cell-p1-pencil', status: 'InProgress' } as any);

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        // Tự bắt đầu thất bại thì banner phải có nút để thử lại, và tên công đoạn đã dịch.
        const banner = await screen.findByTestId('artist-page-readonly-banner');
        await waitFor(() => expect(startSpy).toHaveBeenCalledTimes(1));
        const retry = await screen.findByTestId('artist-start-cell-button');
        await waitFor(() => expect(retry).not.toBeDisabled());
        expect(banner).not.toHaveTextContent(/\bPencil\b/);
        fireEvent.click(retry);
        await waitFor(() => {
          expect(startSpy).toHaveBeenCalledTimes(2);
          expect(screen.queryByTestId('artist-page-readonly-banner')).not.toBeInTheDocument();
        });
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('Items B & C: shows exact toast on 403 when saving layout or uploading artwork', async () => {
      const mockPageId = '11111111-1111-1111-1111-111111111111';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPageId,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ]);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPageId,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);

      const forbiddenUploadErr: any = new Error(
        'Chỉ người giữ ô đang mở mới được tải artwork lên trang này.',
      );
      forbiddenUploadErr.status = 403;
      forbiddenUploadErr.code = 'FORBIDDEN';
      vi.spyOn(artworkService, 'uploadArtwork').mockRejectedValueOnce(forbiddenUploadErr);

      render(
        <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist'
                  element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

      await screen.findByTestId('canvas-panel-frame-1');
      fireEvent.click(screen.getByTestId('upload-mode-panel'));

      const mockFile = new File(['image byte content'], 'forbidden.png', { type: 'image/png' });
      fireEvent.drop(screen.getByTestId('panel-dropzone-1'), {
        dataTransfer: { files: [mockFile] },
      });

      await waitFor(() => {
        expect(
          screen.getByText('Chỉ người giữ ô đang mở mới được tải artwork lên trang này.'),
        ).toBeInTheDocument();
      });
      expect(screen.queryByText('Đã nạp tranh vào ô')).not.toBeInTheDocument();
    });

    it('Item C: shows Rút bài button on ArtistDeskView when cell is Submitted, refetches grid after withdraw, and surfaces 409 error', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const mockPage1Id = '11111111-1111-1111-1111-111111111111';

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPage1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ]);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([]);
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);

      const getGridSpy = vi
        .spyOn(assignmentService, 'getTaskGrid')
        .mockResolvedValueOnce({
          chapterId: 'chap-1',
          stages: [],
          pages: [{ id: mockPage1Id, pageNumber: 1 }],
          lots: [],
          tasks: [
            {
              id: 'cell-p1-pencil',
              pipelineStageId: 'stage-pencil',
              pageId: mockPage1Id,
              status: 'Submitted',
              lotId: 'lot-1',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any)
        .mockResolvedValueOnce({
          chapterId: 'chap-1',
          stages: [],
          pages: [{ id: mockPage1Id, pageNumber: 1 }],
          lots: [],
          tasks: [
            {
              id: 'cell-p1-pencil',
              pipelineStageId: 'stage-pencil',
              pageId: mockPage1Id,
              status: 'Submitted',
              lotId: 'lot-1',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any)
        .mockResolvedValueOnce({
          chapterId: 'chap-1',
          stages: [],
          pages: [{ id: mockPage1Id, pageNumber: 1 }],
          lots: [],
          tasks: [
            {
              id: 'cell-p1-pencil',
              pipelineStageId: 'stage-pencil',
              pageId: mockPage1Id,
              status: 'InProgress',
              lotId: 'lot-1',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any);

      const conflict409 = Object.assign(
        new Error('Ô đang được Editor mở duyệt, không thể rút bài.'),
        { status: 409 },
      );
      const withdrawSpy = vi
        .spyOn(assignmentService, 'withdrawStageTask')
        .mockRejectedValueOnce(conflict409)
        .mockResolvedValueOnce({
          id: 'cell-p1-pencil',
          pipelineStageId: 'stage-pencil',
          pageId: mockPage1Id,
          status: 'InProgress',
        } as any);

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        const withdrawBtn = await screen.findByTestId('artist-withdraw-btn');
        expect(withdrawBtn).toHaveTextContent('Rút bài');
        await waitFor(() => expect(withdrawBtn).not.toBeDisabled());

        // Lần 1: 409 -> báo đúng message Backend, không báo thành công giả, tải lại lưới
        fireEvent.click(withdrawBtn);
        expect(
          await screen.findByText('Ô đang được Editor mở duyệt, không thể rút bài.'),
        ).toBeInTheDocument();
        expect(screen.queryByText('Đã rút bài')).not.toBeInTheDocument();
        expect(getGridSpy).toHaveBeenCalledTimes(2);

        // Lần 2: 200 OK -> rút bài thành công, cập nhật ô trực tiếp từ DTO trả về, nút Rút bài chuyển sang disabled
        fireEvent.click(screen.getByTestId('artist-withdraw-btn'));
        await waitFor(() => {
          expect(withdrawSpy).toHaveBeenCalledWith('chap-1', 'cell-p1-pencil');
          expect(screen.getByText('Đã rút bài')).toBeInTheDocument();
        });
        expect(getGridSpy).toHaveBeenCalledTimes(2);
        const disabledWithdrawBtn = screen.getByTestId('artist-withdraw-btn');
        expect(disabledWithdrawBtn).toBeDisabled();
        expect(disabledWithdrawBtn).toHaveAttribute('title');
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('Item F: locks panel layout and template actions in Ink and Color stages while keeping artwork upload active', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const mockPage1Id = '11111111-1111-1111-1111-111111111111';
      const mockPanel1Id = '22222222-2222-2222-2222-222222222221';
      const pencilStageId = 'a1111111-1111-1111-1111-111111111111';
      const inkStageId = 'b2222222-2222-2222-2222-222222222222';
      const colorStageId = 'd4444444-4444-4444-4444-444444444444';
      const letterStageId = 'c3333333-3333-3333-3333-333333333333';

      vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
        id: 'pipe-color',
        seriesId: 'ser-1',
        name: 'Color Webtoon',
        stages: [
          { id: pencilStageId, stageOrder: 1, name: 'Pencil', slug: 'pencil', isEnabled: true },
          { id: inkStageId, stageOrder: 2, name: 'Ink', slug: 'ink', isEnabled: true },
          {
            id: colorStageId,
            stageOrder: 3,
            name: 'Tô màu (Color)',
            slug: 'color',
            isEnabled: true,
          },
          { id: letterStageId, stageOrder: 4, name: 'Letter', slug: 'lettering', isEnabled: true },
        ],
        transitions: [],
      } as any);

      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: mockPage1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ]);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
        {
          id: mockPanel1Id,
          pageId: mockPage1Id,
          panelNumber: 1,
          readingOrder: 1,
          boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 100, h: 100 } }),
          createdAt: new Date().toISOString(),
        },
      ]);
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      const uploadSpy = vi
        .spyOn(artworkService, 'uploadArtwork')
        .mockResolvedValue({ id: 'art-color-1' } as any);

      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [
          { id: pencilStageId, name: 'Pencil', stageOrder: 1, isEnabled: true },
          { id: inkStageId, name: 'Ink', stageOrder: 2, isEnabled: true },
          { id: colorStageId, name: 'Tô màu (Color)', stageOrder: 3, isEnabled: true },
          { id: letterStageId, name: 'Letter', stageOrder: 4, isEnabled: true },
        ],
        pages: [{ id: mockPage1Id, pageNumber: 1 }],
        lots: [],
        tasks: [
          {
            id: 'cell-p1-color',
            pipelineStageId: colorStageId,
            pageId: mockPage1Id,
            status: 'InProgress',
            lotId: 'lot-color',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
          },
        ],
      } as any);

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => {
          expect(screen.getByTestId('canva-tab-templates')).toBeDisabled();
          expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
        });

        // Color vẫn có hai chế độ, nhưng không có thao tác sửa bố cục.
        expect(screen.getByTestId('upload-mode-page')).toBeEnabled();
        expect(screen.getByTestId('upload-mode-panel')).toBeEnabled();
        expect(screen.queryByTestId('btn-open-templates-simple')).not.toBeInTheDocument();
        expect(screen.queryByTestId('btn-split-panels-simple')).not.toBeInTheDocument();
        expect(screen.queryByTestId('canvas-btn-save-layout')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('upload-mode-page'));
        expect(screen.getByTestId('btn-upload-sketch-simple')).toBeEnabled();
        fireEvent.click(screen.getByTestId('upload-mode-panel'));

        // Nạp tranh vào khung vẫn hoạt động bình thường
        const dropzone = screen.getByTestId('panel-dropzone-1');
        expect(dropzone).not.toBeDisabled();

        const colorFile = new File(['colored bytes'], 'color-panel1.png', { type: 'image/png' });
        fireEvent.drop(dropzone, { dataTransfer: { files: [colorFile] } });

        await waitFor(() => {
          expect(uploadSpy).toHaveBeenCalledWith(
            'chap-1',
            mockPage1Id,
            colorFile,
            colorStageId,
            undefined,
            undefined,
            mockPanel1Id,
          );
          expect(screen.getByAltText('color-panel1.png')).toBeInTheDocument();
        });
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-419: báo cáo lệch Vision trên ArtistDeskView', () => {
    it('tải báo cáo Vision khi mở chương, hiện badge Lệch thiết kế trên thumbnail trang và ẩn nút Tự kiểm thiết kế', async () => {
      const page1Id = '11111111-1111-1111-1111-111111111111';
      const page2Id = '22222222-2222-2222-2222-222222222222';
      const panel1Id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const stageId = 'stage-ink-1';

      Element.prototype.scrollIntoView = vi.fn();
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1', fullName: 'Họa sĩ A' }));
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
        items: [
          {
            id: 'chap-1',
            chapterNumber: 1,
            title: 'Chương 1',
            status: 'InProduction',
            isScriptFrozen: true,
          },
        ],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      } as any);
      vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
        id: 'pipe-1',
        stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
      } as any);
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: page1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          dpi: 300,
        },
        {
          id: page2Id,
          chapterId: 'chap-1',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          dpi: 300,
        },
      ] as any);
      vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pgId) =>
        pgId === page1Id
          ? ([
              {
                id: panel1Id,
                pageId: page1Id,
                panelNumber: 1,
                readingOrder: 1,
                boundingBox: JSON.stringify({ x: 0, y: 0, w: 100, h: 100 }),
              },
            ] as any)
          : [],
      );
      vi.spyOn(artworkService, 'getArtworks').mockImplementation(async (_chap, pgId) =>
        pgId === page1Id
          ? ([
              {
                id: 'art-1',
                assetId: 'asset-1',
                chapterId: 'chap-1',
                pageId: page1Id,
                panelId: panel1Id,
                pipelineStageId: stageId,
                versionNumber: 1,
                fileName: 'panel-1.png',
                contentType: 'image/png',
                sizeBytes: 1024,
                sha256: 'sha-1',
                reused: false,
                uploadedByUserId: 'artist-1',
                createdAt: '2026-11-30T08:00:00Z',
              },
            ] as any)
          : [],
      );
      vi.spyOn(artworkService, 'getArtworkAccessLink').mockResolvedValue({
        url: '/api/assets/download?token=panel-1',
        expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
      });
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
        pages: [
          { id: page1Id, pageNumber: 1 },
          { id: page2Id, pageNumber: 2 },
        ],
        lots: [],
        tasks: [
          {
            id: 'task-1',
            pipelineStageId: stageId,
            pageId: page1Id,
            status: 'InProgress',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
          },
        ],
      } as any);

      vi.spyOn(assignmentService, 'getVisualConsistencyReport').mockResolvedValue({
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Chương 1',
        checkedAt: '2026-11-30T08:00:00Z',
        threshold: 0.8,
        totalEvaluated: 2,
        passedCount: 0,
        deviationCount: 2,
        openDeviationCount: 1,
        blockingDeviationCount: 0,
        deviations: [
          {
            findingId: 'vis-1',
            chapterId: 'chap-1',
            characterId: 'char-1',
            characterName: 'Kaito',
            characterSheetVersion: 2,
            characterSheetImageUrl: 'https://cdn.example/sheet.png',
            pageId: page1Id,
            pageNumber: 1,
            panelId: panel1Id,
            panelNumber: 1,
            artworkUrl: 'https://cdn.example/panel1.png',
            similarityScore: 0.64,
            threshold: 0.8,
            isDeviation: true,
            severity: 'Warning',
            message: 'Lệch kiểu tóc',
            summaryReason: 'Mái tóc không khớp sheet v2',
            status: 'Confirmed',
            triageNote: 'Sửa lại tóc giúp anh',
            detectedAt: '2026-11-30T08:00:00Z',
            detailedDeviations: [{ aspect: 'hair', description: 'Tóc quá ngắn' }],
          },
          {
            findingId: 'vis-2',
            chapterId: 'chap-1',
            characterId: 'char-1',
            characterName: 'Kaito',
            pageId: page2Id,
            pageNumber: 2,
            panelId: null,
            panelNumber: 1,
            similarityScore: 0.7,
            threshold: 0.8,
            isDeviation: true,
            severity: 'Warning',
            message: 'Lỗi đã cũ ở trang 2',
            status: 'Stale',
            detectedAt: '2026-11-29T08:00:00Z',
          },
        ],
      });

      const selfCheckSpy = vi
        .spyOn(assignmentService, 'checkPanelImageConsistency')
        .mockResolvedValue({
          panelId: panel1Id,
          characterId: 'char-1',
          characterName: 'Kaito',
          score: 0.92,
          threshold: 0.8,
          passed: true,
          skipped: false,
          summaryReason: 'Khớp thiết kế nhân vật Kaito',
          deviations: [],
        });

      try {
        render(
          <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/artist?chapterId=chap-1']}>
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        // Badge 'Lệch thiết kế' chỉ hiện trên trang 1 (có lỗi đang mở), không hiện trên trang 2 (chỉ có Stale)
        expect(await screen.findByTestId('sidebar-vision-badge-1')).toHaveTextContent(
          'Lệch thiết kế',
        );
        expect(screen.queryByTestId('sidebar-vision-badge-2')).not.toBeInTheDocument();

        // Panel bên phải hiển thị lệch của trang 1
        const visionPanel = await screen.findByTestId('artist-visual-consistency-panel');
        expect(visionPanel).toHaveTextContent('Kaito');
        expect(visionPanel).toHaveTextContent('Sửa lại tóc giúp anh');
        expect(visionPanel).toHaveTextContent('Tóc quá ngắn');

        // Nút Tự kiểm thiết kế đang ẩn (Kiên 2026-12-11): chọn panel có ảnh cũng không hiện
        const panelItem = await screen.findByTestId('split-strip-item-1');
        fireEvent.click(within(panelItem).getByRole('button', { name: /Chọn khung 1/i }));
        await screen.findByTestId('split-strip-detail');
        expect(screen.queryByTestId('artist-self-check-vision-btn')).not.toBeInTheDocument();
        expect(selfCheckSpy).not.toHaveBeenCalled();
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-77.1 (CUX-01): stage query parameter from buildArtistDeskUrl and legacy stageId', () => {
    it.each(['stage', 'stageId'] as const)(
      'opens the requested stage (%s) in read-only mode with waiting reason when locked',
      async (paramMode) => {
        localStorage.setItem('user', JSON.stringify({ id: 'artist-1', role: 'ARTIST' }));
        try {
          vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
            id: 'ser-1',
            workspaceId: 'ws-1',
            title: 'Series 1',
            readingDirection: 0,
            genre: 'Action',
            format: 'Manga',
            aiImageLevel: 'Off',
            createdAt: '2026-01-01T00:00:00Z',
            chaptersCount: 1,
            chapters: [],
          });
          vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
            items: [
              {
                id: 'ch-1',
                seriesId: 'ser-1',
                chapterNumber: 1,
                title: 'Chương 1',
                status: 'InProduction',
                isScriptFrozen: true,
                createdAt: '2026-01-01T00:00:00Z',
              } as any,
            ],
            totalCount: 1,
            pageIndex: 1,
            pageSize: 20,
            totalPages: 1,
          });
          vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
            stages: [
              { id: 'stg-pencil', name: 'Pencil', orderIndex: 1, isEnabled: true },
              { id: 'stg-ink', name: 'Ink', orderIndex: 2, isEnabled: true },
            ],
          } as any);
          vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
            { id: 'pg-1', chapterId: 'ch-1', pageNumber: 1, panels: [] } as any,
          ]);
          vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
            stages: [
              { id: 'stg-pencil', name: 'Pencil', orderIndex: 1, isEnabled: true },
              { id: 'stg-ink', name: 'Ink', orderIndex: 2, isEnabled: true },
            ],
            lots: [],
            tasks: [
              {
                id: 't-pencil',
                pipelineStageId: 'stg-pencil',
                pageId: 'pg-1',
                status: 'InProgress',
                isStartable: true,
                assigneeUserId: 'artist-1',
              },
              {
                id: 't-ink',
                pipelineStageId: 'stg-ink',
                pageId: 'pg-1',
                status: 'Assigned',
                isStartable: false,
                assigneeUserId: 'artist-1',
              },
            ],
          } as any);

          const entryUrl =
            paramMode === 'stage'
              ? buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'ch-1', stageId: 'stg-ink' })
              : '/workspaces/ws-1/series/ser-1/artist/desk?chapterId=ch-1&stageId=stg-ink';

          render(
            <MemoryRouter initialEntries={[entryUrl]}>
              <ToastProvider>
                <ConfirmProvider>
                  <Routes>
                    <Route
                      path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                      element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                    />
                  </Routes>
                </ConfirmProvider>
              </ToastProvider>
            </MemoryRouter>,
          );

          const banner = await screen.findByTestId('artist-page-readonly-banner');
          expect(banner).toHaveTextContent(/Chờ .* được duyệt|Waiting for .* approval/i);
        } finally {
          localStorage.removeItem('user');
        }
      },
    );
  });

  describe('TASK-77.6 (CUX-06): submit disabled reason and no demo series title', () => {
    it('disables submit with waiting reason before click and omits demo series title', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1', role: 'ARTIST' }));
      try {
        vi.spyOn(seriesService, 'getSeriesById').mockReturnValue(new Promise(() => {}));
        vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
          items: [
            {
              id: 'ch-1',
              seriesId: 'ser-1',
              chapterNumber: 1,
              title: 'Chương 1',
              status: 'InProduction',
              isScriptFrozen: true,
              createdAt: '2026-01-01T00:00:00Z',
            } as any,
          ],
          totalCount: 1,
          pageIndex: 1,
          pageSize: 20,
          totalPages: 1,
        });
        vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
          stages: [
            { id: 'stg-pencil', name: 'Pencil', orderIndex: 1, isEnabled: true },
            { id: 'stg-ink', name: 'Ink', orderIndex: 2, isEnabled: true },
          ],
        } as any);
        vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
          { id: 'pg-1', chapterId: 'ch-1', pageNumber: 1, panels: [] } as any,
        ]);
        vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
          stages: [
            { id: 'stg-pencil', name: 'Pencil', orderIndex: 1, isEnabled: true },
            { id: 'stg-ink', name: 'Ink', orderIndex: 2, isEnabled: true },
          ],
          lots: [],
          tasks: [
            {
              id: 't-ink',
              pipelineStageId: 'stg-ink',
              pageId: 'pg-1',
              status: 'Assigned',
              isStartable: false,
              assigneeUserId: 'artist-1',
            },
          ],
        } as any);

        const headerRef: { current: FocusHeaderConfig | null } = { current: null };
        const HeaderHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
          const [, setConfig] = React.useState<FocusHeaderConfig | null>(null);
          const value = React.useMemo(
            () => ({
              isInsideFocusLayout: true,
              setHeaderConfig: (next: React.SetStateAction<FocusHeaderConfig | null>) => {
                setConfig((prev) => {
                  const resolved = typeof next === 'function' ? next(prev) : next;
                  headerRef.current = resolved;
                  return resolved;
                });
              },
            }),
            [],
          );
          return (
            <FocusHeaderContext.Provider value={value}>{children}</FocusHeaderContext.Provider>
          );
        };

        render(
          <MemoryRouter
            initialEntries={[
              buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'ch-1', stageId: 'stg-ink' }),
            ]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <HeaderHost>
                  <Routes>
                    <Route
                      path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                      element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                    />
                  </Routes>
                </HeaderHost>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => {
          expect(headerRef.current?.isSubmitDisabled).toBe(true);
          expect(headerRef.current?.submitDisabledReason).toBeTruthy();
          expect(screen.getByTestId('focus-submit-disabled-reason')).toHaveTextContent(
            headerRef.current?.submitDisabledReason ?? '',
          );
        });
        expect(screen.queryByText(/Huyết Thống Viễn Cổ/)).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('canva-tab-bible'));
        expect(screen.getByTestId('canva-series-skeleton')).toBeInTheDocument();
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-456.15: màn Artist hiện đúng artwork cả trang trên trang có khung', () => {
    it('hiển thị lớp khung chọn được, dùng đúng tỉ lệ trang và chuyển đổi thanh phiên bản cả trang <-> khung mà không hiện 2 thanh', async () => {
      const page1Id = '11111111-1111-1111-1111-111111111111';
      const panel1Id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      const panel2Id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      const stageId = 'stage-ink-1';

      Element.prototype.scrollIntoView = vi.fn();
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1', fullName: 'Họa sĩ A' }));
      try {
        vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
          id: 'ser-1',
          workspaceId: 'ws-1',
          title: 'Truyện thử',
          readingDirection: 0,
          genre: 'Action',
          format: 'Manga',
          createdAt: '2026-01-01T00:00:00Z',
          chaptersCount: 1,
          chapters: [],
        });
        vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
          items: [
            {
              id: 'chap-1',
              seriesId: 'ser-1',
              chapterNumber: 1,
              title: 'Chương 1',
              status: 'InProduction',
              isScriptFrozen: true,
            },
          ],
          totalCount: 1,
          pageIndex: 1,
          pageSize: 50,
          totalPages: 1,
        } as any);
        vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
          id: 'pipe-1',
          stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
        } as any);
        vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
          {
            id: page1Id,
            chapterId: 'chap-1',
            pageNumber: 1,
            widthPx: 2400,
            heightPx: 1600,
            layoutFormat: 'LANDSCAPE',
            dpi: 300,
            elementsCount: 2,
          },
        ] as any);
        vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([
          {
            id: panel1Id,
            pageId: page1Id,
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.05, w: 0.4, h: 0.9, coordinateSpace: 'page' },
            }),
          },
          {
            id: panel2Id,
            pageId: page1Id,
            panelNumber: 2,
            readingOrder: 2,
            boundingBox: JSON.stringify({
              normalized: { x: 0.55, y: 0.05, w: 0.4, h: 0.9, coordinateSpace: 'page' },
            }),
          },
        ] as any);
        vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([
          {
            id: 'page-v1',
            assetId: 'asset-pv1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: null,
            pipelineStageId: stageId,
            versionNumber: 1,
            fileName: 'full_page_v1.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            sha256: 'sha-pv1',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T08:00:00Z',
          },
          {
            id: 'page-v2',
            assetId: 'asset-pv2',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: null,
            pipelineStageId: stageId,
            versionNumber: 2,
            fileName: 'full_page_v2.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            sha256: 'sha-pv2',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T09:00:00Z',
          },
          {
            id: 'pnl-v1',
            assetId: 'asset-pnl1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: panel1Id,
            pipelineStageId: stageId,
            versionNumber: 1,
            fileName: 'panel_1_v1.png',
            contentType: 'image/png',
            sizeBytes: 1024,
            sha256: 'sha-pnl1',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T08:30:00Z',
          },
          {
            id: 'pnl-v2',
            assetId: 'asset-pnl2',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: panel1Id,
            pipelineStageId: stageId,
            versionNumber: 2,
            fileName: 'panel_1_v2.png',
            contentType: 'image/png',
            sizeBytes: 1024,
            sha256: 'sha-pnl2',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T08:45:00Z',
          },
        ] as any);
        vi.spyOn(artworkService, 'getArtworkAccessLink').mockImplementation(async (_c, refId) => ({
          url: `/api/assets/download?ref=${refId}`,
          expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
        }));
        const restoreSpy = vi.spyOn(artworkService, 'restoreArtworkVersion').mockResolvedValue({
          id: 'page-v3',
          assetId: 'asset-pv1',
          chapterId: 'chap-1',
          pageId: page1Id,
          panelId: null,
          pipelineStageId: stageId,
          versionNumber: 3,
          fileName: 'full_page_v1.png',
          contentType: 'image/png',
          sizeBytes: 2048,
          sha256: 'sha-pv1',
          reused: true,
          uploadedByUserId: 'artist-1',
          createdAt: '2026-12-01T10:00:00Z',
        } as any);
        vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
          chapterId: 'chap-1',
          stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
          pages: [{ id: page1Id, pageNumber: 1 }],
          lots: [],
          tasks: [
            {
              id: 'task-1',
              pipelineStageId: stageId,
              pageId: page1Id,
              status: 'InProgress',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any);

        render(
          <MemoryRouter
            initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId })]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-page')).toBeInTheDocument();
          expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId('upload-mode-page'));

        // 1. Tỉ lệ trang thật 2400 / 1600 và ảnh cả trang không bị vẽ đè ảnh khung
        const canvasFrame = screen.getByTestId('artist-canvas-frame');
        expect(canvasFrame).toHaveAttribute('data-aspect-ratio', '2400 / 1600');
        const fullPageImg = await screen.findByAltText('full_page_v2.png');
        expect(fullPageImg).toHaveAttribute('width', '2400');
        expect(fullPageImg).toHaveAttribute('height', '1600');
        expect(fullPageImg.className).toContain('object-contain');
        expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
        expect(screen.getByTestId('canvas-panel-frame-2')).toBeInTheDocument();
        expect(screen.queryByTestId('composed-panel-image-1')).not.toBeInTheDocument();

        // 2. Chưa chọn khung: hiện đúng một thanh phiên bản phạm vi Cả trang và khôi phục được
        expect(screen.getAllByTestId('artwork-version-strip')).toHaveLength(1);
        expect(screen.getByTestId('artwork-version-strip')).toHaveTextContent(/Cả trang/);
        expect(screen.getByTestId('artwork-version-item-page-v1')).toBeInTheDocument();
        expect(screen.getByTestId('artwork-version-item-page-v2')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('artwork-version-item-page-v1'));
        fireEvent.click(screen.getByTestId('artwork-version-restore-page-v1'));
        await waitFor(() => expect(restoreSpy).toHaveBeenCalledWith('chap-1', 'page-v1'));

        // 3. Bấm chọn khung 1: ảnh cả trang đang dùng nên vẫn hiện trước, ảnh riêng của khung xuống mục ảnh cũ
        fireEvent.click(screen.getByTestId('canvas-panel-frame-1'));
        expect(screen.getByTestId('canvas-panel-frame-1')).toHaveAttribute(
          'data-panel-selected',
          'true',
        );
        expect(screen.getAllByTestId('artwork-version-strip')).toHaveLength(1);
        expect(screen.getByTestId('artwork-version-item-page-v2')).toBeInTheDocument();
        const replaced = screen.getByTestId('artwork-version-replaced');
        expect(replaced).not.toHaveAttribute('open');
        expect(replaced).toContainElement(screen.getByTestId('artwork-version-item-pnl-v2'));
        expect(replaced).not.toContainElement(screen.getByTestId('artwork-version-item-page-v2'));
        expect(replaced).toHaveTextContent(/Khung #1/);
        expect(replaced.querySelectorAll('li')).toHaveLength(2);

        // 4. Bấm ra ngoài để bỏ chọn -> trở lại phạm vi Cả trang
        fireEvent.click(screen.getByTestId('artist-canvas-fit-area'));
        expect(screen.getByTestId('canvas-panel-frame-1')).toHaveAttribute(
          'data-panel-selected',
          'false',
        );
        expect(screen.getAllByTestId('artwork-version-strip')).toHaveLength(1);
        expect(screen.getByTestId('artwork-version-strip')).toHaveTextContent(/Cả trang/);
        expect(screen.getByTestId('artwork-version-item-page-v1')).toBeInTheDocument();
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-456.16 — nút mở ngăn AI vẽ trang trên bàn Artist', () => {
    const setupDeskMocks = (options: {
      stageName: string;
      stageSlug: string;
      assigneeUserId: string;
      cellStatus?: string;
    }) => {
      const stageId = '11111111-1111-1111-1111-111111111111';
      const page1Id = '22222222-2222-2222-2222-222222222222';
      vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
        id: 'ser-1',
        workspaceId: 'ws-1',
        title: 'Truyện thử',
        readingDirection: 0,
        genre: 'Action',
        format: 'Manga',
        createdAt: '2026-01-01T00:00:00Z',
        chaptersCount: 1,
        chapters: [],
      });
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
        items: [
          {
            id: 'chap-1',
            seriesId: 'ser-1',
            chapterNumber: 1,
            title: 'Chương 1',
            status: 'InProduction',
            isScriptFrozen: true,
          },
        ],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      } as any);
      vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
        id: 'pipe-1',
        stages: [
          {
            id: stageId,
            name: options.stageName,
            slug: options.stageSlug,
            stageOrder: 1,
            allowedRole: 'Artist',
          },
        ],
      } as any);
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: page1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 0,
        },
      ] as any);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([]);
      vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [
          {
            id: stageId,
            name: options.stageName,
            stageOrder: 1,
            allowedRole: 'Artist',
          },
        ],
        pages: [{ id: page1Id, pageNumber: 1 }],
        lots: [],
        tasks: [
          {
            id: 'task-1',
            pipelineStageId: stageId,
            pageId: page1Id,
            status: options.cellStatus ?? 'InProgress',
            assigneeUserId: options.assigneeUserId,
            isInputOutdated: false,
            isStartable: false,
          },
        ],
      } as any);
      return stageId;
    };

    it('renders "AI vẽ trang" button for Artist holding Pencil cell and opens the drawer', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      try {
        const stageId = setupDeskMocks({
          stageName: 'Nét chì (Pencil)',
          stageSlug: 'pencil',
          assigneeUserId: 'artist-1',
        });
        const estSpy = vi.spyOn(aiImageDraftsService, 'getPageEstimate').mockResolvedValue({
          estimatedTokens: 1000,
          reservedTokens: 1200,
          remainingTokens: 5000,
          triesUsed: 0,
          triesLimit: 5,
          reasons: [],
          canGenerate: true,
        });
        const listSpy = vi.spyOn(aiImageDraftsService, 'listPageDrafts').mockResolvedValue([]);

        render(
          <MemoryRouter
            initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId })]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        const openBtn = await screen.findByTestId('artist-ai-page-open-btn');
        fireEvent.click(openBtn);

        await waitFor(() => {
          expect(screen.getByTestId('artist-ai-page-drawer')).toBeInTheDocument();
          expect(estSpy).toHaveBeenCalled();
          expect(listSpy).toHaveBeenCalled();
        });
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('hides "AI vẽ trang" button when user does not hold the cell or on Letter stage', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      try {
        const stageId = setupDeskMocks({
          stageName: 'Đi nét mực (Ink)',
          stageSlug: 'ink',
          assigneeUserId: 'other-artist',
        });

        const firstRender = render(
          <MemoryRouter
            initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId })]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => expect(assignmentService.getTaskGrid).toHaveBeenCalled());
        expect(screen.queryByTestId('artist-ai-page-open-btn')).not.toBeInTheDocument();
        firstRender.unmount();

        const letterStageId = setupDeskMocks({
          stageName: 'Letter',
          stageSlug: 'lettering',
          assigneeUserId: 'artist-1',
        });

        render(
          <MemoryRouter
            initialEntries={[
              buildArtistDeskUrl('ws-1', 'ser-1', {
                chapterId: 'chap-1',
                stageId: letterStageId,
              }),
            ]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='LETTERER' initialScriptLines={[]} />}
                  />
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/letterer/desk'
                    element={<div data-testid='letterer-destination' />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        await waitFor(() => expect(screen.getByTestId('letterer-destination')).toBeInTheDocument());
        expect(screen.queryByTestId('artist-ai-page-open-btn')).not.toBeInTheDocument();
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-456.21 — dùng nháp AI cả trang trên bàn vẽ Artist', () => {
    const stageId = '11111111-1111-1111-1111-111111111111';
    const page1Id = '22222222-2222-2222-2222-222222222222';
    const page2Id = '33333333-3333-3333-3333-333333333333';
    const p1Panel1Id = '44444444-4444-4444-4444-444444444444';
    const p2Panel1Id = '55555555-5555-5555-5555-555555555555';

    const setupTwoPageDesk = (options: {
      page1Artworks: any[];
      page2Artworks?: any[];
      onGetArtworks?: (pageId: string) => void;
    }) => {
      vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
        id: 'ser-1',
        workspaceId: 'ws-1',
        title: 'Truyện thử',
        readingDirection: 0,
        genre: 'Action',
        format: 'Manga',
        createdAt: '2026-01-01T00:00:00Z',
        chaptersCount: 1,
        chapters: [],
      });
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
        items: [
          {
            id: 'chap-1',
            seriesId: 'ser-1',
            chapterNumber: 1,
            title: 'Chương 1',
            status: 'InProduction',
            isScriptFrozen: true,
          },
        ],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      } as any);
      vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
        id: 'pipe-1',
        stages: [{ id: stageId, name: 'Ink', slug: 'ink', stageOrder: 2, allowedRole: 'Artist' }],
      } as any);
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
        {
          id: page1Id,
          chapterId: 'chap-1',
          pageNumber: 1,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
        {
          id: page2Id,
          chapterId: 'chap-1',
          pageNumber: 2,
          widthPx: 1200,
          heightPx: 1800,
          layoutFormat: 'B5',
          dpi: 300,
          elementsCount: 1,
        },
      ] as any);
      vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pageId: string) => {
        if (pageId === page1Id) {
          return [
            {
              id: p1Panel1Id,
              pageId: page1Id,
              panelNumber: 1,
              readingOrder: 1,
              boundingBox: JSON.stringify({
                normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.9, coordinateSpace: 'page' },
              }),
            },
          ] as any;
        }
        return [
          {
            id: p2Panel1Id,
            pageId: page2Id,
            panelNumber: 1,
            readingOrder: 1,
            boundingBox: JSON.stringify({
              normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.9, coordinateSpace: 'page' },
            }),
          },
        ] as any;
      });
      const getArtworksSpy = vi
        .spyOn(artworkService, 'getArtworks')
        .mockImplementation(async (_c, pageId) => {
          options.onGetArtworks?.(pageId);
          return pageId === page1Id ? options.page1Artworks : (options.page2Artworks ?? []);
        });
      vi.spyOn(artworkService, 'getArtworkAccessLink').mockImplementation(async (_c, refId) => ({
        url: `/api/assets/download?ref=${refId}`,
        expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
      }));
      vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
        chapterId: 'chap-1',
        stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
        pages: [
          { id: page1Id, pageNumber: 1 },
          { id: page2Id, pageNumber: 2 },
        ],
        lots: [],
        tasks: [
          {
            id: 'task-1',
            pipelineStageId: stageId,
            pageId: page1Id,
            status: 'InProgress',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
          },
          {
            id: 'task-2',
            pipelineStageId: stageId,
            pageId: page2Id,
            status: 'InProgress',
            assigneeUserId: 'artist-1',
            isInputOutdated: false,
            isStartable: false,
          },
        ],
      } as any);
      return { getArtworksSpy };
    };

    const renderDesk = () =>
      render(
        <MemoryRouter
          initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId })]}
        >
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                  element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

    it('refreshes only the used page, switches to page mode over older panel art, and preserves manual override', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      try {
        let p1Artworks: any[] = [
          {
            id: 'old-pnl-v1',
            assetId: 'asset-op1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: p1Panel1Id,
            pipelineStageId: stageId,
            versionNumber: 3,
            fileName: 'old-panel.png',
            contentType: 'image/png',
            sizeBytes: 1024,
            sha256: 'sha-op1',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T08:00:00Z',
          },
        ];
        const { getArtworksSpy } = setupTwoPageDesk({
          page1Artworks: p1Artworks,
          page2Artworks: [],
        });
        vi.spyOn(artworkService, 'getArtworks').mockImplementation(async (_c, pageId) =>
          pageId === page1Id ? p1Artworks : [],
        );
        vi.spyOn(aiImageDraftsService, 'getPageEstimate').mockResolvedValue({
          estimatedTokens: 1000,
          reservedTokens: 1200,
          remainingTokens: 5000,
          triesUsed: 1,
          triesLimit: 5,
          reasons: [],
          canGenerate: true,
        });
        vi.spyOn(aiImageDraftsService, 'listPageDrafts').mockResolvedValue([
          {
            id: 'draft-p1',
            seriesId: 'ser-1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: null,
            pipelineStageId: stageId,
            kind: 'Page',
            tool: 'TextToImage',
            purpose: 'Draft',
            backgroundOnly: false,
            status: 'Ready',
            requestedByUserId: 'artist-1',
            prompt: '',
            promptTemplate: '',
            bibleRevisionIdsJson: '[]',
            referenceEntryIdsJson: '[]',
            provider: 'gemini',
            model: 'gemini-image',
            createdAt: '2026-12-01T09:00:00Z',
            editablePrompt: '',
            lockedConstraints: '',
          },
        ]);
        const newAiPageAsset = {
          id: 'ai-page-v1',
          assetId: 'asset-ap1',
          chapterId: 'chap-1',
          pageId: page1Id,
          panelId: null,
          pipelineStageId: stageId,
          versionNumber: 1,
          fileName: 'ai-used-page.png',
          contentType: 'image/png',
          sizeBytes: 2048,
          sha256: 'sha-ap1',
          reused: false,
          uploadedByUserId: 'artist-1',
          createdAt: '2026-12-01T10:00:00Z',
          sourceAiImageDraftId: 'draft-p1',
        };
        vi.spyOn(aiImageDraftsService, 'useDraft').mockImplementation(async () => {
          p1Artworks = [...p1Artworks, newAiPageAsset];
          return newAiPageAsset as any;
        });

        renderDesk();
        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');
          expect(getArtworksSpy).toHaveBeenCalledWith('chap-1', page2Id, stageId);
        });

        fireEvent.click(await screen.findByTestId('artist-ai-page-open-btn'));
        await screen.findByTestId('ai-page-draft-use-draft-p1');
        // Clear after initial + background chapter artwork loads settle
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 50));
        });
        const getArtworksAfterLoad = vi
          .spyOn(artworkService, 'getArtworks')
          .mockImplementation(async (_c, pageId) => (pageId === page1Id ? p1Artworks : []));
        getArtworksAfterLoad.mockClear();

        fireEvent.click(screen.getByTestId('ai-page-draft-use-draft-p1'));

        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-page')).toHaveAttribute('aria-pressed', 'true');
          expect(screen.getByAltText('ai-used-page.png')).toBeInTheDocument();
        });
        expect(screen.getByTestId('artwork-version-strip')).toHaveTextContent(/Cả trang/);
        expect(screen.getByTestId('artwork-version-item-ai-page-v1')).toHaveTextContent('v1');
        expect(screen.getByTestId('artwork-version-preview-ai-page-v1')).toBeInTheDocument();
        // Refreshed ONLY page-1, never page-2
        expect(getArtworksAfterLoad).toHaveBeenCalledWith('chap-1', page1Id, stageId);
        expect(getArtworksAfterLoad).not.toHaveBeenCalledWith('chap-1', page2Id, expect.anything());

        fireEvent.click(screen.getByRole('button', { name: 'Đóng ngăn AI vẽ trang' }));
        await waitFor(() => {
          expect(screen.queryByTestId('artist-ai-page-drawer')).not.toBeInTheDocument();
        });
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('defaults to page mode on initial load when full-page artwork is newer than panel artwork, and respects manual override', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      try {
        setupTwoPageDesk({
          page1Artworks: [
            {
              id: 'old-pnl',
              assetId: 'a1',
              chapterId: 'chap-1',
              pageId: page1Id,
              panelId: p1Panel1Id,
              pipelineStageId: stageId,
              versionNumber: 5,
              fileName: 'old-panel.png',
              contentType: 'image/png',
              sizeBytes: 1024,
              sha256: 's1',
              reused: false,
              uploadedByUserId: 'artist-1',
              createdAt: '2026-12-01T08:00:00Z',
            },
            {
              id: 'newer-page',
              assetId: 'a2',
              chapterId: 'chap-1',
              pageId: page1Id,
              panelId: null,
              pipelineStageId: stageId,
              versionNumber: 1,
              fileName: 'newer-full-page.png',
              contentType: 'image/png',
              sizeBytes: 2048,
              sha256: 's2',
              reused: false,
              uploadedByUserId: 'artist-1',
              createdAt: '2026-12-01T10:00:00Z',
            },
          ],
          page2Artworks: [
            {
              id: 'older-page',
              assetId: 'a3',
              chapterId: 'chap-1',
              pageId: page2Id,
              panelId: null,
              pipelineStageId: stageId,
              versionNumber: 1,
              fileName: 'older-full-page.png',
              contentType: 'image/png',
              sizeBytes: 2048,
              sha256: 's3',
              reused: false,
              uploadedByUserId: 'artist-1',
              createdAt: '2026-12-01T07:00:00Z',
            },
            {
              id: 'newer-pnl',
              assetId: 'a4',
              chapterId: 'chap-1',
              pageId: page2Id,
              panelId: p2Panel1Id,
              pipelineStageId: stageId,
              versionNumber: 2,
              fileName: 'newer-panel.png',
              contentType: 'image/png',
              sizeBytes: 1024,
              sha256: 's4',
              reused: false,
              uploadedByUserId: 'artist-1',
              createdAt: '2026-12-01T11:00:00Z',
            },
          ],
        });

        renderDesk();

        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-page')).toHaveAttribute('aria-pressed', 'true');
          expect(screen.getByAltText('newer-full-page.png')).toBeInTheDocument();
        });

        // User clicks panel mode manually -> choice sticks
        fireEvent.click(screen.getByTestId('upload-mode-panel'));
        expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');

        // Switch to page 2 (panel artwork newer) -> defaults to panel mode
        fireEvent.click(screen.getByTestId('canva-page-card-2'));
        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');
        });

        // Back to page 1 -> manual choice ('panel') still retained
        fireEvent.click(screen.getByTestId('canva-page-card-1'));
        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-panel')).toHaveAttribute('aria-pressed', 'true');
        });
      } finally {
        localStorage.removeItem('user');
      }
    });

    it('keeps unsaved manual blob sketch intact when useDraft fails, and does not clear page-2 panel selection when page-1 useDraft resolves after switching page', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const realCreateObjectUrl = URL.createObjectURL;
      const realRevokeObjectUrl = URL.revokeObjectURL;
      URL.createObjectURL = vi.fn().mockReturnValue('blob:unsaved-manual');
      URL.revokeObjectURL = vi.fn();
      try {
        setupTwoPageDesk({ page1Artworks: [], page2Artworks: [] });
        vi.spyOn(aiImageDraftsService, 'getPageEstimate').mockResolvedValue({
          estimatedTokens: 1000,
          reservedTokens: 1200,
          remainingTokens: 5000,
          triesUsed: 1,
          triesLimit: 5,
          reasons: [],
          canGenerate: true,
        });
        vi.spyOn(aiImageDraftsService, 'listPageDrafts').mockImplementation(async (_c, pageId) => [
          {
            id: `draft-${pageId}`,
            seriesId: 'ser-1',
            chapterId: 'chap-1',
            pageId,
            panelId: null,
            pipelineStageId: stageId,
            kind: 'Page',
            tool: 'TextToImage',
            purpose: 'Draft',
            backgroundOnly: false,
            status: 'Ready',
            requestedByUserId: 'artist-1',
            prompt: '',
            promptTemplate: '',
            bibleRevisionIdsJson: '[]',
            referenceEntryIdsJson: '[]',
            provider: 'gemini',
            model: 'gemini-image',
            createdAt: '2026-12-01T09:00:00Z',
            editablePrompt: '',
            lockedConstraints: '',
          },
        ]);

        let rejectFirstUse!: (err: Error) => void;
        let resolveSecondUse!: (asset: any) => void;
        vi.spyOn(aiImageDraftsService, 'useDraft')
          .mockImplementationOnce(
            () =>
              new Promise((_res, rej) => {
                rejectFirstUse = rej;
              }),
          )
          .mockImplementationOnce(
            () =>
              new Promise((res) => {
                resolveSecondUse = res;
              }),
          );

        renderDesk();
        // The toolbar renders before page 1 is selected; a mode click before that is ignored.
        await waitFor(() => {
          expect(screen.getByTestId('upload-mode-page')).toBeInTheDocument();
          expect(screen.getByTestId('canvas-panel-frame-1')).toBeInTheDocument();
        });

        // Upload unsaved manual full-page sketch (blob:) on page 1 via toolbar file input
        fireEvent.click(screen.getByTestId('upload-mode-page'));
        const toolbar = screen.getByTestId('artist-layout-toolbar');
        const toolbarFileInput = toolbar.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(toolbarFileInput, {
          target: {
            files: [new File(['manual'], 'unsaved-manual.png', { type: 'image/png' })],
          },
        });
        expect(await screen.findByAltText('unsaved-manual.png')).toBeInTheDocument();

        // Open AI drawer and click Use -> confirms unsaved replacement -> fails -> blob sketch MUST remain
        fireEvent.click(await screen.findByTestId('artist-ai-page-open-btn'));
        fireEvent.click(await screen.findByTestId(`ai-page-draft-use-draft-${page1Id}`));
        await screen.findByText('Thay ảnh tay chưa lưu?');
        fireEvent.click(screen.getByTestId('confirm-accept-btn'));

        await waitFor(() => {
          expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(1);
        });
        await act(async () => {
          rejectFirstUse(new Error('Network error'));
        });
        await waitFor(() => {
          expect(screen.getByTestId('ai-page-submit-error')).toBeInTheDocument();
        });
        expect(screen.getByAltText('unsaved-manual.png')).toBeInTheDocument();
        expect(URL.revokeObjectURL).not.toHaveBeenCalled();

        // Now start Use again, switch to page 2, select panel 1 on page 2, then resolve page 1 Use
        fireEvent.click(screen.getByTestId(`ai-page-draft-use-draft-${page1Id}`));
        await screen.findByText('Thay ảnh tay chưa lưu?');
        fireEvent.click(screen.getByTestId('confirm-accept-btn'));

        await waitFor(() => {
          expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(2);
        });
        fireEvent.click(screen.getByRole('button', { name: 'Đóng ngăn AI vẽ trang' }));
        fireEvent.click(screen.getByTestId('canva-page-card-2'));
        await waitFor(() => {
          expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('2 / 2');
        });
        if (screen.getByTestId('upload-mode-panel').getAttribute('aria-pressed') !== 'true') {
          fireEvent.click(screen.getByTestId('upload-mode-panel'));
        }
        fireEvent.click(screen.getByTestId('canvas-panel-frame-1'));
        expect(screen.getByTestId('canvas-panel-frame-1')).toHaveAttribute(
          'data-panel-selected',
          'true',
        );

        await act(async () => {
          resolveSecondUse({
            id: 'ai-page-p1',
            assetId: 'asset-ap1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: null,
            pipelineStageId: stageId,
            versionNumber: 1,
            fileName: 'ai-p1.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            sha256: 'sha-ap1',
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T10:00:00Z',
          });
        });

        // Page 2's selected panel MUST NOT be cleared when page 1 finishes
        expect(screen.getByTestId('canvas-panel-frame-1')).toHaveAttribute(
          'data-panel-selected',
          'true',
        );
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:unsaved-manual');
      } finally {
        URL.createObjectURL = realCreateObjectUrl;
        URL.revokeObjectURL = realRevokeObjectUrl;
        localStorage.removeItem('user');
      }
    });

    it('preserves pendingUpload panel artwork when useDraft fails', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      const pencilStageId = '66666666-6666-6666-6666-666666666666';
      const tplId = '77777777-7777-7777-7777-777777777777';
      const realCreateObjectUrl = URL.createObjectURL;
      const realRevokeObjectUrl = URL.revokeObjectURL;
      let blobCounter = 0;
      URL.createObjectURL = vi.fn(() => `blob:pending-panel-${++blobCounter}`);
      URL.revokeObjectURL = vi.fn();
      vi.stubGlobal(
        'Image',
        class {
          naturalWidth = 1080;
          naturalHeight = 1620;
          width = 1080;
          height = 1620;
          complete = false;
          onload: (() => void) | null = null;
          onerror: (() => void) | null = null;
          decode = async () => undefined;
          set src(_value: string) {
            queueMicrotask(() => this.onload?.());
          }
        },
      );
      try {
        vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
          id: 'ser-1',
          workspaceId: 'ws-1',
          title: 'Truyện thử',
          readingDirection: 0,
          genre: 'Action',
          format: 'Manga',
          createdAt: '2026-01-01T00:00:00Z',
          chaptersCount: 1,
          chapters: [],
        });
        vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
          items: [
            {
              id: 'chap-1',
              seriesId: 'ser-1',
              chapterNumber: 1,
              title: 'Chương 1',
              status: 'InProduction',
              isScriptFrozen: true,
            },
          ],
          totalCount: 1,
          pageIndex: 1,
          pageSize: 50,
          totalPages: 1,
        } as any);
        vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
          id: 'pipe-1',
          stages: [
            {
              id: pencilStageId,
              name: 'Pencil',
              slug: 'pencil',
              stageOrder: 1,
              allowedRole: 'Artist',
            },
          ],
        } as any);
        vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
          {
            id: page1Id,
            chapterId: 'chap-1',
            pageNumber: 1,
            widthPx: 1200,
            heightPx: 1800,
            layoutFormat: 'B5',
            dpi: 300,
            elementsCount: 0,
          },
        ] as any);
        vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([]);
        vi.spyOn(artworkService, 'getArtworks').mockResolvedValue([]);
        const uploadSpy = vi.spyOn(artworkService, 'uploadArtwork').mockResolvedValue({} as any);
        vi.spyOn(frameTemplateService, 'getFrameTemplates').mockResolvedValueOnce([
          {
            id: tplId,
            workspaceId: 'ws-1',
            name: 'Mẫu 1 khung',
            layoutFormat: 'StandardPage',
            isBuiltIn: false,
            panelCount: 1,
            slots: [{ x: 0.05, y: 0.05, w: 0.9, h: 0.9, borderless: false }],
            createdAt: '2026-01-01T00:00:00Z',
          },
        ]);
        vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
          chapterId: 'chap-1',
          stages: [{ id: pencilStageId, name: 'Pencil', stageOrder: 1, allowedRole: 'Artist' }],
          pages: [{ id: page1Id, pageNumber: 1 }],
          lots: [],
          tasks: [
            {
              id: 'task-pencil-1',
              pipelineStageId: pencilStageId,
              pageId: page1Id,
              status: 'InProgress',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any);
        vi.spyOn(aiImageDraftsService, 'getPageEstimate').mockResolvedValue({
          estimatedTokens: 1000,
          reservedTokens: 1200,
          remainingTokens: 5000,
          triesUsed: 1,
          triesLimit: 5,
          reasons: [],
          canGenerate: true,
        });
        vi.spyOn(aiImageDraftsService, 'listPageDrafts').mockResolvedValue([
          {
            id: 'draft-pending',
            seriesId: 'ser-1',
            chapterId: 'chap-1',
            pageId: page1Id,
            panelId: null,
            pipelineStageId: pencilStageId,
            kind: 'Page',
            tool: 'TextToImage',
            purpose: 'Draft',
            backgroundOnly: false,
            status: 'Ready',
            requestedByUserId: 'artist-1',
            prompt: '',
            promptTemplate: '',
            bibleRevisionIdsJson: '[]',
            referenceEntryIdsJson: '[]',
            provider: 'gemini',
            model: 'gemini-image',
            createdAt: '2026-12-01T09:00:00Z',
            editablePrompt: '',
            lockedConstraints: '',
          },
        ]);
        vi.spyOn(aiImageDraftsService, 'useDraft').mockRejectedValueOnce(new Error('Server error'));

        render(
          <MemoryRouter
            initialEntries={[
              buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId: pencilStageId }),
            ]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        fireEvent.click(screen.getByTestId('canva-tab-templates'));
        fireEvent.click(await screen.findByTestId(`canva-template-card-${tplId}`));
        fireEvent.click(await screen.findByTestId('upload-mode-panel'));

        fireEvent.drop(await screen.findByTestId('panel-dropzone-1'), {
          dataTransfer: { files: [new File(['art'], 'pending-panel.png', { type: 'image/png' })] },
        });
        const pendingImg = (await screen.findByAltText('pending-panel.png')) as HTMLImageElement;
        expect(pendingImg).toBeInTheDocument();
        const pendingBlobUrl = pendingImg.src;
        expect(pendingBlobUrl).toMatch(/^blob:pending-panel-/);
        expect(uploadSpy).not.toHaveBeenCalled();

        fireEvent.click(await screen.findByTestId('artist-ai-page-open-btn'));
        fireEvent.click(await screen.findByTestId('ai-page-draft-use-draft-pending'));
        await screen.findByText('Thay ảnh tay chưa lưu?');
        fireEvent.click(screen.getByTestId('confirm-accept-btn'));

        await waitFor(() => {
          expect(screen.getByTestId('ai-page-submit-error')).toBeInTheDocument();
        });
        expect(screen.getByAltText('pending-panel.png')).toBeInTheDocument();
        expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(pendingBlobUrl);
      } finally {
        vi.unstubAllGlobals();
        URL.createObjectURL = realCreateObjectUrl;
        URL.revokeObjectURL = realRevokeObjectUrl;
        localStorage.removeItem('user');
      }
    });

    it('TASK-98.12 N7: lưới việc tải lỗi thì báo lỗi và Thử lại tải lại', async () => {
      setupTwoPageDesk({ page1Artworks: [] });
      const gridSpy = vi
        .spyOn(assignmentService, 'getTaskGrid')
        .mockRejectedValueOnce(new Error('Network Error'));
      renderDesk();
      const alert = await screen.findByTestId('artist-grid-load-error');
      fireEvent.click(within(alert).getByRole('button'));
      await waitFor(() => expect(screen.queryByTestId('artist-grid-load-error')).toBeNull());
      expect(gridSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('TASK-456.22 — AI sửa panel này trên yêu cầu sửa', () => {
    const stageId = '11111111-1111-1111-1111-111111111111';
    const page1Id = '22222222-2222-2222-2222-222222222222';
    const page2Id = '33333333-3333-3333-3333-333333333333';
    const page3Id = '44444444-4444-4444-4444-444444444444';
    const p2Panel2Id = '55555555-5555-5555-5555-555555555555';

    it('shows "AI sửa panel này" only for eligible Open Artwork CRs and switches page, selects panel, and opens drawer in Patch mode', async () => {
      localStorage.setItem('user', JSON.stringify({ id: 'artist-1' }));
      try {
        vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
          id: 'ser-1',
          workspaceId: 'ws-1',
          title: 'Truyện vá panel',
          readingDirection: 0,
          genre: 'Action',
          format: 'Manga',
          createdAt: '2026-01-01T00:00:00Z',
          chaptersCount: 1,
          chapters: [],
        });
        vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
          items: [
            {
              id: 'chap-1',
              seriesId: 'ser-1',
              chapterNumber: 1,
              title: 'Chương 1',
              status: 'InProduction',
              isScriptFrozen: true,
            },
          ],
          totalCount: 1,
          pageIndex: 1,
          pageSize: 50,
          totalPages: 1,
        } as any);
        vi.spyOn(pipelineService, 'getSeriesPipeline').mockResolvedValue({
          id: 'pipe-1',
          stages: [{ id: stageId, name: 'Ink', slug: 'ink', stageOrder: 2, allowedRole: 'Artist' }],
        } as any);
        vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue([
          {
            id: page1Id,
            chapterId: 'chap-1',
            pageNumber: 1,
            widthPx: 1200,
            heightPx: 1800,
            layoutFormat: 'B5',
            dpi: 300,
            elementsCount: 1,
          },
          {
            id: page2Id,
            chapterId: 'chap-1',
            pageNumber: 2,
            widthPx: 1200,
            heightPx: 1800,
            layoutFormat: 'B5',
            dpi: 300,
            elementsCount: 2,
          },
          {
            id: page3Id,
            chapterId: 'chap-1',
            pageNumber: 3,
            widthPx: 1200,
            heightPx: 1800,
            layoutFormat: 'B5',
            dpi: 300,
            elementsCount: 1,
          },
        ] as any);
        vi.spyOn(panelService, 'getPanelsByPage').mockImplementation(async (pgId) => {
          if (pgId === page2Id) {
            return [
              {
                id: 'p2-pan-1',
                pageId: page2Id,
                panelNumber: 1,
                readingOrder: 1,
                boundingBox: JSON.stringify({ x: 0.05, y: 0.05, width: 0.4, height: 0.4 }),
                createdAt: '2026-12-01T00:00:00Z',
              },
              {
                id: p2Panel2Id,
                pageId: page2Id,
                panelNumber: 2,
                readingOrder: 2,
                boundingBox: JSON.stringify({ x: 0.5, y: 0.05, width: 0.45, height: 0.4 }),
                createdAt: '2026-12-01T00:00:00Z',
              },
            ];
          }
          return [
            {
              id: `${pgId}-pan-1`,
              pageId: pgId,
              panelNumber: 1,
              readingOrder: 1,
              boundingBox: JSON.stringify({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 }),
              createdAt: '2026-12-01T00:00:00Z',
            },
          ];
        });
        vi.spyOn(artworkService, 'getArtworks').mockImplementation(async (_chap, pgId) => [
          {
            id: `art-${pgId}`,
            assetId: `asset-${pgId}`,
            chapterId: 'chap-1',
            pageId: pgId,
            pipelineStageId: stageId,
            versionNumber: 1,
            fileName: `${pgId}-full.png`,
            contentType: 'image/png',
            sizeBytes: 2048,
            sha256: `sha-${pgId}`,
            reused: false,
            uploadedByUserId: 'artist-1',
            createdAt: '2026-12-01T09:00:00Z',
            panelId: null,
          } as any,
        ]);
        vi.spyOn(artworkService, 'getArtworkAccessLink').mockImplementation(async (_c, refId) => ({
          url: `/api/assets/download?ref=${refId}`,
          expiresAtUtc: new Date(Date.now() + 300000).toISOString(),
        }));
        vi.spyOn(assignmentService, 'getTaskGrid').mockResolvedValue({
          chapterId: 'chap-1',
          stages: [{ id: stageId, name: 'Ink', stageOrder: 2, allowedRole: 'Artist' }],
          pages: [
            { id: page1Id, pageNumber: 1 },
            { id: page2Id, pageNumber: 2 },
            { id: page3Id, pageNumber: 3 },
          ],
          lots: [],
          tasks: [
            {
              id: 'task-1',
              pipelineStageId: stageId,
              pageId: page1Id,
              status: 'InProgress',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
            {
              id: 'task-2',
              pipelineStageId: stageId,
              pageId: page2Id,
              status: 'ReworkRequired',
              assigneeUserId: 'artist-1',
              isInputOutdated: false,
              isStartable: false,
            },
            {
              id: 'task-3',
              pipelineStageId: stageId,
              pageId: page3Id,
              status: 'InProgress',
              assigneeUserId: 'artist-other',
              isInputOutdated: false,
              isStartable: false,
            },
          ],
        } as any);
        vi.spyOn(assignmentService, 'getChangeRequests').mockResolvedValue([
          {
            id: 'cr-eligible',
            stageTaskId: 'task-2',
            chapterId: 'chap-1',
            responsibleUserId: 'artist-1',
            createdByUserId: 'editor-1',
            description: 'Tô đậm bóng ở khung 2 trang 2',
            reviewerComment: 'Tô đậm bóng ở khung 2 trang 2',
            status: 'Open',
            layer: 'Artwork',
            pageId: page2Id,
            panelId: p2Panel2Id,
            pipelineStageId: stageId,
            createdAt: '2026-12-01T10:00:00Z',
          },
          {
            id: 'cr-lettering',
            stageTaskId: 'task-2',
            chapterId: 'chap-1',
            responsibleUserId: 'artist-1',
            createdByUserId: 'editor-1',
            description: 'Sửa chữ thoại',
            status: 'Open',
            layer: 'Lettering',
            pageId: page2Id,
            panelId: p2Panel2Id,
            pipelineStageId: stageId,
            createdAt: '2026-12-01T09:50:00Z',
          },
          {
            id: 'cr-closed',
            stageTaskId: 'task-2',
            chapterId: 'chap-1',
            responsibleUserId: 'artist-1',
            createdByUserId: 'editor-1',
            description: 'Đã xong',
            status: 'Resolved',
            layer: 'Artwork',
            pageId: page2Id,
            panelId: p2Panel2Id,
            pipelineStageId: stageId,
            createdAt: '2026-12-01T09:40:00Z',
          },
          {
            id: 'cr-no-panel',
            stageTaskId: 'task-2',
            chapterId: 'chap-1',
            responsibleUserId: 'artist-1',
            createdByUserId: 'editor-1',
            description: 'Góp ý cả trang',
            status: 'Open',
            layer: 'Artwork',
            pageId: page2Id,
            panelId: null,
            pipelineStageId: stageId,
            createdAt: '2026-12-01T09:30:00Z',
          },
          {
            id: 'cr-other-artist',
            stageTaskId: 'task-3',
            chapterId: 'chap-1',
            responsibleUserId: 'artist-1',
            createdByUserId: 'editor-1',
            description: 'Trang của người khác giữ',
            status: 'Open',
            layer: 'Artwork',
            pageId: page3Id,
            panelId: `${page3Id}-pan-1`,
            pipelineStageId: stageId,
            createdAt: '2026-12-01T09:20:00Z',
          },
        ] as any);
        const patchEstSpy = vi.spyOn(aiImageDraftsService, 'getPatchEstimate').mockResolvedValue({
          estimatedTokens: 800,
          reservedTokens: 1000,
          remainingTokens: 4000,
          triesUsed: 2,
          triesLimit: 7,
          reasons: [],
          canGenerate: true,
        });
        vi.spyOn(aiImageDraftsService, 'listPageDrafts').mockResolvedValue([]);

        render(
          <MemoryRouter
            initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', stageId })]}
          >
            <ToastProvider>
              <ConfirmProvider>
                <Routes>
                  <Route
                    path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                    element={<ArtistDeskView workspaceRole='ARTIST' initialScriptLines={[]} />}
                  />
                </Routes>
              </ConfirmProvider>
            </ToastProvider>
          </MemoryRouter>,
        );

        fireEvent.click(screen.getByTestId('canva-tab-changes'));
        const patchBtn = await screen.findByTestId('btn-ai-patch-cr-cr-eligible');
        expect(patchBtn).toBeInTheDocument();
        expect(screen.queryByTestId('btn-ai-patch-cr-cr-lettering')).not.toBeInTheDocument();
        expect(screen.queryByTestId('btn-ai-patch-cr-cr-closed')).not.toBeInTheDocument();
        expect(screen.queryByTestId('btn-ai-patch-cr-cr-no-panel')).not.toBeInTheDocument();
        expect(screen.queryByTestId('btn-ai-patch-cr-cr-other-artist')).not.toBeInTheDocument();

        fireEvent.click(patchBtn);

        await waitFor(() => {
          expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('2 / 3');
          expect(screen.getByTestId('canvas-panel-frame-2')).toHaveAttribute(
            'data-panel-selected',
            'true',
          );
          expect(screen.getByTestId('artist-ai-page-drawer')).toBeInTheDocument();
          expect(
            screen.getByRole('heading', { name: 'AI sửa khung #2, trang 2' }),
          ).toBeInTheDocument();
          expect(patchEstSpy).toHaveBeenCalledWith('chap-1', page2Id, {
            panelId: p2Panel2Id,
            changeRequestId: 'cr-eligible',
          });
        });
      } finally {
        localStorage.removeItem('user');
      }
    });
  });

  describe('TASK-456.26 LỖI 4: đồng bộ tham số ?page= trên URL', () => {
    const p1 = '11111111-1111-1111-1111-111111111111';
    const p2 = '22222222-2222-2222-2222-222222222222';
    const p3 = '33333333-3333-3333-3333-333333333333';
    const mockPages = [
      {
        id: p1,
        chapterId: 'chap-1',
        pageNumber: 1,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
      {
        id: p2,
        chapterId: 'chap-1',
        pageNumber: 2,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
      {
        id: p3,
        chapterId: 'chap-1',
        pageNumber: 3,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 600,
        elementsCount: 0,
      },
    ];

    beforeEach(() => {
      vi.spyOn(pageService, 'getPagesByChapter').mockResolvedValue(mockPages as any);
      vi.spyOn(panelService, 'getPanelsByPage').mockResolvedValue([]);
      vi.spyOn(chapterService, 'getChaptersBySeries').mockResolvedValue({
        items: [{ id: 'chap-1', seriesId: 'ser-1', chapterNumber: 1, title: 'Chương 1' } as any],
        totalCount: 1,
        pageIndex: 1,
        pageSize: 50,
        totalPages: 1,
      });
      vi.spyOn(seriesService, 'getSeriesById').mockResolvedValue({
        id: 'ser-1',
        workspaceId: 'ws-1',
        title: 'Series Test',
        readingDirection: 0,
        genre: 'Action',
        format: 'Manga',
        createdAt: '2026-01-01T00:00:00Z',
        chaptersCount: 1,
        chapters: [],
      } as any);
    });

    it('chọn đúng trang theo số trang (?page=3), GUID (?page=<guid>) và giữ trang 1 khi số trang không tồn tại', async () => {
      const r1 = render(
        <MemoryRouter
          initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', page: 3 })]}
        >
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                  element={<ArtistDeskView workspaceRole='ARTIST' />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );
      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('3 / 3'),
      );
      r1.unmount();

      const r2 = render(
        <MemoryRouter
          initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', page: p2 })]}
        >
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                  element={<ArtistDeskView workspaceRole='ARTIST' />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );
      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('2 / 3'),
      );
      r2.unmount();

      render(
        <MemoryRouter
          initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', page: 99 })]}
        >
          <ToastProvider>
            <ConfirmProvider>
              <Routes>
                <Route
                  path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                  element={<ArtistDeskView workspaceRole='ARTIST' />}
                />
              </Routes>
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );
      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 3'),
      );
    });

    it('không kéo ngược về trang trên URL sau khi Artist tự đổi trang, nhưng vẫn chọn khi ?page= đổi mới', async () => {
      const Host: React.FC = () => {
        const navigate = useNavigate();
        const [, setTick] = React.useState(0);
        return (
          <>
            <button type='button' onClick={() => setTick((t) => t + 1)}>
              Render lại
            </button>
            <button
              type='button'
              onClick={() =>
                navigate(buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', page: 2 }))
              }
            >
              Tới trang 2 qua URL
            </button>
            <Routes>
              <Route
                path='/workspaces/:workspaceId/series/:seriesId/artist/desk'
                element={<ArtistDeskView workspaceRole='ARTIST' />}
              />
            </Routes>
          </>
        );
      };

      render(
        <MemoryRouter
          initialEntries={[buildArtistDeskUrl('ws-1', 'ser-1', { chapterId: 'chap-1', page: 3 })]}
        >
          <ToastProvider>
            <ConfirmProvider>
              <Host />
            </ConfirmProvider>
          </ToastProvider>
        </MemoryRouter>,
      );

      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('3 / 3'),
      );

      fireEvent.click(screen.getByTestId('canva-page-card-1'));
      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 3'),
      );

      fireEvent.click(screen.getByRole('button', { name: 'Render lại' }));
      expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('1 / 3');

      fireEvent.click(screen.getByRole('button', { name: 'Tới trang 2 qua URL' }));
      await waitFor(() =>
        expect(screen.getByTestId('canva-page-counter')).toHaveTextContent('2 / 3'),
      );
    });
  });
});
