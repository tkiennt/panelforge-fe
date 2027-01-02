import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render as rtlRender, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useSearchParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SeriesBibleView } from './SeriesBibleView';
import { bibleService } from '@/services/bible.service';
import { seriesService } from '@/services/series.service';
import { aiAgentsService, AiApiError } from '@/services/aiAgents.service';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';

const renderWithQuery = (children: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const QueryRouterWrapper = ({ children }: { children: React.ReactNode }) =>
  renderWithQuery(<MemoryRouter>{children}</MemoryRouter>);

const render = (ui: React.ReactElement, options?: any) =>
  rtlRender(ui, { wrapper: QueryRouterWrapper, ...options });

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
    createBibleEntry: vi.fn(),
    defineBibleEntry: vi.fn().mockResolvedValue({}),
    createRevision: vi.fn(),
    getRevisions: vi.fn(),
    confirmRevision: vi.fn().mockResolvedValue({}),
    uploadReferenceImage: vi.fn(),
    getBibleDesignQueue: vi.fn().mockResolvedValue([]),
    submitConceptArt: vi.fn().mockResolvedValue({}),
    requestReworkRevision: vi.fn().mockResolvedValue({}),
    addRevision: vi.fn().mockResolvedValue({}),
    createVariant: vi.fn().mockResolvedValue({}),
    endorseRevision: vi.fn().mockResolvedValue({}),
    updateEntryAliases: vi.fn().mockResolvedValue({}),
    getEntryHistory: vi.fn().mockResolvedValue([]),
    getEntryUsages: vi.fn().mockResolvedValue([]),
    setBibleEntryCrowd: vi.fn().mockResolvedValue({}),
    getGlossary: vi.fn().mockResolvedValue([]),
    upsertGlossaryTerm: vi.fn().mockResolvedValue({}),
    deleteGlossaryTerm: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/services/series.service', () => ({
  seriesService: {
    getSeriesList: vi.fn(),
  },
}));

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt, className, src }: any) => (
    <img alt={alt} className={className} src={src} data-testid='auth-image' />
  ),
}));

