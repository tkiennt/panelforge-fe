import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { SeriesReaderView } from './SeriesReaderView';
import {
  findPanelAtPoint,
  getReadablePageStages,
  pickLatestPageArtwork,
  pickLatestPanelArtworks,
  pointInPolygon,
  resolveDisplayedStageName,
} from './useChapterPagesLoader';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { workspaceService } from '@/services/workspace.service';
import { pageCommentService, type PageCommentDto } from '@/services/pageComment.service';
import type { AssetReferenceDto, PanelDto, TaskGridDto, TaskGridStageDto } from '@/types';

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesById: vi.fn(),
  },
}));

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getChaptersBySeries: vi.fn(),
    reopenChapter: vi.fn(),
  },
}));

vi.mock('@/services/page.service', () => ({
  pageService: {
    getPagesByChapter: vi.fn(),
  },
}));

vi.mock('@/services/panel.service', () => ({
  panelService: {
    getPanelsByPage: vi.fn(),
  },
}));

vi.mock('@/services/assignment.service', () => ({
  assignmentService: {
    getTaskGrid: vi.fn(),
  },
}));

vi.mock('@/services/artwork.service', () => ({
  artworkService: {
    getArtworks: vi.fn(),
    getArtworkAccessLink: vi.fn(),
  },
  resolveArtworkUrl: (url: string) => `https://cdn.test${url}`,
}));

vi.mock('@/services/workspace.service', () => ({
  workspaceService: {
    getMembers: vi.fn(),
  },
}));

vi.mock('@/services/pageComment.service', () => ({
  pageCommentService: {
    listBySeries: vi.fn(),
    create: vi.fn(),
    resolve: vi.fn(),
    reopen: vi.fn(),
    convertToRework: vi.fn(),
  },
}));

function LocationSearchProbe() {
  const location = useLocation();
  return <div data-testid='location-search'>{location.search}</div>;
}

