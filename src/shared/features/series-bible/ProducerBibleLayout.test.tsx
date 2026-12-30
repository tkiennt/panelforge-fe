import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ProducerBibleLayout } from './ProducerBibleLayout';
import { BibleEntityDetailModal } from './BibleEntityDetailModal';
import type { BibleEntity } from '@/types';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt, className }: { alt?: string; className?: string }) => (
    <img alt={alt} className={className} data-testid='authenticated-image' />
  ),
}));

describe('ProducerBibleLayout (P07)', () => {
  const mockOnAddEntity = vi.fn();
  const mockOnAddEra = vi.fn();
  const mockOnOpenDetail = vi.fn();

  const mockEntities: BibleEntity[] = [
    {
      id: 'char-1',
      code: 'CH-01',
      name: 'Kaito',
      category: 'character',
      description: 'Nhân vật chính',
      revisions: [
        {
          version: '1',
          date: '2026-01-01',
          summary: 'Thơ ấu (Ch.1 - Ch.10)',
          details: JSON.stringify({
            stageName: 'Thơ ấu (Ch.1 - Ch.10)',
            appearance: 'Tóc đen mắt xanh',
            personality: 'Dũng cảm',
          }),
          author: 'Writer',
          sha: 'sha-1',
          isActive: true,
          stageName: 'Thơ ấu (Ch.1 - Ch.10)',
        },
        {
          version: '2',
          date: '2026-01-02',
          summary: 'Trưởng thành (Ch.11+)',
          details: JSON.stringify({
            stageName: 'Trưởng thành (Ch.11+)',
          }),
          author: 'Writer',
          sha: 'sha-2',
          isActive: false,
          stageName: 'Trưởng thành (Ch.11+)',
        },
      ],
    },
    {
      id: 'loc-1',
      code: 'LOC-01',
      name: 'Đảo Phượng Hoàng',
      category: 'locations',
      description: 'Vùng đất khởi nguồn',
    },
    {
      id: 'prop-1',
      code: 'PROP-01',
      name: 'Bảo kiếm Ánh sáng',
      category: 'prop',
      description: 'Vũ khí thần thoại',
    },
    {
      id: 'term-1',
      code: 'TERM-01',
      name: 'Chakra Hắc Ám',
      category: 'terminology',
      description: 'Nguồn năng lượng cấm',
    },
    {
      id: 'style-1',
      code: 'STYLE-01',
      name: 'Tông màu u tối',
      category: 'style',
      description: 'Quy tắc đổ bóng đen sâu',
    },
    {
      id: 'plot-1',
      code: 'PLOT-01',
      name: 'Trận chiến Vực Sâu',
      category: 'plot',
      description: 'Biến cố ở tập 5',
    },
  ];

  const mockRawEntries: Record<string, BibleEntryDto> = {
    'char-1': {
      id: 'char-1',
      seriesBibleId: 'ser-1',
      category: 'Character',
      code: 'CH-01',
      name: 'Kaito',
      description: 'Nhân vật chính',
      detailsJson: JSON.stringify({ appearance: 'Tóc đen mắt xanh', personality: 'Dũng cảm' }),
      createdAt: '2026-01-01T00:00:00Z',
      effectiveRevision: {
        id: 'rev-1',
        bibleEntryId: 'char-1',
        versionNumber: 1,
        summary: 'Thơ ấu (Ch.1 - Ch.10)',
        snapshotJson: JSON.stringify({
          stageName: 'Thơ ấu (Ch.1 - Ch.10)',
          appearance: 'Tóc đen mắt xanh',
          personality: 'Dũng cảm',
        }),
        contentHash: 'hash-1',
        isInitialVersion: true,
        createdAt: '2026-01-01T00:00:00Z',
        stageName: 'Thơ ấu (Ch.1 - Ch.10)',
        reviewStatus: 'CanonLocked',
        isLocked: true,
      },
      pendingReviewRevision: {
        id: 'rev-2',
        bibleEntryId: 'char-1',
        versionNumber: 2,
        summary: 'Trưởng thành (Ch.11+)',
        snapshotJson: JSON.stringify({ stageName: 'Trưởng thành (Ch.11+)' }),
        contentHash: 'hash-2',
        isInitialVersion: false,
        createdAt: '2026-01-02T00:00:00Z',
        stageName: 'Trưởng thành (Ch.11+)',
        reviewStatus: 'ConceptSubmitted',
        isLocked: false,
      },
    },
    'loc-1': {
      id: 'loc-1',
      seriesBibleId: 'ser-1',
      category: 'Location',
      code: 'LOC-01',
      name: 'Đảo Phượng Hoàng',
      description: 'Vùng đất khởi nguồn',
      detailsJson: '{}',
      createdAt: '2026-01-01T00:00:00Z',
      effectiveRevision: {
        id: 'rev-loc',
        bibleEntryId: 'loc-1',
        versionNumber: 1,
        summary: 'Bối cảnh khởi nguồn',
        snapshotJson: '{}',
        contentHash: 'hash-loc',
        isInitialVersion: true,
        createdAt: '2026-01-01T00:00:00Z',
        stageName: 'Initial',
        reviewStatus: 'CanonLocked',
        isLocked: true,
      },
    },
  };

  const renderComponent = (initialUrl = '/workspaces/ws-1/series/ser-1/bible') => {
    return render(
      <React.StrictMode>
        <MemoryRouter initialEntries={[initialUrl]}>
          <ProducerBibleLayout
            entities={mockEntities}
            rawEntries={mockRawEntries}
            onAddEntity={mockOnAddEntity}
            onAddEra={mockOnAddEra}
            onOpenDetail={mockOnOpenDetail}
          />
        </MemoryRouter>
      </React.StrictMode>,
    );
  };

  it('renders all 6 category tabs with correct labels and pending count', () => {
    renderComponent();

    // Verify 6 tabs
    expect(screen.getByRole('tab', { name: /Nhân vật/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Bối cảnh/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Đạo cụ/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Thuật ngữ/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Quy tắc phong cách/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Sự kiện cốt truyện/i })).toBeInTheDocument();

    // Verify pending badge for Character tab (1 pending)
    expect(screen.getByRole('tab', { name: /Nhân vật/ })).toHaveTextContent('1 chờ');
  });

  it('renders character eras and detail view without confirm canon or rework buttons', () => {
    renderComponent('/workspaces/ws-1/series/ser-1/bible?cat=char&entry=char-1');

    // Tên mục ở tiêu đề chi tiết (h2); danh sách bên trái cũng có tên nên không dùng getByText
    expect(screen.getByRole('heading', { level: 2, name: 'Kaito' })).toBeInTheDocument();
    expect(screen.getByText('Tóc đen mắt xanh')).toBeInTheDocument();
    expect(screen.getByText('Dũng cảm')).toBeInTheDocument();

    // Era tabs
    expect(screen.getByRole('button', { name: /Thơ ấu \(Ch\.1 - Ch\.10\)/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Trưởng thành \(Ch\.11\+\)/ })).toBeInTheDocument();

    // Check canon/rework actions: MUST NOT EXIST for Producer
    expect(screen.queryByRole('button', { name: /Xác nhận canon/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Yêu cầu làm lại/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duyệt concept/i })).not.toBeInTheDocument();
  });

  it('opens the selected era revision through one dossier button', () => {
    renderComponent();
    const row = screen.getByRole('button', { name: /Kaito/ });
    expect(row).toHaveTextContent('Đã khoá Canon');
    expect(row).toHaveTextContent('Chờ duyệt');
    expect(screen.getByRole('tab', { name: /Tất cả/ })).toHaveTextContent('Tất cả (6)');
    expect(screen.getByRole('option', { name: 'Chờ duyệt (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kaito' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ' })).not.toBeInTheDocument();
    fireEvent.click(row);
    fireEvent.click(screen.getByRole('button', { name: /Thơ ấu \(Ch\.1 - Ch\.10\)/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(mockOnOpenDetail).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'char-1' }),
      'rev-1',
    );
  });

  it('filters items by waiting chapters and opens the queued version unless an era is pinned', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/bible?cat=char']}>
        <ProducerBibleLayout
          entities={mockEntities}
          rawEntries={mockRawEntries}
          designQueue={[
            {
              entryId: 'char-1',
              code: 'CH-01',
              name: 'Kaito',
              category: 'Character',
              revisionId: 'rev-1',
              reviewStatus: 'Draft',
              waitingChapterNumbers: [3, 9],
              updatedAt: '',
            },
            {
              entryId: 'loc-1',
              code: 'LOC-01',
              name: 'Đảo Phượng Hoàng',
              category: 'Location',
              revisionId: 'rev-loc',
              reviewStatus: 'ConceptSubmitted',
              waitingChapterNumbers: [],
              updatedAt: '',
            },
          ]}
          onOpenDetail={mockOnOpenDetail}
        />
      </MemoryRouter>,
    );
    const filters = within(screen.getByRole('group', { name: 'Lọc nhanh Series Bible' }));
    fireEvent.click(filters.getByRole('button', { name: /^Có chương đang chờ\s*\(1\)$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Kaito/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(mockOnOpenDetail).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'char-1' }),
      'rev-1',
    );

    fireEvent.click(screen.getByRole('button', { name: /Trưởng thành \(Ch\.11\+\)/ }));
    fireEvent.click(filters.getByRole('button', { name: /^Tất cả\s*\(1\)$/ }));
    expect(screen.getAllByRole('button', { name: 'Mở hồ sơ' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
    expect(mockOnOpenDetail).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'char-1' }),
      'rev-2',
    );

    fireEvent.click(screen.getByRole('tab', { name: /Bối cảnh/ }));
    fireEvent.click(filters.getByRole('button', { name: /^Có chương đang chờ\s*\(0\)$/ }));
    expect(screen.getByText('Không có mục khớp')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mở hồ sơ' })).not.toBeInTheDocument();
  });

  it('opens an older revision from a direct producer overview link', async () => {
    const history = vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([
      {
        ...mockRawEntries['char-1'].effectiveRevision!,
        id: 'rev-old',
        stageName: 'Thời niên thiếu',
      },
    ]);
    try {
      render(
        <MemoryRouter
          initialEntries={['/workspaces/ws-1/series/ser-1/bible?cat=char&entry=char-1&rev=rev-old']}
        >
          <Routes>
            <Route
              path='/workspaces/:workspaceId/series/:seriesId/bible'
              element={
                <ProducerBibleLayout
                  entities={mockEntities}
                  rawEntries={mockRawEntries}
                  onOpenDetail={mockOnOpenDetail}
                />
              }
            />
          </Routes>
        </MemoryRouter>,
      );
      expect(await screen.findByRole('button', { name: /Thời niên thiếu/ })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Mở hồ sơ' }));
      expect(mockOnOpenDetail).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'char-1' }),
        'rev-old',
      );
    } finally {
      history.mockRestore();
    }
  });

  it('keeps the list beside the open entry and closes it when a filter hides it', () => {
    renderComponent();
    fireEvent.click(screen.getByRole('button', { name: /Kaito/ }));
    expect(screen.getByRole('complementary', { name: 'Kaito' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Kaito/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /Đảo Phượng Hoàng/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Lọc theo trạng thái' }), {
      target: { value: 'Draft' },
    });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kaito/ })).not.toBeInTheDocument();
  });

  it('names the unlocked entries that block a chapter', () => {
    render(
      <MemoryRouter>
        <ProducerBibleLayout
          entities={mockEntities}
          rawEntries={mockRawEntries}
          designQueue={[
            {
              entryId: 'char-1',
              code: 'CH-01',
              name: 'Kaito',
              category: 'Character',
              revisionId: 'rev-2',
              reviewStatus: 'Draft',
              waitingChapterNumbers: [9, 3],
              updatedAt: '',
            },
          ]}
        />
      </MemoryRouter>,
    );
    const notice = within(screen.getByTestId('bible-waiting-notice'));
    expect(notice.getByText(/Kaito.*chương 3, 9/)).toBeInTheDocument();
    fireEvent.click(notice.getByRole('button', { name: 'Xem các mục này' }));
    expect(screen.getByRole('button', { name: /Kaito/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đảo Phượng Hoàng/ })).not.toBeInTheDocument();
  });

  it('switches category when clicking another category tab', () => {
    renderComponent();

    const locTab = screen.getByRole('tab', { name: /Bối cảnh/i });
    fireEvent.click(locTab);

    expect(locTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Đảo Phượng Hoàng/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Đảo Phượng Hoàng' })).toBeInTheDocument();
    const preview = screen.getByRole('heading', { name: 'Đảo Phượng Hoàng' }).closest('header')!;
    expect(within(preview).getByText('Đã khoá Canon')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay về danh sách' }));
    expect(screen.getByRole('button', { name: /Đảo Phượng Hoàng/ })).toBeInTheDocument();
    expect(locTab).toHaveAttribute('aria-selected', 'true');
  });

  it('calls onAddEntity when clicking "+ Thêm mục"', () => {
    renderComponent();

    const addBtn = screen.getByRole('button', { name: /\+ Thêm mục/i });
    fireEvent.click(addBtn);

    expect(mockOnAddEntity).toHaveBeenCalledTimes(1);
  });

  it('hides add entry and add era buttons when the viewer cannot author the Bible (IMP-0.1)', () => {
    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/bible?cat=char&entry=char-1']}>
        <ProducerBibleLayout
          entities={mockEntities}
          rawEntries={mockRawEntries}
          onOpenDetail={mockOnOpenDetail}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { level: 2, name: 'Kaito' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Thêm mục/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Era/i })).not.toBeInTheDocument();
  });

  it('shows read-only visualDna when present on selected revision and hides when null (TASK-520)', () => {
    const dnaText = 'Face: calm gaze; Hair: silver ponytail';
    const rawWithDna: Record<string, BibleEntryDto> = {
      ...mockRawEntries,
      'char-1': {
        ...mockRawEntries['char-1'],
        pendingReviewRevision: {
          ...mockRawEntries['char-1'].pendingReviewRevision!,
          visualDna: dnaText,
        },
      },
      'loc-1': {
        ...mockRawEntries['loc-1'],
        effectiveRevision: {
          ...mockRawEntries['loc-1'].effectiveRevision!,
          visualDna: null,
        },
      },
    };

    const { unmount } = render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/bible?cat=char&entry=char-1']}>
        <ProducerBibleLayout
          entities={mockEntities}
          rawEntries={rawWithDna}
          onOpenDetail={mockOnOpenDetail}
        />
      </MemoryRouter>,
    );

    const block = screen.getByTestId('bible-visual-dna');
    expect(within(block).getByText(dnaText)).toHaveAttribute('lang', 'en');
    unmount();

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/series/ser-1/bible?cat=loc&entry=loc-1']}>
        <ProducerBibleLayout
          entities={mockEntities}
          rawEntries={rawWithDna}
          onOpenDetail={mockOnOpenDetail}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('bible-visual-dna')).not.toBeInTheDocument();
  });
});

