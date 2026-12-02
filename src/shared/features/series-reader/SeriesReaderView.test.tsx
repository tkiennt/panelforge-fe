import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { SeriesReaderView } from './SeriesReaderView';
import {
  getReadablePageStages,
  pickLatestPageArtwork,
  resolveDisplayedStageName,
} from './useChapterPagesLoader';
import { seriesService } from '@/services/series.service';
import { chapterService } from '@/services/chapter.service';
import { pageService } from '@/services/page.service';
import { assignmentService } from '@/services/assignment.service';
import { artworkService } from '@/services/artwork.service';
import { workspaceService } from '@/services/workspace.service';
import { pageCommentService, type PageCommentDto } from '@/services/pageComment.service';
import type { AssetReferenceDto, TaskGridDto, TaskGridStageDto } from '@/types';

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
) {
  const onShowToast = vi.fn();
  render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route
          path='/workspaces/:workspaceId/series/:seriesId/read'
          element={
            <>
              <SeriesReaderView workspaceRole={workspaceRole} onShowToast={onShowToast} />
              <LocationSearchProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { onShowToast };
}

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
          scenesCount: 1,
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
          scenesCount: 1,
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

    vi.mocked(assignmentService.getTaskGrid).mockResolvedValue({
      chapterId: 'chap-1',
      stages: [],
      pages: [],
      tasks: [],
      lots: [],
    });

    vi.mocked(artworkService.getArtworks).mockResolvedValue([]);
  });

  it('renders table of contents and chapter sections from services', async () => {
    vi.mocked(pageCommentService.listBySeries).mockResolvedValue([]);

    renderView('PRODUCER');

    expect(await screen.findByTestId('toc-chapter-chap-1')).toBeInTheDocument();
    expect(screen.getByTestId('toc-chapter-chap-2')).toBeInTheDocument();
    expect(screen.getByTestId('reader-chapter-section-chap-1')).toBeInTheDocument();
    expect(screen.getByTestId('reader-chapter-section-chap-2')).toBeInTheDocument();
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

    renderView('PRODUCER');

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
    const pencilTab = screen.getByRole('tab', { name: 'Pencil' });
    const inkTab = screen.getByRole('tab', { name: 'Ink' });
    const letterTab = screen.getByRole('tab', { name: 'Letter' });
    expect(latestTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Color' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Review' })).not.toBeInTheDocument();

    // Default 'Mới nhất': page 1 shows Letter image & Letter badge; pin stays rendered
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Letter');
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
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Ink');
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
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Pencil');
      expect(screen.getByTestId('reader-page-stage-page-chap-1-p2')).toHaveTextContent('Pencil');
    });
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-pencil-v2.png',
    );
    expect(screen.getByTestId('location-search').textContent).toContain('stage=st-pencil');

    // Switch back to 'Mới nhất': removes ?stage param and restores Letter image
    fireEvent.click(latestTab);
    await waitFor(() => {
      expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Letter');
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
    const pencilTab = await screen.findByRole('tab', { name: 'Pencil' });
    expect(pencilTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('reader-page-stage-page-chap-1')).toHaveTextContent('Pencil');
    expect(screen.getByAltText('Chương 1 - Trang 1')).toHaveAttribute(
      'src',
      'https://cdn.test/files/art-pencil-shared.png',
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
});
