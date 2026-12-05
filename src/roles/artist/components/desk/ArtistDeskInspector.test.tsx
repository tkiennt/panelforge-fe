// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { aiImageDraftsService } from '@/services/aiImageDrafts.service';
import { ArtistDeskInspector } from './ArtistDeskInspector';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ src, alt }: { src: string; alt: string }) => (
    <img src={src} alt={alt} data-testid='mock-auth-img' />
  ),
}));

const panels: PanelDto[] = [
  {
    id: 'pan-1',
    pageId: 'pg-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{"x":0,"y":0,"w":1,"h":0.5}',
    sceneId: 'sc-1',
    createdAt: '',
  },
  {
    id: 'pan-2',
    pageId: 'pg-1',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{"x":0,"y":0.5,"w":1,"h":0.5}',
    sceneId: 'sc-1',
    createdAt: '',
  },
];

const stageArtworks: AssetReferenceDto[] = [
  {
    id: 'art-1',
    assetId: 'a-1',
    chapterId: 'ch-1',
    pageId: 'pg-1',
    panelId: 'pan-2',
    pipelineStageId: 'stg-1',
    fileName: 'panel2-v1.png',
    contentType: 'image/png',
    sizeBytes: 1000,
    sha256: 'sha1',
    reused: false,
    versionNumber: 1,
    uploadedByUserId: 'u-1',
    createdAt: '2026-12-04T08:00:00Z',
  },
];

const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
};

describe('ArtistDeskInspector (TASK-429)', () => {
  beforeEach(() => {
    mockMatchMedia(false);
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const baseProps = {
    isDrawerOpen: false,
    onCloseDrawer: vi.fn(),
    pageNumber: 1,
    selectedPanelId: null as string | null,
    selectedPanelNumber: null as number | null,
    onSelectPanel: vi.fn(),
    panels,
    artworks: {},
    canEditArtwork: true,
    canSaveLayout: false,
    isSavingLayout: false,
    saveLayoutLabel: 'Lưu bố cục',
    onPreviewArtwork: vi.fn(),
    onRemoveArtwork: vi.fn(),
    onSaveLayout: vi.fn(),
    chapterId: 'ch-1',
    stageArtworks,
    isApprovedCell: false,
    onRestoredVersion: vi.fn(),
    onVersionToast: vi.fn(),
    aiPanel: null as PanelDto | null,
    canUsePanelAi: true,
    seriesId: 'ser-1',
    chapterVersion: 1,
    readingDirection: 'RightToLeft' as const,
    aiNameById: {},
    aiImageLevel: 'DraftPerStep' as const,
    currentStageId: 'stg-1',
    currentStageName: 'Pencil',
    currentStageTool: 'TextToImage' as const,
    onReloadArtworks: vi.fn(),
    visualDeviations: [],
    selectedPanelForVisionCheck: null,
    selfCheckLoading: false,
    selfCheckResult: null,
    selfCheckError: null,
    onSelfCheckPanel: vi.fn(),
  };

  it('shows Khung and Vision tabs when no panel is selected', () => {
    render(<ArtistDeskInspector {...baseProps} />);
    expect(screen.getByTestId('artist-desk-inspector')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-tab-panels')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-tab-vision')).toBeInTheDocument();
    expect(screen.queryByTestId('inspector-panel-breadcrumb')).not.toBeInTheDocument();
    expect(screen.getByTestId('split-panel-strip')).toBeInTheDocument();
  });

  it('shows breadcrumb, back-to-page button, unified Versions tab, and single-column AI tab with Popover menu when panel is selected', async () => {
    const onSelectPanel = vi.fn();
    render(
      <ArtistDeskInspector
        {...baseProps}
        selectedPanelId='pan-2'
        selectedPanelNumber={2}
        aiPanel={panels[1]}
        onSelectPanel={onSelectPanel}
      />,
    );

    expect(screen.getByTestId('inspector-panel-breadcrumb')).toHaveTextContent('Trang 1 › Khung 2');
    expect(screen.getByTestId('inspector-tab-versions')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-tab-ai')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-tab-vision')).toBeInTheDocument();

    // Default panel tab shows unified vertical ArtworkVersionStrip
    expect(screen.getByTestId('artwork-version-strip')).toBeInTheDocument();
    expect(screen.getByTestId('artwork-version-item-art-1')).toBeInTheDocument();

    // Switch to AI tab: single column (no duplicate manual-versions-column), Popover More menu, collapsible Options
    fireEvent.click(screen.getByTestId('inspector-tab-ai'));
    expect(await screen.findByTestId('ai-generate-draft-btn')).toBeInTheDocument();
    expect(screen.getByTestId('ai-more-actions-btn')).toBeInTheDocument();
    expect(screen.getByTestId('ai-more-actions-menu')).toHaveAttribute('popover', 'auto');
    expect(screen.getByTestId('ai-options-disclosure')).toBeInTheDocument();
    expect(screen.queryByTestId('manual-versions-column')).not.toBeInTheDocument();

    // Clicking "Về cả trang" calls onSelectPanel(null)
    fireEvent.click(screen.getByTestId('inspector-back-to-page-btn'));
    expect(onSelectPanel).toHaveBeenCalledWith(null);
  });

  it('renders Inspector inside shared Drawer when viewport is narrower than 1280px', () => {
    mockMatchMedia(true);
    render(<ArtistDeskInspector {...baseProps} isDrawerOpen={true} />);
    expect(screen.queryByTestId('artist-desk-inspector')).not.toBeInTheDocument();
    expect(screen.getByTestId('artist-desk-inspector-drawer')).toBeInTheDocument();
  });
});