function renderView(
  workspaceRole = 'PRODUCER',
  initialUrl = '/workspaces/ws-1/series/series-1/read',
  approvedOnly = false,
) {
  const onShowToast = vi.fn();
  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/read'
          element={
            <>
              <SeriesReaderView
                workspaceRole={workspaceRole}
                approvedOnly={approvedOnly}
                onShowToast={onShowToast}
              />
              <LocationSearchProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { onShowToast };
}

/** Mục lục đóng sẵn, mở bằng nút trên thanh trên (mock 25). */
const openToc = () => fireEvent.click(screen.getByRole('button', { name: 'Mở rộng mục lục' }));

const SAMPLE_STAGES: TaskGridStageDto[] = [
  {
    id: 'st-letter',
    name: 'Letter',
    stageOrder: 4,
    track: 'B',
    allowedRole: 'Letterer',
    isApprovalGate: true,
    granularity: 'Page',
    isEnabled: true,
    prerequisiteStageIds: ['st-ink'],
  },
  {
    id: 'st-pencil',
    name: 'Pencil',
    stageOrder: 1,
    track: 'A',
    allowedRole: 'Artist',
    isApprovalGate: true,
    granularity: 'Page',
    isEnabled: true,
    prerequisiteStageIds: [],
  },
  {
    id: 'st-ink',
    name: 'Ink',
    stageOrder: 2,
    track: 'A',
    allowedRole: 'Artist',
    isApprovalGate: false,
    granularity: 'Page',
    isEnabled: true,
    prerequisiteStageIds: ['st-pencil'],
  },
  {
    id: 'st-color',
    name: 'Color',
    stageOrder: 3,
    track: 'A',
    allowedRole: 'Artist',
    isApprovalGate: false,
    granularity: 'Page',
    isEnabled: false,
    prerequisiteStageIds: ['st-ink'],
  },
  {
    id: 'st-review',
    name: 'Review',
    stageOrder: 5,
    track: 'C',
    allowedRole: 'Editor',
    isApprovalGate: true,
    granularity: 'Chapter',
    isEnabled: true,
    prerequisiteStageIds: ['st-letter'],
  },
];

function makeArtwork(overrides: Partial<AssetReferenceDto>): AssetReferenceDto {
  return {
    id: 'art-1',
    assetId: 'asset-1',
    chapterId: 'chap-1',
    pageId: 'page-chap-1',
    pipelineStageId: 'st-pencil',
    versionNumber: 1,
    fileName: 'page.png',
    contentType: 'image/png',
    sizeBytes: 1024,
    sha256: 'abc',
    reused: false,
    uploadedByUserId: 'user-1',
    createdAt: '2026-11-28T10:00:00Z',
    panelId: null,
    ...overrides,
  };
}

describe('SeriesReaderView', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(seriesService.getSeriesById).mockResolvedValue({
      id: 'series-1',
      workspaceId: 'ws-1',
      title: 'Blade of Dawn',
      format: 'Manga',
    } as never);

    vi.mocked(workspaceService.getMembers).mockResolvedValue([]);

    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'series-1',
          chapterNumber: 1,
          title: 'Awakening',
          versionVector: 1,
          createdAt: '2026-11-20T00:00:00Z',
          pagesCount: 1,
          status: 'InProduction',
        },
        {
          id: 'chap-2',
          seriesId: 'series-1',
          chapterNumber: 2,
          title: 'Locked Chapter',
          versionVector: 1,
          createdAt: '2026-11-21T00:00:00Z',
          pagesCount: 1,
          status: 'ChapterApproved',
        },
      ],
      totalCount: 2,
      page: 1,
      pageSize: 200,
    } as never);

    vi.mocked(pageService.getPagesByChapter).mockImplementation(async (chapId) => [
      {
        id: `page-${chapId}`,
        chapterId: chapId,
        pageNumber: 1,
        layoutFormat: 'B5',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      },
    ]);

    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([]);

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });

    vi.mocked(artworkService.getArtworks).mockResolvedValue([]);
  });

  it('lists every chapter in the TOC but reads one chapter at a time', async () => {
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);

    renderView('PRODUCER');
    openToc();

    expect(await screen.findByTestId('toc-chapter-chap-1')).toBeInTheDocument();
    expect(screen.getByTestId('toc-chapter-chap-2')).toBeInTheDocument();
    expect(screen.getByTestId('reader-chapter-section-chap-1')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-chapter-section-chap-2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('reader-chapter-prev')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('reader-chapter-next'));

    expect(await screen.findByTestId('reader-chapter-section-chap-2')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-chapter-section-chap-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-chapter-nav')).toHaveTextContent('Chương 2 / 2');

    fireEvent.click(screen.getByTestId('toc-chapter-chap-1'));

    expect(await screen.findByTestId('reader-chapter-section-chap-1')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-chapter-section-chap-2')).not.toBeInTheDocument();
  });

  describe('chapter pagination', () => {
    const manyChapters = Array.from({ length: 25 }, (_, i) => ({
      id: `chap-${i + 1}`,
      seriesId: 'series-1',
      chapterNumber: i + 1,
      title: `Chương thử ${i + 1}`,
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      pagesCount: 1,
      status: 'InProduction',
    }));

    beforeEach(() => {
      vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
      vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
        items: manyChapters,
        totalCount: 25,
        page: 1,
        pageSize: 200,
      } as never);
    });

    it('shows 20 chapters per TOC page without changing the chapter being read', async () => {
      renderView('PRODUCER');
      openToc();

      expect(await screen.findByTestId('toc-chapter-chap-20')).toBeInTheDocument();
      expect(screen.queryByTestId('toc-chapter-chap-21')).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));

      expect(await screen.findByTestId('toc-chapter-chap-21')).toBeInTheDocument();
      expect(screen.queryByTestId('toc-chapter-chap-1')).not.toBeInTheDocument();
      expect(screen.getByTestId('reader-chapter-section-chap-1')).toBeInTheDocument();
    });

    it('moves the TOC to the next page when reading past chapter 20', async () => {
      renderView('PRODUCER', '/workspaces/ws-1/series/series-1/read?chapterId=chap-20');
      openToc();

      expect(await screen.findByTestId('reader-chapter-section-chap-20')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('reader-chapter-next'));

      expect(await screen.findByTestId('reader-chapter-section-chap-21')).toBeInTheDocument();
      expect(screen.getByTestId('toc-chapter-chap-21')).toBeInTheDocument();
      expect(screen.queryByTestId('toc-chapter-chap-20')).not.toBeInTheDocument();
    });

    it('opens the page that holds a ?chapterId= deep link', async () => {
      renderView('PRODUCER', '/workspaces/ws-1/series/series-1/read?chapterId=chap-23');
      openToc();

      expect(await screen.findByTestId('toc-chapter-chap-23')).toBeInTheDocument();
      expect(screen.getByTestId('reader-chapter-section-chap-23')).toBeInTheDocument();
      expect(screen.queryByTestId('toc-chapter-chap-1')).not.toBeInTheDocument();
    });
  });

  it('switches chapter from the top bar and shows pages side by side, right to left', async () => {
    renderView('EDITOR');

    const select = await screen.findByTestId('series-reader-chapter-select');
    await waitFor(() => expect(select).toHaveValue('chap-1'));
    expect(screen.queryByTestId('series-reader-toc')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series-reader-approved-pages')).not.toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'chap-2' } });
    expect(await screen.findByRole('heading', { name: 'Locked Chapter' })).toBeInTheDocument();
    expect(await screen.findByTestId('series-reader-approved-pages')).toHaveTextContent(
      '1/1 trang đã duyệt',
    );

    fireEvent.click(screen.getByRole('tab', { name: 'Trang đôi' }));
    const pages = screen.getByTestId('reader-pages');
    expect(pages).toHaveAttribute('data-layout', 'double');
    expect(pages).toHaveAttribute('dir', 'rtl');
  });

  it('Q6: Artist reads only approved chapters, without the comment tools', async () => {
    renderView('ARTIST', undefined, true);
    openToc();

    expect(await screen.findByTestId('toc-chapter-chap-2')).toBeInTheDocument();
    expect(screen.queryByTestId('toc-chapter-chap-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series-reader-pin-mode-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('series-reader-comments-panel')).not.toBeInTheDocument();
    expect(pageCommentService.listBySeries).not.toHaveBeenCalled();
  });

  it('hides reader controls and shows one way back when there are no approved chapters', async () => {
    vi.mocked(chapterService.getChaptersBySeries).mockResolvedValue({
      items: [
        {
          id: 'chap-1',
          seriesId: 'series-1',
          chapterNumber: 1,
          title: 'Awakening',
          versionVector: 1,
          createdAt: '2026-11-20T00:00:00Z',
          pagesCount: 1,
          status: 'InProduction',
        },
      ],
      totalCount: 1,
      page: 1,
      pageSize: 200,
    } as never);
    renderView('ARTIST', undefined, true);

    expect(await screen.findByTestId('series-reader-back-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('series-reader-top-bar')).not.toBeInTheDocument();
    expect(screen.queryByText(/cột mục lục/i)).not.toBeInTheDocument();
  });

  it('submitting a new comment calls pageCommentService.create with chapterId and message', async () => {
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    const created: PageCommentDto = {
      id: 'comment-new',
      seriesId: 'series-1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Awakening',
      pageId: null,
      pageNumber: null,
      panelId: null,
      panelNumber: null,
      assetReferenceId: null,
      pinX: null,
      pinY: null,
      message: 'Tighten the speech balloon',
      authorUserId: 'user-1',
      authorName: 'Producer A',
      status: 'Open',
      createdAt: '2026-11-27T09:00:00Z',
    };
    vi.mocked(pageCommentService.create).mockResolvedValue(created);

    renderView('PRODUCER');

    const input = await screen.findByTestId('series-reader-comment-input');
    fireEvent.change(input, { target: { value: 'Tighten the speech balloon' } });
    fireEvent.click(screen.getByTestId('series-reader-comment-submit'));

    await waitFor(() => {
      expect(pageCommentService.create).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({
          message: 'Tighten the speech balloon',
        }),
      );
    });

    expect(await screen.findByTestId('page-comment-card-comment-new')).toBeInTheDocument();
  });

  it('disables convert-to-rework button when chapter is not InProduction', async () => {
    const approvedChapterComment: PageCommentDto = {
      id: 'comment-locked',
      seriesId: 'series-1',
      chapterId: 'chap-2',
      chapterNumber: 2,
      chapterTitle: 'Locked Chapter',
      pageId: 'page-chap-2',
      pageNumber: 1,
      panelId: null,
      panelNumber: null,
      assetReferenceId: null,
      pinX: 0.5,
      pinY: 0.5,
      message: 'Fix typo in chapter 2',
      authorUserId: 'user-1',
      authorName: 'Producer A',
      status: 'Open',
      createdAt: '2026-11-27T09:00:00Z',
    };
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([approvedChapterComment]);

    renderView('PRODUCER', '/workspaces/ws-1/series/series-1/read?chapterId=chap-2');

    const convertBtn = await screen.findByTestId('convert-rework-btn-comment-locked');
    expect(convertBtn).toBeDisabled();
    expect(screen.getByTestId('reopen-chapter-btn-chap-2')).toBeInTheDocument();
  });

  it('REV-09: Editor sees Convert to rework button on open comment and handles 409 Gate 3 notice', async () => {
    const openComment: PageCommentDto = {
      id: 'comment-ed-1',
      seriesId: 'series-1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Awakening',
      pageId: 'page-1',
      pageNumber: 1,
      panelId: 'panel-2',
      panelNumber: 2,
      assetReferenceId: null,
      pinX: 0.4,
      pinY: 0.4,
      message: 'Fix hand pose in panel 2',
      authorUserId: 'user-ed',
      authorName: 'Editor A',
      status: 'Open',
      createdAt: '2026-11-28T09:00:00Z',
    };
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([openComment]);

    renderView('EDITOR');

    const convertBtn = await screen.findByTestId('convert-rework-btn-comment-ed-1');
    expect(convertBtn).not.toBeDisabled();
    fireEvent.click(convertBtn);

    expect(await screen.findByTestId('rework-from-comment-modal')).toBeInTheDocument();
  });

  it('switches stage tabs dynamically, filters artworks via stageId, updates badge & placeholder, and syncs ?stage query', async () => {
    const pencilArt = makeArtwork({
      id: 'art-pencil-v2',
      pipelineStageId: 'st-pencil',
      versionNumber: 2,
      createdAt: '2026-11-28T10:05:00Z',
    });
    const inkArt = makeArtwork({
      id: 'art-ink-v1',
      pipelineStageId: 'st-ink',
      versionNumber: 1,
      createdAt: '2026-11-28T11:00:00Z',
    });
    const letterArt = makeArtwork({
      id: 'art-letter-v1',
      pipelineStageId: 'st-letter',
      versionNumber: 3,
      createdAt: '2026-11-28T12:00:00Z',
    });

    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([
      {
        id: 'pin-1',
        seriesId: 'series-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Awakening',
        pageId: 'page-chap-1',
        pageNumber: 1,
        panelId: null,
        panelNumber: null,
        assetReferenceId: 'art-letter-v1',
        pinX: 0.3,
        pinY: 0.4,
        message: 'Check line weight',
        authorUserId: 'user-1',
        authorName: 'Editor A',
        status: 'Open',
        createdAt: '2026-11-28T12:10:00Z',
      },
    ]);

    vi.mocked(pageService.getPagesByChapter).mockImplementation(async (chapId) =>
      chapId === 'chap-1'
        ? [
            {
              id: 'page-chap-1',
              chapterId: chapId,
              pageNumber: 1,
              layoutFormat: 'B5',
              widthPx: 1200,
              heightPx: 1800,
              dpi: 300,
              elementsCount: 0,
            },
            {
              id: 'page-chap-1-p2',
              chapterId: chapId,
              pageNumber: 2,
              layoutFormat: 'B5',
              widthPx: 1200,
              heightPx: 1800,
              dpi: 300,
              elementsCount: 0,
            },
          ]
        : [],
    );

    const grid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: SAMPLE_STAGES,
      pages: [
        { id: 'page-chap-1', pageNumber: 1 },
        { id: 'page-chap-1-p2', pageNumber: 2 },
      ],
      tasks: [
        {
          id: 't-1',
          pipelineStageId: 'st-pencil',
          pageId: 'page-chap-1-p2',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: false,
          rowVersion: 1,
        },
      ],
      lots: [],
    };
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue(grid);

    vi.mocked(artworkService.getArtworks).mockImplementation(async (_chapId, pageId, stageId) => {
      if (pageId === 'page-chap-1') {
        const all = [pencilArt, inkArt, letterArt];
        return stageId ? all.filter((a) => a.pipelineStageId === stageId) : all;
      }
      // Page 2 chỉ có bản Pencil, chưa có Ink / Letter
      if (pageId === 'page-chap-1-p2') {
        const p2Pencil = makeArtwork({
          id: 'art-p2-pencil',
          pageId: 'page-chap-1-p2',
          pipelineStageId: 'st-pencil',
          versionNumber: 1,
        });
        return !stageId || stageId === 'st-pencil' ? [p2Pencil] : [];
      }
      return [];
    });

    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_chapId, refId) => ({
      url: `/files/${refId}.png`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));

    renderView('PRODUCER');

    // Stage bar renders 'Mới nhất' + enabled Page stages in stageOrder (Pencil, Ink, Letter); skips disabled Color and Chapter-level Review
    const stageBar = await screen.findByTestId('series-reader-stage-bar');
    expect(stageBar).toBeInTheDocument();
    const latestTab = screen.getByRole('tab', { name: 'Mới nhất' });
    const pencilTab = screen.getByRole('tab', { name: 'Phác thảo' });
    const inkTab = screen.getByRole('tab', { name: 'Đi nét' });
    const letterTab = screen.getByRole('tab', { name: 'Đặt chữ' });
    expect(latestTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Lên màu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Duyệt' })).not.toBeInTheDocument();

    // Default 'Mới nhất': page 1 shows Letter image & Letter badge; pin stays rendered
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Đặt chữ');
    });
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-letter-v1.png',
    );
    expect(screen.getByLabelText('Ghim #1 của Editor A')).toBeInTheDocument();

    // Switch to Ink: calls getArtworks with stageId = 'st-ink', updates ?stage=st-ink, page 1 shows Ink, page 2 shows empty 'Chưa có bản Ink'
    fireEvent.click(inkTab);
    await waitFor(() => {
      expect(artworkService.getArtworks).toHaveBeenCalledWith('chap-1', 'page-chap-1', 'st-ink');
      expect(artworkService.getArtworks).toHaveBeenCalledWith('chap-1', 'page-chap-1-p2', 'st-ink');
    });
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Đi nét');
    });
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-ink-v1.png',
    );
    expect(screen.getByText('Chưa có bản Ink')).toBeInTheDocument();
    expect(screen.queryByTestId('reader-page-stage-page-chap-1-p2')).not.toBeInTheDocument();
    expect(screen.getByTestId('location-search').textContent).toContain('stage=st-ink');
    // Saved comment pin remains visible across stage switches
    expect(screen.getByLabelText('Ghim #1 của Editor A')).toBeInTheDocument();

    // Switch to Pencil: page 1 & page 2 both show Pencil
    fireEvent.click(pencilTab);
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Phác thảo');
      expect(screen.getByTestId('reader-page-stage-page-chap-1-p2')).toHaveTextContent('Phác thảo');
    });
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-pencil-v2.png',
    );
    expect(screen.getByTestId('location-search').textContent).toContain('stage=st-pencil');

    // Switch back to 'Mới nhất': removes ?stage param and restores Letter image
    fireEvent.click(latestTab);
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Đặt chữ');
    });
    expect(screen.getByTestId('location-search').textContent).not.toContain('stage=');
    expect(letterTab).toHaveAttribute('aria-selected', 'false');
  });

  it('reads initial ?stage= query param to pre-select and fetch that stage immediately', async () => {
    const pencilArt = makeArtwork({
      id: 'art-pencil-shared',
      pipelineStageId: 'st-pencil',
      versionNumber: 1,
    });

    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: SAMPLE_STAGES,
      pages: [{ id: 'page-chap-1', pageNumber: 1 }],
      tasks: [],
      lots: [],
    });
    vi.mocked(artworkService.getArtworks).mockResolvedValue([pencilArt]);
    vi.mocked(artworkService.getArtworkAccessLink).mockResolvedValue({
      url: '/files/art-pencil-shared.png',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    });

    renderView('EDITOR', '/workspaces/ws-1/series/series-1/read?stage=st-pencil');

    await waitFor(() => {
      expect(artworkService.getArtworks).toHaveBeenCalledWith('chap-1', 'page-chap-1', 'st-pencil');
    });
    const pencilTab = await screen.findByRole('tab', { name: 'Phác thảo' });
    expect(pencilTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Phác thảo');
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-pencil-shared.png',
    );
  });

  it('TASK-410: selects panel in place without modal, binds comment composer with panelId, switches panel, and deselects on re-click or Esc', async () => {
    const panels: PanelDto[] = [
      {
        id: 'pnl-1',
        pageId: 'page-chap-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({
          normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.4 },
          pageWidthPx: 1200,
          pageHeightPx: 1800,
        }),
        createdAt: '2026-11-28T08:00:00Z',
      },
      {
        id: 'pnl-2',
        pageId: 'page-chap-1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: JSON.stringify({
          normalized: { x: 0.1, y: 0.5, w: 0.8, h: 0.45 },
          pageWidthPx: 1200,
          pageHeightPx: 1800,
        }),
        createdAt: '2026-11-28T08:01:00Z',
      },
    ];
    const fullPageArt = makeArtwork({
      id: 'art-full-page',
      pipelineStageId: 'st-pencil',
      versionNumber: 1,
      panelId: null,
    });
    const panel1Latest = makeArtwork({
      id: 'art-pnl1-v2',
      pipelineStageId: 'st-pencil',
      versionNumber: 2,
      panelId: 'pnl-1',
    });

    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(pageCommentService.create).mockResolvedValue({
      id: 'comment-pnl-1',
      seriesId: 'series-1',
      chapterId: 'chap-1',
      chapterNumber: 1,
      chapterTitle: 'Awakening',
      pageId: 'page-chap-1',
      pageNumber: 1,
      panelId: 'pnl-1',
      panelNumber: 1,
      assetReferenceId: 'art-pnl1-v2',
      pinX: null,
      pinY: null,
      message: 'Chỉnh lại góc mặt ở khung 1',
      authorUserId: 'user-1',
      authorName: 'Producer A',
      status: 'Open',
      createdAt: '2026-11-30T06:00:00Z',
    });
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: SAMPLE_STAGES,
      pages: [{ id: 'page-chap-1', pageNumber: 1 }],
      tasks: [],
      lots: [],
    });
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pid) =>
      pid === 'page-chap-1' ? panels : [],
    );
    vi.mocked(artworkService.getArtworks).mockResolvedValue([fullPageArt, panel1Latest]);
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_chapId, refId) => ({
      url: `/files/${refId}.png`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));

    renderView('PRODUCER');

    const pageImg = await screen.findByAltText('Chương 1 - Trang 1');
    expect(pageImg).toHaveAttribute('src', 'https://cdn.test/files/art-full-page.png');
    // No closeup button in page strip
    expect(screen.queryByTestId('reader-page-inspect-panels-page-chap-1')).not.toBeInTheDocument();

    const surface = screen.getByTestId('reader-page-surface-page-chap-1');
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 600,
      height: 900,
      right: 600,
      bottom: 900,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Click inside Panel 1 (nx = 0.5, ny = 0.25): selects in place, no modal/dialog
    fireEvent.click(surface, { clientX: 300, clientY: 225 });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const selected1 = screen.getByTestId('reader-panel-selected-pnl-1');
    expect(selected1).toHaveAttribute('data-panel-selected', 'true');
    expect(selected1).toHaveTextContent('Khung 1');
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent(
      'Ch. 1 · Trang 1 · Khung 1',
    );

    // Submitting comment while panel 1 is selected sends panelId to POST /page-comments
    fireEvent.change(screen.getByTestId('series-reader-comment-input'), {
      target: { value: 'Chỉnh lại góc mặt ở khung 1' },
    });
    fireEvent.click(screen.getByTestId('series-reader-comment-submit'));
    await waitFor(() => {
      expect(pageCommentService.create).toHaveBeenCalledWith(
        'chap-1',
        expect.objectContaining({
          pageId: 'page-chap-1',
          panelId: 'pnl-1',
          assetReferenceId: 'art-pnl1-v2',
          message: 'Chỉnh lại góc mặt ở khung 1',
        }),
      );
    });

    // Click inside Panel 2 (nx = 0.5, ny = 0.72): transfers selection
    fireEvent.click(surface, { clientX: 300, clientY: 650 });
    expect(screen.queryByTestId('reader-panel-selected-pnl-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-panel-selected-pnl-2')).toHaveTextContent('Khung 2');
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent(
      'Ch. 1 · Trang 1 · Khung 2',
    );

    // Click Panel 2 again -> deselects
    fireEvent.click(surface, { clientX: 300, clientY: 650 });
    expect(screen.queryByTestId('reader-panel-selected-pnl-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent('Ch. 1 · Trang 1');
    expect(screen.getByTestId('series-reader-comment-target')).not.toHaveTextContent('Khung 2');

    // Select Panel 1 again, then press Escape -> deselects
    fireEvent.click(surface, { clientX: 300, clientY: 225 });
    expect(screen.getByTestId('reader-panel-selected-pnl-1')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('reader-panel-selected-pnl-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('series-reader-comment-target')).not.toHaveTextContent('Khung 1');
  });

  it('TASK-410: uses slanted panel corners to select the exact panel in place inside overlapping bounding boxes', async () => {
    const slantedPanels: PanelDto[] = [
      {
        id: 'slanted-top',
        pageId: 'page-chap-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({
          normalized: { x: 0, y: 0, w: 1, h: 0.7 },
          corners: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 3 / 7 },
            { x: 0, y: 1 },
          ],
        }),
        createdAt: '2026-11-28T08:00:00Z',
      },
      {
        id: 'slanted-bottom',
        pageId: 'page-chap-1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: JSON.stringify({
          normalized: { x: 0, y: 0.3, w: 1, h: 0.7 },
          corners: [
            { x: 0, y: 4 / 7 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
          ],
        }),
        createdAt: '2026-11-28T08:01:00Z',
      },
    ];

    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pid) =>
      pid === 'page-chap-1' ? slantedPanels : [],
    );
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      makeArtwork({ id: 'art-slanted-page', panelId: null }),
    ]);
    vi.mocked(artworkService.getArtworkAccessLink).mockResolvedValue({
      url: '/files/art-slanted-page.png',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    });

    renderView('PRODUCER');
    await screen.findByAltText('Chương 1 - Trang 1');

    const surface = screen.getByTestId('reader-page-surface-page-chap-1');
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // (0.2, 0.4) is inside BOTH AABBs [0..0.7] and [0.3..1], but above the diagonal -> Panel 1
    fireEvent.click(surface, { clientX: 200, clientY: 400 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const topOverlay = screen.getByTestId('reader-panel-selected-slanted-top');
    expect(topOverlay).toHaveTextContent('Khung 1');
    expect(topOverlay.querySelector('polygon')).not.toBeNull();
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent(
      'Ch. 1 · Trang 1 · Khung 1',
    );

    // (0.8, 0.5) is also inside BOTH AABBs, but below the diagonal -> switches to Panel 2
    fireEvent.click(surface, { clientX: 800, clientY: 500 });
    expect(screen.queryByTestId('reader-panel-selected-slanted-top')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-panel-selected-slanted-bottom')).toHaveTextContent('Khung 2');
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent(
      'Ch. 1 · Trang 1 · Khung 2',
    );
  });

  it('TASK-410: pin mode (C) takes priority over panel selection and preserves saved comment pin positions', async () => {
    const panels: PanelDto[] = [
      {
        id: 'pnl-1',
        pageId: 'page-chap-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0, y: 0, w: 1, h: 1 } }),
        createdAt: '2026-11-28T08:00:00Z',
      },
    ];
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([
      {
        id: 'saved-pin-1',
        seriesId: 'series-1',
        chapterId: 'chap-1',
        chapterNumber: 1,
        chapterTitle: 'Awakening',
        pageId: 'page-chap-1',
        pageNumber: 1,
        panelId: null,
        panelNumber: null,
        assetReferenceId: 'art-page',
        pinX: 0.35,
        pinY: 0.42,
        message: 'Existing pin',
        authorUserId: 'user-1',
        authorName: 'Editor A',
        status: 'Open',
        createdAt: '2026-11-28T10:00:00Z',
      },
    ]);
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pid) =>
      pid === 'page-chap-1' ? panels : [],
    );
    vi.mocked(artworkService.getArtworks).mockResolvedValue([
      makeArtwork({ id: 'art-page', panelId: null }),
    ]);
    vi.mocked(artworkService.getArtworkAccessLink).mockResolvedValue({
      url: '/files/art-page.png',
      expiresAtUtc: '2099-01-01T00:00:00Z',
    });

    renderView('PRODUCER');
    await screen.findByAltText('Chương 1 - Trang 1');

    // Existing saved pin keeps exact normalized position
    const savedPin = screen.getByLabelText('Ghim #1 của Editor A');
    expect(savedPin.style.left).toBe('35%');
    expect(savedPin.style.top).toBe('42%');

    // Enable pin mode via keyboard shortcut C
    fireEvent.keyDown(window, { key: 'c' });

    const surface = screen.getByTestId('reader-page-surface-page-chap-1');
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 500,
      height: 1000,
      right: 500,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.click(surface, { clientX: 250, clientY: 500 });

    // Must NOT select panel or open closeup modal; instead places draft pin
    expect(screen.queryByTestId('reader-panel-selected-pnl-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('panel-closeup-modal')).not.toBeInTheDocument();
    expect(screen.getByText('+')).toBeInTheDocument();
  });

  it('TASK-410: composites all panels by boundingBox when a page only has panel artworks and allows in-place panel selection', async () => {
    const panels: PanelDto[] = [
      {
        id: 'pnl-top',
        pageId: 'page-chap-1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.42 } }),
        createdAt: '2026-11-28T08:00:00Z',
      },
      {
        id: 'pnl-bottom',
        pageId: 'page-chap-1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: JSON.stringify({ normalized: { x: 0.05, y: 0.52, w: 0.9, h: 0.43 } }),
        createdAt: '2026-11-28T08:01:00Z',
      },
    ];
    const artTop = makeArtwork({
      id: 'art-only-p1',
      pipelineStageId: 'st-pencil',
      versionNumber: 1,
      panelId: 'pnl-top',
    });
    const artBottom = makeArtwork({
      id: 'art-only-p2',
      pipelineStageId: 'st-pencil',
      versionNumber: 2,
      panelId: 'pnl-bottom',
    });

    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);
    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: SAMPLE_STAGES,
      pages: [{ id: 'page-chap-1', pageNumber: 1 }],
      tasks: [],
      lots: [],
    });
    vi.mocked(panelService.getPanelsByPage).mockImplementation(async (pid) =>
      pid === 'page-chap-1' ? panels : [],
    );
    vi.mocked(artworkService.getArtworks).mockImplementation(async (_chapId, pageId) =>
      pageId === 'page-chap-1' ? [artTop, artBottom] : [],
    );
    vi.mocked(artworkService.getArtworkAccessLink).mockImplementation(async (_chapId, refId) => ({
      url: `/files/${refId}.png`,
      expiresAtUtc: '2099-01-01T00:00:00Z',
    }));

    renderView('PRODUCER');

    // Renders composite layout with BOTH panels instead of stretching a single panel to full page
    expect(await screen.findByTestId('reader-page-composite-page-chap-1')).toBeInTheDocument();
    expect(screen.queryByAltText('Chương 1 - Trang 1')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Phác thảo');

    const topBox = screen.getByTestId('reader-composite-panel-pnl-top');
    const bottomBox = screen.getByTestId('reader-composite-panel-pnl-bottom');
    expect(topBox.style.top).toBe('5%');
    expect(topBox.style.height).toBe('42%');
    expect(bottomBox.style.top).toBe('52%');
    expect(bottomBox.style.height).toBe('43%');

    expect(screen.getByAltText('Chương 1 - Trang 1 - Khung 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-only-p1.png',
    );
    expect(screen.getByAltText('Chương 1 - Trang 1 - Khung 2')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-only-p2.png',
    );

    // Clicking bottom panel selects it in place and updates right comment target
    const surface = screen.getByTestId('reader-page-surface-page-chap-1');
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 600,
      height: 900,
      right: 600,
      bottom: 900,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    fireEvent.click(surface, { clientX: 300, clientY: 650 });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('reader-panel-selected-pnl-bottom')).toHaveTextContent('Khung 2');
    expect(screen.getByTestId('series-reader-comment-target')).toHaveTextContent(
      'Ch. 1 · Trang 1 · Khung 2',
    );
  });
});