describe('SeriesBibleView UX/UI improvements', () => {
  const mockSeries = {
    id: 'series-123',
    title: 'Võ Thần Ký',
    description: 'Truyện hành động võ hiệp',
  };

  const mockEntries = [
    {
      id: 'entry-chr-1',
      seriesBibleId: 'bible-1',
      category: 'Character',
      code: 'CHR-01',
      name: 'Tần Mục',
      subtitle: 'Tàn Lão Thôn Thiếu Chủ',
      description: 'Nhân vật chính, xuất thân Đại Khư tàn lão thôn.',
      detailsJson: '{}',
      referenceImageUrl: 'https://cdn.example.com/tanmuc.png',
      priority: 1,
      strictCheck: true,
      isActive: true,
      createdAt: '2026-10-15T00:00:00Z',
      effectiveRevision: {
        id: 'rev-1',
        bibleEntryId: 'entry-chr-1',
        versionNumber: 1,
        summary: 'Bản gốc',
        snapshotJson: '{}',
        contentHash: 'hash-1',
        variantLabel: 'Mặc định',
        isInitialVersion: true,
        createdAt: '2026-10-15T00:00:00Z',
        reviewStatus: 'CanonLocked',
        lockedAt: '2026-10-15T00:00:00Z',
      },
    },
    {
      id: 'entry-loc-1',
      seriesBibleId: 'bible-1',
      category: 'Location',
      code: 'LOC-01',
      name: 'Tàn Lão Thôn',
      subtitle: 'Đại Khư',
      description: 'Ngôi làng bí ẩn ở trung tâm Đại Khư.',
      detailsJson: '{}',
      referenceImageUrl: null, // No image -> compact header test
      priority: 1,
      strictCheck: false,
      isActive: true,
      createdAt: '2026-10-15T00:00:00Z',
      effectiveRevision: {
        id: 'rev-2',
        bibleEntryId: 'entry-loc-1',
        versionNumber: 1,
        summary: 'Bản gốc',
        snapshotJson: '{}',
        contentHash: 'hash-2',
        variantLabel: 'Mặc định',
        isInitialVersion: true,
        createdAt: '2026-10-15T00:00:00Z',
        reviewStatus: 'Draft',
      },
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'WRITER', isOwner: false }),
    );

    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: mockEntries,
    });
    (seriesService.getSeriesList as any).mockResolvedValue([mockSeries]);
    // Một số test gán đè getBibleDesignQueue; reset để hàng chờ không rò sang test sau.
    (bibleService as any).getBibleDesignQueue = vi.fn().mockResolvedValue([]);
  });

  it('opens the Editor workbench for the requested entry even when it is outside the overview filter', async () => {
    rtlRender(
      renderWithQuery(
        <MemoryRouter
          initialEntries={['/bible?workbench=entry-loc-1&revisionId=rev-2&tab=characters']}
        >
          <SeriesBibleView
            activeProject={mockSeries as any}
            workspaceRole='EDITOR'
            onShowToast={vi.fn()}
          />
        </MemoryRouter>,
      ),
    );

    // Tên ở tiêu đề, ô tóm tắt chỉ ghi mô tả (TASK-483).
    const deck = await screen.findByTestId('bible-control-deck');
    expect(
      within(deck).getByRole('heading', { level: 2, name: 'Tàn Lão Thôn' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Tần Mục' })).not.toBeInTheDocument();
    const summary = screen.getByTestId('bible-entry-summary');
    expect(summary).toHaveTextContent('Ngôi làng bí ẩn ở trung tâm Đại Khư.');
    expect(summary).not.toHaveTextContent('Tần Mục');
    await waitFor(() =>
      expect(bibleService.getEntryHistory).toHaveBeenCalledWith('series-123', 'entry-loc-1'),
    );
  });

  it('renders hero header with series name, KPI tiles, category sidebar and count badge', async () => {
    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    expect(screen.getByText('Kho Canon')).toBeDefined();
    expect(screen.getByTestId('bible-sidebar')).toBeDefined();
    expect(screen.getByRole('heading', { level: 1, name: 'Series Bible' })).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText('2 mục tri thức')).toBeDefined();
    });

    expect(screen.getByText('Tạo mục nháp')).toBeDefined();
  });

  it('updates search placeholder dynamically when switching tabs', async () => {
    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0);
    });

    // Default 'all' tab placeholder
    const searchInput = screen.getByPlaceholderText(
      'Tìm tên, mã hoặc mô tả trong Series Bible…',
    ) as HTMLInputElement;
    expect(searchInput).toBeDefined();

    // Click 'Nhân vật' tab
    const charTab = screen.getByTestId('tab-category-characters');
    fireEvent.click(charTab);

    // Placeholder updates for Character tab
    expect(screen.getByPlaceholderText('Tìm tên, mã hoặc mô tả nhân vật…')).toBeDefined();

    // Click 'Địa điểm & Bối cảnh' tab
    const locTab = screen.getByTestId('tab-category-locations');
    fireEvent.click(locTab);

    // Placeholder updates for Location tab
    expect(screen.getByPlaceholderText('Tìm tên, mã hoặc mô tả địa điểm…')).toBeDefined();
  });

  it('supports toggling between Grid view and List view', async () => {
    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0);
    });

    const listViewBtn = screen.getByLabelText('Xem dạng danh sách');
    fireEvent.click(listViewBtn);

    // View mode changed to list, local storage updated
    expect(localStorage.getItem('panelforge_bible_view_mode')).toBe('list');

    const gridViewBtn = screen.getByLabelText('Xem dạng lưới');
    fireEvent.click(gridViewBtn);
    expect(localStorage.getItem('panelforge_bible_view_mode')).toBe('grid');
  });

  it('renders compact header when no image is present without huge empty black box', async () => {
    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('bible-card-entry-loc-1')).toBeDefined();
    });

    fireEvent.click(screen.getByTestId('bible-card-entry-loc-1'));
    const deck = await screen.findByTestId('bible-control-deck');
    expect(within(deck).getByRole('heading', { name: 'Tàn Lão Thôn' })).toBeInTheDocument();
    expect(within(deck).getByText('Bối cảnh & Địa điểm')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('bible-artwork-column')).getByText('Chưa có bản vẽ'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('variant-selector')).getByText('Chưa có bản vẽ'),
    ).toBeInTheDocument();
  });

  it('filters by status and clears filter with reset button', async () => {
    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId('bible-card-entry-chr-1')).toBeDefined();
      expect(screen.getByTestId('bible-card-entry-loc-1')).toBeDefined();
    });

    const statusSelect = screen.getByTestId('bible-status-filter') as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: 'CanonLocked' } });

    // Only Canon locked entry (Tần Mục) is visible
    expect(screen.getByTestId('bible-card-entry-chr-1')).toBeDefined();
    expect(screen.queryByTestId('bible-card-entry-loc-1')).toBeNull();

    // Reset filter button appears
    const clearBtn = screen.getByText('Xoá bộ lọc');
    fireEvent.click(clearBtn);

    // Both entries restored
    expect(screen.getByTestId('bible-card-entry-chr-1')).toBeDefined();
    expect(screen.getByTestId('bible-card-entry-loc-1')).toBeDefined();
  });

  it('gives Writer the same compact overview and shared workbench as Artist', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'WRITER', isOwner: false }),
    );

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0);
    });

    // Top button displays "Tạo mục nháp" instead of "Thêm mục mới" or read-only
    expect(screen.getByText('Tạo mục nháp')).toBeDefined();

    expect(screen.getByTestId('writer-bible-overview')).toBeDefined();
    expect(screen.queryByTestId(/add-revision-btn-/i)).toBeNull();

    fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
    expect(await screen.findByTestId('bible-entity-workbench')).toBeDefined();
  });

  it('restricts Artist from creating draft entries (Series Bible only created by Writer)', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST', isOwner: false }),
    );

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0);
    });

    // Shows read-only badge and no draft buttons
    expect(screen.getByTestId('bible-readonly-badge')).toBeDefined();
    expect(screen.queryByTestId('add-bible-entry-btn')).toBeNull();
    const addRevBtns = screen.queryAllByTestId(/add-revision-btn-/i);
    expect(addRevBtns.length).toBe(0);
  });

  it('restricts Producer to redraw requests without draft creation (Q19/Q22)', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'PRODUCER', isOwner: true }),
    );

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0));
    // Producer dùng ProducerBibleLayout riêng, không còn badge chỉ-đọc của màn chung
    expect(screen.getByTestId('producer-bible-view')).toBeDefined();
    expect(screen.queryByTestId('add-bible-entry-btn')).toBeNull();
    expect(screen.queryByTestId(/add-revision-btn-/i)).toBeNull();
  });

  it('restricts Editor to read-only mode without draft buttons (Direction B)', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'EDITOR', isOwner: false }),
    );

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0);
    });

    // Shows read-only badge
    expect(screen.getByTestId('bible-readonly-badge')).toBeDefined();
    expect(screen.queryByTestId('add-bible-entry-btn')).toBeNull();

    // No "+ Bản" buttons on cards
    expect(screen.queryByTestId(/add-revision-btn-/i)).toBeNull();
  });

  it('displays the variant label', async () => {
    const entriesWithVariant = [
      {
        ...mockEntries[0],
        effectiveRevision: {
          ...mockEntries[0].effectiveRevision!,
          stageName: 'Lúc nhỏ',
          age: '12',
        },
      },
    ];

    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: entriesWithVariant,
    });

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText(/Tần Mục/).length).toBeGreaterThan(0);
    });

    // Thẻ hiện nhãn biến thể tạo hình (UIQ-11h)
    const variantLabel = screen.getByTestId('bible-card-variant-entry-chr-1');
    expect(variantLabel).toHaveTextContent('Lúc nhỏ');
    expect(variantLabel).not.toHaveTextContent('12');
    expect(screen.queryByText(/Ch\.1–19/i)).toBeNull();
  });

  it('shows the pending draft version badge on the card and detail', async () => {
    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: [{ ...mockEntries[0], latestDraftVersionNumber: 3 }],
    });

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    const cardBadge = await screen.findByTestId('pending-draft-badge-entry-chr-1');
    expect(cardBadge).toHaveTextContent('Có bản nháp v3');

    fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
    expect(await screen.findByTestId('pending-draft-badge-detail')).toHaveTextContent(
      'Có bản nháp v3',
    );
  });

  it('keeps Artist edits inside the entity workbench', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST', isOwner: false }),
    );

    const entriesWithConcept = [
      {
        ...mockEntries[0],
        effectiveRevision: {
          ...mockEntries[0].effectiveRevision!,
          reviewStatus: 'ConceptSubmitted',
          isLocked: false,
        },
      },
    ];

    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: entriesWithConcept,
    });

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText(/Tần Mục/).length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByTestId('artist-bible-entry-entry-chr-1'));

    await waitFor(() => {
      expect(screen.getByTestId('bible-entity-workbench')).toBeDefined();
    });
    expect(screen.queryByRole('heading', { name: /Nộp lại bản vẽ Concept Art/i })).toBeNull();
  });

  it('does not open the revision modal when Artist resubmits from the workbench', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST', isOwner: false }),
    );

    const entriesWithConcept = [
      {
        ...mockEntries[0],
        effectiveRevision: {
          ...mockEntries[0].effectiveRevision!,
          reviewStatus: 'ConceptSubmitted',
          isLocked: false,
        },
      },
    ];

    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: entriesWithConcept,
    });

    render(
      <ConfirmProvider>
        <SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />
      </ConfirmProvider>,
    );

    fireEvent.click(await screen.findByTestId('artist-bible-entry-entry-chr-1'));
    fireEvent.click(await screen.findByTestId('detail-artist-resubmit-btn'));

    expect(screen.queryByTestId('save-revision-submit-btn')).toBeNull();
  });
  it('creates a new variant with a required label', async () => {
    localStorage.setItem(
      'activeWorkspace',
      JSON.stringify({ id: 'ws-1', currentUserRole: 'WRITER', isOwner: false }),
    );

    (bibleService.getSeriesBible as any).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-123',
      workspaceId: 'ws-1',
      name: 'Series Bible',
      version: 1,
      entries: [{ ...mockEntries[0], age: '20' }],
    });

    (bibleService.getEntryHistory as any).mockResolvedValue([
      {
        id: 'rev-1',
        versionNumber: 1,
        variantLabel: 'Mặc định',
        isLocked: false,
        summary: 'Bản khởi tạo',
        snapshotJson: '{}',
      },
    ]);

    (bibleService.createVariant as any).mockResolvedValue({
      id: 'rev-2',
      versionNumber: 2,
      variantLabel: 'Thiếu niên',
      isLocked: false,
    });

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

    // Mở Workbench của nhân vật
    await waitFor(() => {
      expect(screen.getByTestId('bible-card-entry-chr-1')).toBeDefined();
    });
    fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));

    // Mở modal tạo version
    await waitFor(() => {
      expect(screen.getByTestId('add-new-variant-btn')).toBeDefined();
    });
    fireEvent.click(screen.getByTestId('add-new-variant-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('variant-config-block')).toBeDefined();
      expect(screen.getByTestId('revision-variant-label-input')).toBeDefined();
    });

    expect(screen.getByTestId('revision-name-readonly')).toHaveTextContent('Tần Mục');
    expect(screen.queryByDisplayValue('Tần Mục')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('revision-variant-label-input'), {
      target: { value: 'Thiếu niên' },
    });
    expect(screen.queryByTestId('revision-summary-input')).not.toBeInTheDocument();

    // CI chậm: chỉ bấm khi nút đã bật, nếu không cú bấm rơi vào nút đang khoá và không gọi API.
    await waitFor(() => {
      expect(screen.getByTestId('save-revision-submit-btn')).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId('save-revision-submit-btn'));

    await waitFor(
      () => {
        expect(bibleService.createVariant).toHaveBeenCalledWith(
          'series-123',
          mockEntries[0].id,
          expect.objectContaining({
            variantLabel: 'Thiếu niên',
            summary: '',
            age: '20',
          }),
        );
      },
      { timeout: 3000 },
    );
  });

  it('shows the backend duplicate-label conflict and keeps the variant form open', async () => {
    const onShowToast = vi.fn();
    const duplicateMessage = 'Nhãn biến thể "Thiếu niên" đã tồn tại.';
    (bibleService.getEntryHistory as any).mockResolvedValue([
      {
        id: 'rev-1',
        versionNumber: 1,
        variantLabel: 'Mặc định',
        isLocked: false,
        summary: 'Bản khởi tạo',
        snapshotJson: '{}',
      },
    ]);
    (bibleService.createVariant as any).mockRejectedValue({
      status: 409,
      code: 'CONFLICT',
      message: duplicateMessage,
    });

    render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={onShowToast} />);

    await waitFor(() => expect(screen.getByTestId('bible-card-entry-chr-1')).toBeDefined());
    fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
    await waitFor(() => expect(screen.getByTestId('add-new-variant-btn')).toBeDefined());
    fireEvent.click(screen.getByTestId('add-new-variant-btn'));
    fireEvent.change(await screen.findByTestId('revision-variant-label-input'), {
      target: { value: 'Thiếu niên' },
    });
    fireEvent.click(screen.getByTestId('save-revision-submit-btn'));

    await waitFor(() =>
      expect(onShowToast).toHaveBeenCalledWith(expect.any(String), duplicateMessage),
    );
    expect(screen.getByTestId('revision-variant-label-input')).toBeDefined();
  });

  describe('Spec V2.6 §5.1 – quyền thẩm định & khoá Canon', () => {
    const renderWithConcept = async (role: string) => {
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({ id: 'ws-1', currentUserRole: role, isOwner: false }),
      );
      (bibleService.getSeriesBible as any).mockResolvedValue({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'Series Bible',
        version: 1,
        entries: [
          {
            ...mockEntries[0],
            effectiveRevision: {
              ...mockEntries[0].effectiveRevision!,
              reviewStatus: 'ConceptSubmitted',
              isLocked: false,
              // Concept đã nộp luôn kèm đúng 01 ảnh Model Sheet (Q20)
              referenceImageUrl: 'https://cdn.test/concept.png',
            },
          },
        ],
      });
      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);
      // Writer và Editor (UIQ-11o) dùng màn tổng quan chung: mở Workbench từ thẻ
      if (role === 'WRITER' || role === 'EDITOR') {
        fireEvent.click(await screen.findByTestId('bible-card-entry-chr-1'));
        await screen.findByTestId('detail-rework-btn');
      } else if (role === 'PRODUCER') {
        // Producer dùng ProducerBibleLayout riêng; nút "Yêu cầu vẽ lại" nằm trong Workbench (ProducerBibleLayout.test)
        await screen.findByTestId('producer-bible-view');
      } else {
        await screen.findAllByTitle('Yêu cầu Artist vẽ lại concept');
      }
    };

    it('EDITOR được xác nhận & khoá Canon thiết kế (Q20/Q22)', async () => {
      await renderWithConcept('EDITOR');
      // UIQ-11o: Editor dùng màn tổng quan chung; xác nhận (= khoá Canon) trong Workbench
      expect(await screen.findByTestId('detail-confirm-btn')).toBeInTheDocument();
    });

    it('WRITER chỉ yêu cầu vẽ lại, không tự xác nhận khoá Canon (Q20/Q22)', async () => {
      await renderWithConcept('WRITER');
      expect(screen.queryAllByTestId(/btn-lock-canon-/)).toHaveLength(0);
      expect(screen.queryByTestId('detail-confirm-btn')).toBeNull();
    });

    it('Producer chỉ yêu cầu vẽ lại, không tự xác nhận thiết kế', async () => {
      await renderWithConcept('PRODUCER');
      expect(screen.queryAllByTestId(/btn-lock-canon-/)).toHaveLength(0);
    });

    it('Admin hệ thống không có quyền Producer trong Series Bible', async () => {
      localStorage.setItem('activeWorkspace', JSON.stringify({ id: 'ws-1', isOwner: false }));
      localStorage.setItem(
        'user',
        JSON.stringify({ role: 'ADMINISTRATOR', canCreateStudio: true }),
      );
      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);
      await waitFor(() => expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0));
      expect(screen.queryByTestId('add-bible-entry-btn')).toBeNull();
    });

    it('opens detail workbench without crashing when clicking View Details from Design Queue or card with missing variantLabel', async () => {
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({ id: 'ws-1', currentUserRole: 'WRITER', isOwner: false }),
      );
      const entryMissingLabel = {
        ...mockEntries[0],
        effectiveRevision: {
          ...mockEntries[0].effectiveRevision!,
          variantLabel: undefined,
          stageName: null,
          reviewStatus: 'Draft',
          isLocked: false,
        },
      };
      (bibleService.getSeriesBible as any).mockResolvedValue({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'Series Bible',
        version: 1,
        entries: [entryMissingLabel],
      });
      (bibleService as any).getBibleDesignQueue = vi.fn().mockResolvedValue([
        {
          entryId: entryMissingLabel.id,
          seriesId: 'series-123',
          code: entryMissingLabel.code,
          name: entryMissingLabel.name,
          category: 'Character',
          revisionId: 'rev-1',
          reviewStatus: 'Draft',
          stageName: null,
          updatedAt: '2026-11-18T10:00:00Z',
        },
      ]);
      (bibleService.getEntryHistory as any).mockResolvedValue([
        entryMissingLabel.effectiveRevision,
      ]);

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

      expect((await screen.findAllByText('Tần Mục')).length).toBeGreaterThan(0);
    });
  });

  describe('Crowd (Quần chúng) toggle directly on bible cards', () => {
    beforeEach(() => {
      // Test trước gán đè hàng đợi thiết kế, clearAllMocks không xoá implementation
      (bibleService as any).getBibleDesignQueue = vi.fn().mockResolvedValue([]);
    });

    it('allows toggling crowd status directly from the card action button', async () => {
      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);
      await waitFor(() => expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0));

      fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
      const toggleBtn = await screen.findByTestId('detail-toggle-crowd-btn');
      expect(toggleBtn.textContent).toContain('Quần chúng');

      fireEvent.click(toggleBtn);

      await waitFor(() => {
        expect(bibleService.setBibleEntryCrowd).toHaveBeenCalledWith(
          'series-123',
          'entry-chr-1',
          true,
        );
      });
    });

    it('displays crowd badge when entity has isCrowd true', async () => {
      (bibleService.getSeriesBible as any).mockResolvedValueOnce({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'Series Bible',
        version: 1,
        entries: [
          {
            ...mockEntries[0],
            isCrowd: true,
          },
        ],
      });

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);
      await waitFor(() => expect(screen.getAllByText('Tần Mục').length).toBeGreaterThan(0));

      fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
      expect((await screen.findByTestId('crowd-badge-detail')).textContent).toContain('Quần chúng');
    });
  });

  describe('Bible Stub Definition & Harvester (Series Bible)', () => {
    const stubEntry = {
      id: 'stub-1',
      seriesBibleId: 'bible-1',
      category: 'Character',
      code: 'HAC_Y',
      name: 'Hắc Y Nhân',
      subtitle: '',
      description: '',
      detailsJson: '{}',
      referenceImageUrl: null,
      priority: 1,
      strictCheck: true,
      isActive: true,
      isStub: true,
      createdAt: '2026-11-18T00:00:00Z',
      effectiveRevision: null,
    };

    beforeEach(() => {
      (bibleService as any).getBibleDesignQueue = vi.fn().mockResolvedValue([]);
      (bibleService.getSeriesBible as any).mockResolvedValue({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'Series Bible',
        version: 1,
        entries: [stubEntry, mockEntries[0]],
      });
    });

    it('applies bible?search=<name> from URL, lets Writer request AI draft with citations, pour via "Dùng làm nháp", edit manually, and save once via defineBibleEntry', async () => {
      const onShowToast = vi.fn();
      const runStubSpy = vi.spyOn(aiAgentsService, 'runBibleStubDraft').mockResolvedValueOnce({
        id: 'sug-stub-1',
        runId: 'run-stub-1',
        chapterId: 'c1',
        stepId: 'step-stub-1',
        kind: 'BibleStub',
        status: 'Pending',
        summary: 'Hồ sơ nháp cho Hắc Y Nhân',
        payload: {
          entryId: 'stub-1',
          name: 'Hắc Y Nhân',
          draft: {
            description: 'Sát thủ mặc áo choàng đen xuất hiện trên mái ngói.',
            subtitle: 'Sát thủ bí ẩn',
            citations: [
              {
                claim: 'Mặc áo choàng đen trên mái ngói',
                lineId: 'line-1',
                quote: 'Hắc Y Nhân đứng lặng trên mái ngói, tà áo choàng đen bay trong mưa.',
              },
            ],
          },
          reason: 'Tổng hợp từ dòng kịch bản 1',
        },
        payloadHash: 'hash-stub-1',
        baseChapterVersion: 2,
        bibleRevisionIds: [],
        hasBlockingFindings: false,
        createdAt: '2026-11-18T10:00:00Z',
        decisions: [],
        canDecide: true,
        canAccept: true,
      });
      const reviewSpy = vi.spyOn(aiAgentsService, 'review').mockResolvedValueOnce({
        suggestionId: 'sug-stub-1',
        status: 'Accepted',
        decisionId: 'dec-stub-1',
        resultRevisionId: null,
        chapterVersion: 2,
      });

      let resolveDefine!: (val: any) => void;
      (bibleService.defineBibleEntry as any).mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDefine = resolve;
          }),
      );

      rtlRender(<SeriesBibleView activeProject={mockSeries as any} onShowToast={onShowToast} />, {
        wrapper: ({ children }) =>
          renderWithQuery(
            <MemoryRouter
              initialEntries={[
                '/workspaces/ws-1/series/series-123/bible?search=H%E1%BA%AFc%20Y%20Nh%C3%A2n',
              ]}
            >
              {children}
            </MemoryRouter>,
          ),
      });

      // URL search param filters directly to Hắc Y Nhân (hides Tần Mục)
      expect(await screen.findByText('Hắc Y Nhân')).toBeInTheDocument();
      expect(screen.queryByText('Tần Mục')).toBeNull();
      expect((screen.getByTestId('bible-search-input') as HTMLInputElement).value).toBe(
        'Hắc Y Nhân',
      );

      // Stub opens the shared workbench and offers "Định nghĩa" there.
      expect(screen.queryByTestId('add-revision-btn-stub-1')).toBeNull();
      fireEvent.click(screen.getByTestId('bible-card-stub-1'));
      fireEvent.click(await screen.findByTestId('detail-define-stub-btn'));

      // Read-only entity name
      const readonlyName = screen.getByTestId('define-entity-name-readonly');
      expect(readonlyName).toHaveTextContent('Hắc Y Nhân');
      expect(readonlyName.tagName.toLowerCase()).not.toBe('input');

      // Request AI draft from script
      fireEvent.click(screen.getByRole('button', { name: /Soạn nháp/i }));
      await waitFor(() => {
        expect(runStubSpy).toHaveBeenCalledWith('series-123', 'stub-1', undefined);
      });

      // Displays verbatim citation claim & quote
      expect(await screen.findByText('Mặc áo choàng đen trên mái ngói')).toBeInTheDocument();
      expect(
        screen.getByText(/Hắc Y Nhân đứng lặng trên mái ngói, tà áo choàng đen bay trong mưa\./),
      ).toBeInTheDocument();

      // Must not auto-save before user saves
      expect(bibleService.defineBibleEntry).not.toHaveBeenCalled();

      // Click "Dùng làm nháp" -> records Accept and fills form fields only
      fireEvent.click(screen.getByRole('button', { name: /Dùng làm nháp/i }));
      await waitFor(() => {
        expect(reviewSpy).toHaveBeenCalledWith('series-123', 'sug-stub-1', 'accept', {});
      });

      const stageInput = screen.getByTestId('define-entity-stage-input') as HTMLInputElement;
      const descInput = screen.getByTestId(
        'define-entity-description-input',
      ) as HTMLTextAreaElement;
      expect(stageInput.value).toBe('Mặc định');
      expect(descInput.value).toBe(
        'Sát thủ bí ẩn — Sát thủ mặc áo choàng đen xuất hiện trên mái ngói.',
      );
      expect(bibleService.defineBibleEntry).not.toHaveBeenCalled();

      // IME composition Enter on stage input must be ignored
      fireEvent.keyDown(stageInput, { key: 'Enter', isComposing: true });
      expect(bibleService.defineBibleEntry).not.toHaveBeenCalled();

      // Writer edits description manually and saves; double-click must not double-submit
      fireEvent.change(descInput, {
        target: { value: 'Sát thủ mặc áo choàng đen, mang mặt nạ bạc.' },
      });
      const saveBtn = screen.getByTestId('save-define-stub-btn');
      fireEvent.click(saveBtn);
      fireEvent.click(saveBtn);

      expect(bibleService.defineBibleEntry).toHaveBeenCalledTimes(1);
      expect(bibleService.defineBibleEntry).toHaveBeenCalledWith('series-123', 'stub-1', {
        name: 'Hắc Y Nhân',
        description: 'Sát thủ mặc áo choàng đen, mang mặt nạ bạc.',
        artistNotes: 'Sát thủ mặc áo choàng đen, mang mặt nạ bạc.',
        detailsJson: JSON.stringify({ artistNotes: 'Sát thủ mặc áo choàng đen, mang mặt nạ bạc.' }),
        stageName: 'Mặc định',
        variantLabel: 'Mặc định',
      });

      const callsBeforeResolve = (bibleService.getSeriesBible as any).mock.calls.length;
      resolveDefine({
        ...stubEntry,
        isStub: false,
        subtitle: 'Sát thủ bí ẩn',
        description: 'Sát thủ mặc áo choàng đen, mang mặt nạ bạc.',
      });

      await waitFor(() => {
        expect((bibleService.getSeriesBible as any).mock.calls.length).toBeGreaterThan(
          callsBeforeResolve,
        );
        expect(onShowToast).toHaveBeenCalledWith(
          'Đã định nghĩa',
          expect.stringContaining('Hắc Y Nhân'),
        );
      });
    });

    it('shows verbatim 403/409 backend errors for AI draft and defineBibleEntry and keeps form open on failure', async () => {
      const onShowToast = vi.fn();
      vi.spyOn(aiAgentsService, 'runBibleStubDraft')
        .mockRejectedValueOnce(
          new AiApiError('Chỉ Writer của Workspace mới được xin hồ sơ nháp.', 'FORBIDDEN', 403),
        )
        .mockRejectedValueOnce(
          new AiApiError(
            'Chưa có dòng kịch bản nào nhắc tới mục này, nên không có căn cứ để soạn.',
            'CONFLICT',
            409,
          ),
        );
      (bibleService.defineBibleEntry as any).mockRejectedValueOnce({
        status: 409,
        code: 'CONFLICT',
        message: 'Mục này đã được định nghĩa trước đó.',
      });

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={onShowToast} />);

      fireEvent.click(await screen.findByTestId('bible-card-stub-1'));
      fireEvent.click(await screen.findByTestId('detail-define-stub-btn'));

      const draftBtn = screen.getByRole('button', { name: /Soạn nháp/i });
      fireEvent.click(draftBtn);
      expect(
        await screen.findByText('Chỉ Writer của Workspace mới được xin hồ sơ nháp.'),
      ).toBeInTheDocument();

      fireEvent.click(draftBtn);
      expect(
        await screen.findByText(
          'Chưa có dòng kịch bản nào nhắc tới mục này, nên không có căn cứ để soạn.',
        ),
      ).toBeInTheDocument();

      // Failing defineBibleEntry shows backend message verbatim and keeps form open
      const descInput = screen.getByTestId(
        'define-entity-description-input',
      ) as HTMLTextAreaElement;
      fireEvent.change(descInput, { target: { value: 'Mô tả thử nghiệm khi xung đột' } });
      fireEvent.click(screen.getByTestId('save-define-stub-btn'));

      expect(await screen.findByText('Mục này đã được định nghĩa trước đó.')).toBeInTheDocument();
      expect(onShowToast).toHaveBeenCalledWith(
        expect.any(String),
        'Mục này đã được định nghĩa trước đó.',
      );
      expect(screen.getByTestId('define-entity-description-input')).toHaveValue(
        'Mô tả thử nghiệm khi xung đột',
      );
    });

    it('hides stub define action & Harvester for non-Writers and only shows Harvester on stub entries', async () => {
      // Non-stub entry opened by Writer in AddRevisionModal must NOT show stub Harvester
      const writerRender = render(
        <SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />,
      );
      await screen.findByText('Hắc Y Nhân');

      fireEvent.click(screen.getByTestId('bible-card-stub-1'));
      expect(await screen.findByTestId('detail-define-stub-btn')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Đóng cửa sổ chi tiết/i }));
      fireEvent.click(screen.getByTestId('bible-card-entry-chr-1'));
      expect(screen.queryByTestId('detail-define-stub-btn')).toBeNull();
      expect(screen.queryByRole('button', { name: /Soạn nháp/i })).not.toBeInTheDocument();
      writerRender.unmount();

      // Non-Writers (EDITOR, PRODUCER, ARTIST) do NOT see "Định nghĩa" or normal create-revision on stubs
      for (const role of ['EDITOR', 'PRODUCER', 'ARTIST']) {
        localStorage.setItem(
          'activeWorkspace',
          JSON.stringify({ id: 'ws-1', currentUserRole: role, isOwner: role === 'PRODUCER' }),
        );
        const { unmount } = render(
          <SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />,
        );
        await screen.findAllByText('Hắc Y Nhân');
        expect(screen.queryByTestId('define-stub-btn-stub-1')).toBeNull();
        expect(screen.queryByTestId('add-revision-btn-stub-1')).toBeNull();
        expect(screen.queryByRole('button', { name: /Soạn nháp/i })).not.toBeInTheDocument();
        unmount();
      }
    });

    it('lets Writer reject AI stub draft without altering form or auto-saving, and preserves existing subtitle when AI draft subtitle is null', async () => {
      const runStubSpy = vi
        .spyOn(aiAgentsService, 'runBibleStubDraft')
        .mockResolvedValueOnce({
          id: 'sug-reject-1',
          runId: 'run-r-1',
          chapterId: 'c1',
          stepId: 'step-r-1',
          kind: 'BibleStub',
          status: 'Pending',
          summary: 'Hồ sơ nháp lần 1',
          payload: {
            entryId: 'stub-1',
            name: 'Hắc Y Nhân',
            draft: {
              description: 'Đề xuất không phù hợp.',
              subtitle: 'Vai trò sai',
              citations: [],
            },
            reason: 'Từ kịch bản',
          },
          payloadHash: 'hash-r-1',
          baseChapterVersion: 1,
          bibleRevisionIds: [],
          hasBlockingFindings: false,
          createdAt: '2026-11-19T10:00:00Z',
          decisions: [],
          canDecide: true,
          canAccept: true,
        })
        .mockResolvedValueOnce({
          id: 'sug-accept-2',
          runId: 'run-r-2',
          chapterId: 'c1',
          stepId: 'step-r-2',
          kind: 'BibleStub',
          status: 'Pending',
          summary: 'Hồ sơ nháp lần 2',
          payload: {
            entryId: 'stub-1',
            name: 'Hắc Y Nhân',
            draft: {
              description: 'Nhân vật áo đen xuất hiện dưới mưa.',
              subtitle: null,
              citations: [],
            },
            reason: 'Từ kịch bản',
          },
          payloadHash: 'hash-r-2',
          baseChapterVersion: 1,
          bibleRevisionIds: [],
          hasBlockingFindings: false,
          createdAt: '2026-11-19T10:05:00Z',
          decisions: [],
          canDecide: true,
          canAccept: true,
        });
      const reviewSpy = vi
        .spyOn(aiAgentsService, 'review')
        .mockResolvedValueOnce({
          suggestionId: 'sug-reject-1',
          status: 'Rejected',
          decisionId: 'dec-r-1',
          resultRevisionId: null,
          chapterVersion: 1,
        })
        .mockResolvedValueOnce({
          suggestionId: 'sug-accept-2',
          status: 'Accepted',
          decisionId: 'dec-r-2',
          resultRevisionId: null,
          chapterVersion: 1,
        });

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

      fireEvent.click(await screen.findByTestId('bible-card-stub-1'));
      fireEvent.click(await screen.findByTestId('detail-define-stub-btn'));

      const stageInput = screen.getByTestId('define-entity-stage-input') as HTMLInputElement;
      const descInput = screen.getByTestId(
        'define-entity-description-input',
      ) as HTMLTextAreaElement;
      fireEvent.change(stageInput, { target: { value: 'Lúc nhỏ' } });
      fireEvent.change(descInput, { target: { value: 'Mô tả tự viết ban đầu.' } });

      // 1. Request AI draft then Reject -> form remains untouched and defineBibleEntry is NOT called
      fireEvent.click(screen.getByRole('button', { name: /Soạn nháp/i }));
      await screen.findByText('Đề xuất không phù hợp.');

      fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }));
      fireEvent.click(screen.getByRole('button', { name: /^Từ chối$/i }));

      await waitFor(() => {
        expect(reviewSpy).toHaveBeenCalledWith('series-123', 'sug-reject-1', 'reject', {});
      });
      expect(stageInput.value).toBe('Lúc nhỏ');
      expect(descInput.value).toBe('Mô tả tự viết ban đầu.');
      expect(bibleService.defineBibleEntry).not.toHaveBeenCalled();

      // 2. Request another AI draft with subtitle: null -> accepting updates description but preserves Writer's subtitle
      fireEvent.click(screen.getByRole('button', { name: /Soạn nháp/i }));
      await screen.findByText('Nhân vật áo đen xuất hiện dưới mưa.');
      expect(runStubSpy).toHaveBeenCalledTimes(2);

      fireEvent.click(screen.getByRole('button', { name: /Dùng làm nháp/i }));
      await waitFor(() => {
        expect(reviewSpy).toHaveBeenCalledWith('series-123', 'sug-accept-2', 'accept', {});
      });
      expect(descInput.value).toBe('Nhân vật áo đen xuất hiện dưới mưa.');
      expect(stageInput.value).toBe('Lúc nhỏ');
      expect(bibleService.defineBibleEntry).not.toHaveBeenCalled();
    });
  });

  describe('Active Canon Display & Priority Rework Queue', () => {
    it('displays active CanonLocked card with primary info and "Có bản nháp vN" badge, plus priority badge on ReworkRequired queue item', async () => {
      (bibleService.getSeriesBible as any).mockResolvedValueOnce({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'Võ Thần Bible',
        version: 1,
        entries: [
          {
            ...mockEntries[0],
            latestDraftVersionNumber: 2,
            effectiveRevision: {
              ...mockEntries[0].effectiveRevision,
              reviewStatus: 'CanonLocked',
              conceptImageUrl: 'https://cdn.example.com/canon-v1.png',
            },
          },
        ],
      });
      (bibleService.getBibleDesignQueue as any).mockResolvedValueOnce([
        {
          entryId: 'entry-chr-1',
          code: 'CHR-01',
          name: 'Tần Mục',
          category: 'Character',
          revisionId: 'rev-rw-1',
          reviewStatus: 'ReworkRequired',
          variantLabel: 'Trưởng thành',
          versionNumber: 2,
          reworkFeedback: 'Vẽ lại giáp vai',
          isPriorityRework: true,
          updatedAt: '2026-11-26T00:00:00Z',
        },
        {
          entryId: 'entry-chr-1',
          code: 'CHR-01',
          name: 'Tần Mục',
          category: 'Character',
          revisionId: 'rev-child-1',
          reviewStatus: 'Draft',
          variantLabel: 'Lúc nhỏ',
          versionNumber: 1,
          updatedAt: '2026-11-25T00:00:00Z',
        },
      ]);

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

      const openQueueItem = await screen.findByTestId('open-concept-entry-chr-1');
      expect(screen.getByTestId('queue-priority-rework-rev-rw-1')).toHaveTextContent(
        /Ưu tiên vẽ lại/i,
      );
      expect(screen.getAllByTestId('open-concept-entry-chr-1')).toHaveLength(1);
      expect(screen.getByText(/Trưởng thành · v2/)).toBeInTheDocument();
      expect(screen.getByText(/Lúc nhỏ · v1/)).toBeInTheDocument();

      fireEvent.click(openQueueItem);
      expect(await screen.findByTestId('pending-draft-badge-detail')).toHaveTextContent(
        'Có bản nháp v2',
      );
      expect(screen.getAllByTestId('auth-image')[0]).toHaveAttribute(
        'src',
        'https://cdn.example.com/canon-v1.png',
      );
    });
  });
  describe('Contributor overview (Letterer-style) for Writer & Artist', () => {
    const stub = {
      ...mockEntries[0],
      id: 'stub-9',
      code: 'STUB_9',
      name: 'Hắc Y Nhân',
      isStub: true,
      effectiveRevision: null,
    };
    function TestOverview({ entries, overview: p }: { entries: any[]; overview: any }) {
      const [, setParams] = useSearchParams();
      return (
        <div data-testid='contributor-overview'>
          {p.headerActions}
          {entries.map((e) => (
            <div key={e.id} data-testid={`row-${e.id}`}>
              <span data-testid={`actionable-${e.id}`}>{String(p.isEntryActionable(e))}</span>
              {p.renderEntryActions(e)}
              <button
                type='button'
                data-testid={`open-dossier-${e.id}`}
                onClick={() => {
                  const revisionId = p.preferredRevisionId?.(e) ?? e.effectiveRevision?.id;
                  setParams({ workbench: e.id, ...(revisionId ? { revisionId } : {}) });
                }}
              >
                Mở hồ sơ
              </button>
            </div>
          ))}
        </div>
      );
    }
    const renderOverview = (entries: any[]) => (overview: any) => (
      <TestOverview entries={entries} overview={overview} />
    );

    it('keeps Writer create, define-stub, add-revision and workbench actions', async () => {
      (bibleService.getSeriesBible as any).mockResolvedValue({
        id: 'bible-1',
        seriesId: 'series-123',
        workspaceId: 'ws-1',
        name: 'B',
        version: 1,
        entries: [stub, mockEntries[0]],
      });
      render(
        <SeriesBibleView
          activeProject={mockSeries as any}
          onShowToast={vi.fn()}
          renderContributorOverview={renderOverview([stub, mockEntries[0]])}
        />,
      );
      expect(await screen.findByTestId('contributor-overview')).toBeDefined();
      expect(screen.queryByTestId('writer-bible-overview')).toBeNull();
      expect(screen.getByTestId('add-bible-entry-btn')).toBeDefined();
      expect(screen.getByTestId('actionable-stub-9').textContent).toBe('true');
      expect(screen.getByTestId('actionable-entry-chr-1').textContent).toBe('false');
      expect(await screen.findByTestId('define-stub-btn-stub-9')).toBeDefined();
      expect(screen.getByTestId('add-revision-btn-entry-chr-1')).toBeDefined();

      fireEvent.click(await screen.findByTestId('open-dossier-entry-chr-1'));
      expect(await screen.findByTestId('bible-entity-workbench')).toBeDefined();
    });

    it('opens and submits artwork for the exact Artist design queue revision', async () => {
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST', isOwner: false }),
      );
      (bibleService as any).getBibleDesignQueue = vi.fn().mockResolvedValue([
        {
          entryId: 'entry-chr-1',
          revisionId: 'different-submission',
          reviewStatus: 'ConceptSubmitted',
        },
        {
          entryId: 'entry-chr-1',
          code: 'CHR-01',
          name: 'Tần Mục',
          category: 'Character',
          revisionId: 'rev-rw-1',
          reviewStatus: 'ReworkRequired',
          variantLabel: 'Mặc định',
          versionNumber: 2,
          reworkFeedback: 'Vẽ lại giáp vai',
          isPriorityRework: true,
          updatedAt: '2026-11-26T00:00:00Z',
        },
      ]);
      const reworkRevision = {
        ...mockEntries[0].effectiveRevision,
        id: 'rev-rw-1',
        versionNumber: 2,
        reviewStatus: 'ReworkRequired' as const,
        snapshotJson: JSON.stringify({
          DetailsJson: JSON.stringify({ ArtistNotes: 'Ghi chú đúng bản cần vẽ lại' }),
        }),
      };
      vi.mocked(bibleService.getEntryHistory).mockResolvedValue([reworkRevision]);
      vi.mocked(bibleService.uploadReferenceImage).mockResolvedValue({
        url: 'https://cdn.example.com/redraw.png',
        sha256: 'sha',
        contentType: 'image/png',
        sizeBytes: 6,
      });
      vi.mocked(bibleService.submitConceptArt).mockImplementationOnce(async () => {
        const submitted = {
          ...reworkRevision,
          reviewStatus: 'ConceptSubmitted' as const,
          conceptImageUrl: 'https://cdn.example.com/redraw.png',
        };
        vi.mocked(bibleService.getEntryHistory).mockResolvedValue([submitted]);
        return submitted;
      });
      render(
        <SeriesBibleView
          activeProject={mockSeries as any}
          onShowToast={vi.fn()}
          renderContributorOverview={renderOverview(mockEntries)}
        />,
      );
      await waitFor(() =>
        expect(screen.getByTestId('actionable-entry-chr-1')).toHaveTextContent('true'),
      );
      expect(screen.queryByTestId('add-bible-entry-btn')).toBeNull();
      expect(screen.getByTestId('actionable-entry-chr-1').textContent).toBe('true');
      expect(screen.getByTestId('actionable-entry-loc-1').textContent).toBe('false');
      expect(screen.queryByTestId(/define-stub-btn-|add-revision-btn-/)).toBeNull();

      fireEvent.click(await screen.findByTestId('open-dossier-entry-chr-1'));
      await waitFor(() =>
        expect(screen.getByTestId('bible-artwork-status')).toHaveTextContent('Cần vẽ lại'),
      );
      expect(screen.getByText('Ghi chú đúng bản cần vẽ lại')).toBeInTheDocument();
      fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
        target: { files: [new File(['redraw'], 'redraw.png', { type: 'image/png' })] },
      });
      expect(await screen.findByAltText('redraw.png')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /^Nộp bản vẽ$/ }));
      await waitFor(() =>
        expect(bibleService.submitConceptArt).toHaveBeenCalledWith(
          'series-123',
          'entry-chr-1',
          expect.objectContaining({ revisionId: 'rev-rw-1', expectedVersionNumber: 2 }),
        ),
      );
      await waitFor(() =>
        expect(screen.getByTestId('bible-artwork-status')).toHaveTextContent('Đã nộp · Chờ duyệt'),
      );
    });
  });

  describe('Translation Glossary tab (TASK-407)', () => {
    it('switches to Glossary tab for Writer (editable) and Artist (read-only)', async () => {
      (bibleService.getGlossary as any).mockResolvedValue([
        {
          entryId: 'entry-loc-1',
          entryName: 'Tàn Lão Thôn',
          category: 'Location',
          languageCode: 'en',
          term: null,
          updatedAt: null,
        },
      ]);

      const { unmount } = render(
        <SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />,
      );

      fireEvent.click(await screen.findByTestId('tab-category-glossary'));
      expect(await screen.findByTestId('bible-glossary-panel')).toBeInTheDocument();
      expect(bibleService.getGlossary).toHaveBeenCalledWith('series-123', 'en');
      expect(await screen.findByTestId('glossary-save-entry-loc-1')).toBeInTheDocument();

      unmount();

      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST', isOwner: false }),
      );
      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

      fireEvent.click(await screen.findByTestId('tab-category-glossary'));
      expect(await screen.findByTestId('glossary-row-entry-loc-1')).toBeInTheDocument();
      expect(screen.queryByTestId('glossary-save-entry-loc-1')).not.toBeInTheDocument();
    });
  });

  describe('PlotFact filter tab', () => {
    it('lọc mục PlotFact vào tab riêng thay vì gộp chung tab thuật ngữ', async () => {
      const plotEntry = {
        id: 'entry-plot-1',
        seriesBibleId: 'bible-1',
        category: 'PlotFact',
        code: 'PLT-01',
        name: 'Lời thề Huyết Nguyệt',
        description: 'Sự kiện mở màn cuộc chiến.',
        detailsJson: '{}',
        priority: 1,
        strictCheck: false,
        isActive: true,
        createdAt: '2026-10-15T00:00:00Z',
        effectiveRevision: null,
      };
      const termEntry = {
        id: 'entry-term-1',
        seriesBibleId: 'bible-1',
        category: 'Terminology',
        code: 'TRM-01',
        name: 'Huyền Thiết',
        description: 'Kim loại hiếm.',
        detailsJson: '{}',
        priority: 1,
        strictCheck: false,
        isActive: true,
        createdAt: '2026-10-15T00:00:00Z',
        effectiveRevision: null,
      };

      (bibleService.getSeriesBible as any).mockResolvedValue({
        id: 'bible-1',
        seriesId: 'series-123',
        entries: [plotEntry, termEntry],
      });

      render(<SeriesBibleView activeProject={mockSeries as any} onShowToast={vi.fn()} />);

      const plotTab = await screen.findByTestId('tab-category-plot');
      const termTab = screen.getByTestId('tab-category-terminology');

      fireEvent.click(plotTab);
      expect(await screen.findByText('Lời thề Huyết Nguyệt')).toBeInTheDocument();
      expect(screen.queryByText('Huyền Thiết')).not.toBeInTheDocument();

      fireEvent.click(termTab);
      expect(await screen.findByText('Huyền Thiết')).toBeInTheDocument();
      expect(screen.queryByText('Lời thề Huyết Nguyệt')).not.toBeInTheDocument();
    });
  });
});
