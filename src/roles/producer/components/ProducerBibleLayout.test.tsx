import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ProducerBibleLayout } from './ProducerBibleLayout';
import type { BibleEntity } from '@/types';
import type { BibleEntryDto } from '@/services/bible.service';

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
      name: 'Kaito',
      category: 'Character',
      description: 'Nhân vật chính',
      role: 'Main',
      revisions: [
        {
          id: 'rev-1',
          versionNumber: 1,
          reviewStatus: 'CanonLocked',
          isLocked: true,
          eraName: 'Thơ ấu (Ch.1 - Ch.10)',
        } as any,
        {
          id: 'rev-2',
          versionNumber: 2,
          reviewStatus: 'ConceptSubmitted',
          eraName: 'Trưởng thành (Ch.11+)',
        } as any,
      ],
    },
    {
      id: 'loc-1',
      name: 'Đảo Phượng Hoàng',
      category: 'Location',
      description: 'Vùng đất khởi nguồn',
    },
    {
      id: 'prop-1',
      name: 'Bảo kiếm Ánh sáng',
      category: 'Prop',
      description: 'Vũ khí thần thoại',
    },
    {
      id: 'term-1',
      name: 'Chakra Hắc Ám',
      category: 'Terminology',
      description: 'Nguồn năng lượng cấm',
    },
    {
      id: 'style-1',
      name: 'Tông màu u tối',
      category: 'StyleRule',
      description: 'Quy tắc đổ bóng đen sâu',
    },
    {
      id: 'plot-1',
      name: 'Trận chiến Vực Sâu',
      category: 'PlotFact',
      description: 'Biến cố ở tập 5',
    },
  ];

  const mockRawEntries: Record<string, BibleEntryDto> = {
    'char-1': {
      id: 'char-1',
      seriesId: 'ser-1',
      category: 'Character',
      name: 'Kaito',
      revisions: [],
      effectiveRevision: {
        id: 'rev-1',
        entryId: 'char-1',
        versionNumber: 1,
        reviewStatus: 'CanonLocked',
        isLocked: true,
        eraName: 'Thơ ấu (Ch.1 - Ch.10)',
        rawJson: JSON.stringify({ appearance: 'Tóc đen mắt xanh', personality: 'Dũng cảm' }),
      } as any,
      pendingReviewRevision: {
        id: 'rev-2',
        entryId: 'char-1',
        versionNumber: 2,
        reviewStatus: 'ConceptSubmitted',
        isLocked: false,
        eraName: 'Trưởng thành (Ch.11+)',
      } as any,
    } as any,
    'loc-1': {
      id: 'loc-1',
      seriesId: 'ser-1',
      category: 'Location',
      name: 'Đảo Phượng Hoàng',
      revisions: [],
      effectiveRevision: {
        id: 'rev-loc',
        entryId: 'loc-1',
        versionNumber: 1,
        reviewStatus: 'CanonLocked',
        isLocked: true,
      } as any,
    } as any,
  };

  const renderComponent = (initialUrl = '/workspaces/ws-1/series/ser-1/bible') => {
    return render(
      <MemoryRouter initialEntries={[initialUrl]}>
        <ProducerBibleLayout
          seriesTitle='Dragon Quest'
          entities={mockEntities}
          rawEntries={mockRawEntries}
          onAddEntity={mockOnAddEntity}
          onAddEra={mockOnAddEra}
          onOpenDetail={mockOnOpenDetail}
        />
      </MemoryRouter>,
    );
  };

  it('renders all 6 category tabs with correct labels and pending count', () => {
    renderComponent();

    // Verify 6 tabs
    expect(screen.getByRole('button', { name: /Nhân vật/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Bối cảnh/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đạo cụ/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thuật ngữ/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quy tắc phong cách/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sự kiện cốt truyện/i })).toBeInTheDocument();

    // Verify pending badge for Character tab (1 pending)
    expect(screen.getByText('1 chờ')).toBeInTheDocument();
  });

  it('renders character eras and detail view without confirm canon or rework buttons', () => {
    renderComponent('/workspaces/ws-1/series/ser-1/bible?cat=char&entry=char-1');

    // Item name and description
    expect(screen.getByText('Kaito')).toBeInTheDocument();
    expect(screen.getByText('Tóc đen mắt xanh')).toBeInTheDocument();
    expect(screen.getByText('Dũng cảm')).toBeInTheDocument();

    // Era tabs
    expect(screen.getByText('Thơ ấu (Ch.1 - Ch.10)')).toBeInTheDocument();
    expect(screen.getByText('Trưởng thành (Ch.11+)')).toBeInTheDocument();

    // Check canon/rework actions: MUST NOT EXIST for Producer
    expect(screen.queryByRole('button', { name: /Xác nhận canon/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Yêu cầu làm lại/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Duyệt concept/i })).not.toBeInTheDocument();
  });

  it('switches category when clicking another category tab', () => {
    renderComponent();

    const locTab = screen.getByRole('button', { name: /Bối cảnh/i });
    fireEvent.click(locTab);

    // Should display location items
    expect(screen.getByText('Đảo Phượng Hoàng')).toBeInTheDocument();
  });

  it('calls onAddEntity when clicking "+ Thêm mục"', () => {
    renderComponent();

    const addBtn = screen.getByRole('button', { name: /\+ Thêm mục/i });
    fireEvent.click(addBtn);

    expect(mockOnAddEntity).toHaveBeenCalledTimes(1);
  });
});