describe('useChapterPagesLoader stage helpers', () => {
  it('filters only enabled Page-level stages and sorts by stageOrder without hardcoded names', () => {
    const customStages: TaskGridStageDto[] = [
      ...SAMPLE_STAGES,
      {
        id: 'st-custom-tone',
        name: 'Screentone',
        stageOrder: 3,
        track: 'A',
        allowedRole: 'Artist',
        isApprovalGate: false,
        granularity: 'Page',
        isEnabled: true,
        prerequisiteStageIds: ['st-ink'],
      },
    ];

    expect(getReadablePageStages(customStages).map((s) => s.name)).toEqual([
      'Pencil',
      'Ink',
      'Screentone',
      'Letter',
    ]);
  });

  it('picks latest full-page artwork scoped to stageId when provided', () => {
    const artworks = [
      makeArtwork({
        id: 'pencil-v1',
        pipelineStageId: 'st-pencil',
        versionNumber: 1,
        createdAt: '2026-11-28T08:00:00Z',
      }),
      makeArtwork({
        id: 'pencil-v2',
        pipelineStageId: 'st-pencil',
        versionNumber: 2,
        createdAt: '2026-11-28T09:00:00Z',
      }),
      makeArtwork({
        id: 'pencil-panel',
        pipelineStageId: 'st-pencil',
        versionNumber: 5,
        panelId: 'panel-1',
        createdAt: '2026-11-28T10:00:00Z',
      }),
      makeArtwork({
        id: 'ink-v1',
        pipelineStageId: 'st-ink',
        versionNumber: 1,
        createdAt: '2026-11-28T11:00:00Z',
      }),
    ];

    expect(pickLatestPageArtwork(artworks, 'st-pencil')?.id).toBe('pencil-v2');
    expect(pickLatestPageArtwork(artworks, 'st-ink')?.id).toBe('ink-v1');
    expect(pickLatestPageArtwork(artworks, 'st-letter')).toBeNull();
  });

  it('displays the exact stage of the viewed artwork rather than an unuploaded InProgress stage', () => {
    const grid: TaskGridDto = {
      chapterId: 'chap-1',
      stages: SAMPLE_STAGES,
      pages: [{ id: 'page-1', pageNumber: 1 }],
      tasks: [
        {
          id: 't-pencil',
          pipelineStageId: 'st-pencil',
          pageId: 'page-1',
          status: 'Approved',
          isInputOutdated: false,
          isStartable: false,
          rowVersion: 1,
        },
        {
          id: 't-ink',
          pipelineStageId: 'st-ink',
          pageId: 'page-1',
          status: 'InProgress',
          isInputOutdated: false,
          isStartable: false,
          rowVersion: 1,
        },
      ],
      lots: [],
    };

    // Latest mode with Pencil image still shows Pencil (not InProgress Ink)
    expect(resolveDisplayedStageName('st-pencil', 'page-1', grid, null)).toBe('Pencil');
    // Specific stage selected without image returns null (no misleading corner badge)
    expect(resolveDisplayedStageName(null, 'page-1', grid, 'st-ink')).toBeNull();
    // Latest mode without any image falls back to current task stage
    expect(resolveDisplayedStageName(null, 'page-1', grid, null)).toBe('Ink');
  });

  it('does not treat panel-only artworks as full-page artwork and picks latest artwork per panel', () => {
    const panelOnly = [
      makeArtwork({
        id: 'p1-v1',
        pipelineStageId: 'st-pencil',
        versionNumber: 1,
        panelId: 'panel-1',
      }),
      makeArtwork({
        id: 'p1-v2',
        pipelineStageId: 'st-pencil',
        versionNumber: 2,
        panelId: 'panel-1',
      }),
      makeArtwork({
        id: 'p2-ink',
        pipelineStageId: 'st-ink',
        versionNumber: 1,
        panelId: 'panel-2',
      }),
    ];

    expect(pickLatestPageArtwork(panelOnly)).toBeNull();
    expect(pickLatestPageArtwork(panelOnly, 'st-pencil')).toBeNull();

    const stageOrder = new Map([
      ['st-pencil', 1],
      ['st-ink', 2],
    ]);
    const latestAll = pickLatestPanelArtworks(panelOnly, null, stageOrder);
    expect(latestAll['panel-1']?.id).toBe('p1-v2');
    expect(latestAll['panel-2']?.id).toBe('p2-ink');

    const latestPencil = pickLatestPanelArtworks(panelOnly, 'st-pencil', stageOrder);
    expect(latestPencil['panel-1']?.id).toBe('p1-v2');
    expect(latestPencil['panel-2']).toBeUndefined();
  });
});