describe('P07 · Workbench chi tiết (BibleEntityDetailModal) khi Producer mở', () => {
  const entity: BibleEntity = {
    id: 'char-9',
    code: 'CH-09',
    name: 'Rin',
    category: 'characters',
    description: 'Nhân vật phụ',
    imageUrl: 'https://example.com/rin.png',
  };

  const pendingRev: BibleEntryRevisionDto = {
    id: 'rev-rin-2',
    bibleEntryId: 'char-9',
    versionNumber: 2,
    summary: 'Concept mới',
    snapshotJson: '{}',
    contentHash: 'hash-rin-2',
    stageName: 'Mặc định',
    isInitialVersion: false,
    createdAt: '2026-11-20T00:00:00Z',
    reviewStatus: 'ConceptSubmitted',
    isLocked: false,
    referenceImageUrl: 'https://example.com/rin-concept.png',
  };

  const rawEntry: BibleEntryDto = {
    id: 'char-9',
    seriesBibleId: 'sb-1',
    category: 'Character',
    code: 'CH-09',
    name: 'Rin',
    description: 'Nhân vật phụ',
    detailsJson: '{}',
    createdAt: '2026-11-01T00:00:00Z',
    effectiveRevision: pendingRev,
  };

  it('Producer không thấy nút "Xác nhận & khoá Canon", nhưng có thể thấy "Yêu cầu vẽ lại" với concept đang chờ Editor', () => {
    // Đúng bộ quyền SeriesBibleView truyền cho Producer:
    // canEndorse = isEditor (false); canRequestRework = isWriter || isEditor || isProducer (true).
    render(
      <BibleEntityDetailModal
        entity={entity}
        rawEntry={rawEntry}
        latestSavedRevision={pendingRev}
        isProducer={true}
        isEditor={false}
        canEndorse={false}
        canRequestRework={true}
        onClose={vi.fn()}
        onOpenHistory={vi.fn()}
        onOpenAddRevision={vi.fn()}
        onShowToast={vi.fn()}
        onZoomImage={vi.fn()}
      />,
    );

    expect(screen.getByTestId('bible-entity-workbench')).toBeInTheDocument();
    expect(screen.queryByTestId('detail-confirm-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();
    // Đặc tả gốc V2.6 (Q22): Writer, Editor hoặc Producer được yêu cầu vẽ lại
    expect(screen.getByTestId('detail-rework-btn')).toBeInTheDocument();
  });
});
