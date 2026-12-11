// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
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
    createdAt: '',
  },
  {
    id: 'pan-2',
    pageId: 'pg-1',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{"x":0,"y":0.5,"w":1,"h":0.5}',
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
    currentStageId: 'stg-1',
    currentStageName: 'Pencil',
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

  it('shows breadcrumb, back-to-page button, Versions, and Vision when a panel is selected', () => {
    const onSelectPanel = vi.fn();
    render(
      <ArtistDeskInspector
        {...baseProps}
        selectedPanelId='pan-2'
        selectedPanelNumber={2}
        onSelectPanel={onSelectPanel}
      />,
    );

    expect(screen.getByTestId('inspector-panel-breadcrumb')).toHaveTextContent('Trang 1 › Khung 2');
    expect(screen.getByTestId('inspector-tab-versions')).toBeInTheDocument();
    expect(screen.queryByTestId('inspector-tab-ai')).not.toBeInTheDocument();
    expect(screen.getByTestId('inspector-tab-vision')).toBeInTheDocument();

    // Default panel tab shows unified vertical ArtworkVersionStrip
    expect(screen.getByTestId('artwork-version-strip')).toBeInTheDocument();
    // Chỉ một bản: không có chip chọn bản, số bản và thời gian nằm trên một dòng.
    expect(screen.queryByTestId('artwork-version-item-art-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('artwork-version-detail')).toHaveTextContent('v1 ·');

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