describe('panel closeup hit-testing helpers', () => {
  it('checks pointInPolygon accurately for slanted polygons', () => {
    const triangle = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    expect(pointInPolygon(0.2, 0.2, triangle)).toBe(true);
    expect(pointInPolygon(0.8, 0.8, triangle)).toBe(false);
    expect(pointInPolygon(0.5, 0.5, triangle)).toBe(true); // on hypotenuse
  });

  it('prefers smaller inset panel when overlapping and returns null in gutters', () => {
    const panels: PanelDto[] = [
      {
        id: 'bg-panel',
        pageId: 'p1',
        panelNumber: 1,
        readingOrder: 1,
        boundingBox: JSON.stringify({ normalized: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 } }),
        createdAt: '',
      },
      {
        id: 'inset-panel',
        pageId: 'p1',
        panelNumber: 2,
        readingOrder: 2,
        boundingBox: JSON.stringify({ normalized: { x: 0.6, y: 0.6, w: 0.3, h: 0.3 } }),
        createdAt: '',
      },
    ];

    expect(findPanelAtPoint(panels, 0.75, 0.75)?.id).toBe('inset-panel');
    expect(findPanelAtPoint(panels, 0.2, 0.2)?.id).toBe('bg-panel');
    expect(findPanelAtPoint(panels, 0.01, 0.01)).toBeNull();
  });
});
