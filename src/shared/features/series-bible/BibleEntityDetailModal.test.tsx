import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEscapeKey } from '@/shared/ui';
import { BibleEntityDetailModal } from './BibleEntityDetailModal';
import { BibleEntity } from '@/types';
import { BibleEntryDto, BibleEntryRevisionDto, bibleService } from '@/services/bible.service';
import { seriesWorkService } from '@/services/seriesWork.service';
import { aiImageDraftsService, type AiImageDraftDto } from '@/services/aiImageDrafts.service';
import { workspaceService } from '@/services/workspace.service';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt, className, 'data-testid': testId, ...props }: any) => (
    <img alt={alt} className={className} data-testid={testId || 'auth-image'} {...props} />
  ),
}));

describe('BibleEntityDetailModal UX/UI', () => {
  const mockEntityWithImage: BibleEntity = {
    id: 'ent-1',
    code: 'CHR-001',
    name: 'Tần Mục',
    category: 'characters',
    subtitle: 'Tàn Lão Thôn Thiếu Chủ',
    description: 'Xuất thân Tàn Lão Thôn, có Cửu Long Thần Khí.',
    imageUrl: 'https://example.com/tanmuc.png',
    isLocked: true,
    lockedAt: '2026-10-15T08:30:00Z',
  };

  const mockEntityNoImage: BibleEntity = {
    id: 'ent-2',
    code: 'LOC-001',
    name: 'Đại Khư',
    category: 'locations',
    subtitle: 'Vùng đất cấm',
    description: 'Nơi bóng tối buông xuống vào ban đêm.',
    imageUrl: undefined,
    isLocked: false,
  };

  const mockRawEntry: BibleEntryDto = {
    id: 'ent-1',
    seriesBibleId: 'sb-1',
    category: 0,
    code: 'CHR-001',
    name: 'Tần Mục',
    subtitle: 'Tàn Lão Thôn Thiếu Chủ',
    description: 'Xuất thân Tàn Lão Thôn, có Cửu Long Thần Khí.',
    detailsJson: '{}',
    referenceImageUrl: 'https://example.com/tanmuc.png',
    priority: 1,
    strictCheck: true,
    isActive: true,
    createdAt: '2026-10-15T00:00:00Z',
    effectiveRevision: {
      id: 'rev-1',
      bibleEntryId: 'ent-1',
      versionNumber: 2,
      summary: 'Cập nhật trang phục',
      snapshotJson: '{}',
      contentHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      stageName: 'Mặc định',
      isInitialVersion: false,
      createdAt: '2026-10-15T08:30:00Z',
      isLocked: true,
      reviewStatus: 'CanonLocked',
      lockedAt: '2026-10-15T08:30:00Z',
    },
  };

  const defaultProps = {
    entity: mockEntityWithImage,
    rawEntry: mockRawEntry,
    isProducer: true,
    onClose: vi.fn(),
    onOpenHistory: vi.fn(),
    onOpenAddRevision: vi.fn(),
    onShowToast: vi.fn(),
    onZoomImage: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const expectArtworkStatus = (label: string) => {
    // Trạng thái chỉ hiện một lần: ở bước hiện tại của thanh vòng đời.
    expect(screen.getAllByTestId('bible-artwork-status')).toHaveLength(1);
    expect(
      screen.getByTestId('bible-status-strip').querySelector('[aria-current="step"]'),
    ).toHaveTextContent(label);
  };

  it('renders inline inside the App Shell content without locking body scroll', () => {
    const { container } = render(<BibleEntityDetailModal {...defaultProps} />);

    const workbench = screen.getByTestId('bible-entity-workbench');
    expect(container).toContainElement(workbench);
    expect(workbench.closest('.fixed.inset-0')).toBeNull();
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('displays a compact header with the entity name and category', () => {
    render(<BibleEntityDetailModal {...defaultProps} />);

    const deck = within(screen.getByTestId('bible-control-deck'));
    expect(deck.getByRole('heading', { name: 'Tần Mục' })).toBeInTheDocument();
    expect(deck.getByText('Nhân vật')).toBeInTheDocument();
    expect(deck.queryByText('CHR-001')).not.toBeInTheDocument();
  });

  it('displays Canon locked banner with approval date and no chapter range', () => {
    render(<BibleEntityDetailModal {...defaultProps} />);

    expect(screen.getAllByText(/Đã khóa Canon|Chính thức/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Ch\.\s*5\s*→\s*hết/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Đã duyệt/i)).toBeInTheDocument();

    // Must NOT contain internal code BR-18
    expect(screen.queryByText(/BR-18/i)).not.toBeInTheDocument();
  });

  it('displays the variant label without a chapter range', () => {
    const rawWithVariant: BibleEntryDto = {
      ...mockRawEntry,
      effectiveRevision: {
        ...mockRawEntry.effectiveRevision!,
        stageName: 'Lúc nhỏ',
      },
    };

    // Một biến thể: chỉ Writer thấy thanh biến thể (TASK-483).
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isWriter
        rawEntry={rawWithVariant}
      />,
    );

    expect(screen.getAllByText('Lúc nhỏ').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Ch\.1–19/i)).not.toBeInTheDocument();
  });

  it('shows a pending draft badge without replacing canon entry data', () => {
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={{ ...mockEntityWithImage, latestDraftVersionNumber: 4 }}
        rawEntry={{ ...mockRawEntry, latestDraftVersionNumber: 4 }}
      />,
    );

    expect(screen.getByTestId('pending-draft-badge-detail')).toHaveTextContent('Có bản nháp v4');
    expect(
      within(screen.getByTestId('bible-artwork-column')).getByTestId('auth-image'),
    ).toBeInTheDocument();
  });

  it('allows Writer/Artist to create drafts via canCreateDraft prop', () => {
    render(<BibleEntityDetailModal {...defaultProps} isProducer={false} canCreateDraft={true} />);

    const draftBtn = screen.getByRole('button', { name: /Tạo bản nháp mới/i });
    expect(draftBtn).toBeInTheDocument();
    fireEvent.click(draftBtn);

    expect(defaultProps.onOpenAddRevision).toHaveBeenCalledWith(mockEntityWithImage);
  });

  it('shows read-only notice when canCreateDraft is false for non-producer', () => {
    render(<BibleEntityDetailModal {...defaultProps} isProducer={false} canCreateDraft={false} />);

    expect(screen.getByText(/Chế độ chỉ xem/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /\+ Tạo/i })).not.toBeInTheDocument();
  });

  it('renders image and triggers zoom when image is clicked or zoom button is clicked', () => {
    render(<BibleEntityDetailModal {...defaultProps} />);

    expect(screen.getByTestId('auth-image')).toBeInTheDocument();
    const zoomButton = screen.getByRole('button', { name: /Phóng to ảnh/i });
    fireEvent.click(zoomButton);

    expect(defaultProps.onZoomImage).toHaveBeenCalledWith({
      url: 'https://example.com/tanmuc.png',
      title: 'Tần Mục',
    });
  });

  it('previews a selected Artist file inside Reference Sheet', async () => {
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={mockEntityNoImage}
        rawEntry={undefined}
        isProducer={false}
        isArtist
        canCreateDraft={false}
        onSubmitConceptFile={vi.fn().mockResolvedValue(true)}
      />,
    );

    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    const file = new File(['artwork'], 'concept.jpg', { type: 'image/jpeg' });
    fireEvent.change(input!, { target: { files: [file] } });

    expect(await screen.findByAltText('concept.jpg')).toBeInTheDocument();
    expect(screen.queryByText(/Chưa có ảnh Reference Sheet/i)).not.toBeInTheDocument();
    expectArtworkStatus('Ảnh xem trước · Chưa nộp duyệt');
    fireEvent.click(screen.getByRole('button', { name: /^(huỷ|hủy)$/i }));
    expectArtworkStatus('Chờ bản vẽ');
    expect(screen.queryByAltText('concept.jpg')).not.toBeInTheDocument();
  });

  it('marks the header as not defined while the draft entry is still a stub', () => {
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={{ ...mockEntityNoImage, isStub: true }}
        rawEntry={undefined}
        isProducer={false}
        isArtist
        canCreateDraft={false}
      />,
    );
    expect(screen.getByTestId('stub-badge-detail')).toHaveTextContent('Chưa định nghĩa');
  });

  it('clears the staged photo when switching to another era instead of previewing it as that revision', async () => {
    const draft: BibleEntryRevisionDto = {
      ...mockRawEntry.effectiveRevision!,
      id: 'draft-child',
      stageName: 'Lúc nhỏ',
      reviewStatus: 'Draft',
      isLocked: false,
    };
    const submitted: BibleEntryRevisionDto = {
      ...draft,
      id: 'submitted-adult',
      stageName: 'Trưởng thành',
      reviewStatus: 'ConceptSubmitted',
      conceptImageUrl: 'https://example.com/adult.png',
    };
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isArtist
        canCreateDraft={false}
        rawEntry={{ ...mockRawEntry, effectiveRevision: draft, pendingReviewRevision: submitted }}
        onSubmitConceptFile={vi.fn()}
      />,
    );
    const file = new File(['artwork'], 'child.jpg', { type: 'image/jpeg' });
    fireEvent.change(document.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [file] },
    });
    expect(await screen.findByAltText('child.jpg')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId('variant-selector')).getByRole('button', { name: /Trưởng thành/ }),
    );
    expectArtworkStatus('Đã nộp · Chờ duyệt');
    expect(screen.queryByAltText('child.jpg')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('artwork-preview')).getByTestId('auth-image')).toHaveAttribute(
      'src',
      'https://example.com/adult.png',
    );
  });

  it('shows the stage notes as the art description when the stage kept a description copied from another stage', () => {
    const kid = '15 tuổi: tóc nâu rối, áo bóng rổ cam số 7.';
    const adult = '23 tuổi: tóc ngắn, áo thể thao đen cam.';
    const base: BibleEntryRevisionDto = {
      ...mockRawEntry.effectiveRevision!,
      id: 'rev-default',
      stageName: 'Mặc định',
      artistNotes: kid,
      snapshotJson: JSON.stringify({ Description: kid, Attributes: { artistNotes: kid } }),
    };
    const grown: BibleEntryRevisionDto = {
      ...base,
      id: 'rev-adult',
      stageName: 'Trưởng thành',
      reviewStatus: 'ConceptSubmitted',
      artistNotes: adult,
      snapshotJson: JSON.stringify({ Description: kid, Attributes: { artistNotes: adult } }),
    };
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isArtist
        canCreateDraft={false}
        entity={{ ...defaultProps.entity, description: kid }}
        rawEntry={{
          ...mockRawEntry,
          description: kid,
          defaultStageName: 'Mặc định',
          effectiveRevision: base,
          pendingReviewRevision: grown,
        }}
      />,
    );
    fireEvent.click(
      within(screen.getByTestId('variant-selector')).getByRole('button', { name: /Trưởng thành/ }),
    );
    const summary = screen.getByTestId('bible-spec-column');
    expect(summary).toHaveTextContent('23 tuổi');
    expect(summary).not.toHaveTextContent('15 tuổi');
  });

  it('shows the selected historical submission and restores the review status for the current submission', () => {
    const baseEvent = {
      type: 'ConceptSubmitted' as const,
      eventHash: 'hash',
      createdAt: '2026-10-15T10:00:00Z',
      actorId: 'artist',
      comment: null,
    };
    const currentUrl = 'https://example.com/submission-new.png';
    const pastUrl = 'https://example.com/submission-old.png';
    const submitted: BibleEntryRevisionDto = {
      ...mockRawEntry.effectiveRevision!,
      reviewStatus: 'ConceptSubmitted',
      isLocked: false,
      currentConceptEventId: 'current',
      currentConceptVersionNumber: 2,
      events: [
        { ...baseEvent, id: 'current', imageUrl: currentUrl, conceptVersionNumber: 2 },
        { ...baseEvent, id: 'past', imageUrl: pastUrl, conceptVersionNumber: 1 },
      ],
    };
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isEditor
        canEndorse
        rawEntry={{ ...mockRawEntry, effectiveRevision: submitted }}
      />,
    );
    expectArtworkStatus('Đã nộp · Chờ duyệt');
    expect(screen.getByTestId('concept-version-item-2')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('concept-version-item-1'));
    expectArtworkStatus('Bản đã nộp trước đó');
    expect(within(screen.getByTestId('artwork-preview')).getByTestId('auth-image')).toHaveAttribute(
      'src',
      pastUrl,
    );
    expect(screen.queryByTestId('detail-confirm-btn')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('concept-version-item-2'));
    expectArtworkStatus('Đã nộp · Chờ duyệt');
    expect(within(screen.getByTestId('artwork-preview')).getByTestId('auth-image')).toHaveAttribute(
      'src',
      currentUrl,
    );
  });

  it('renders compact empty state without giant black box when no image exists', () => {
    render(
      <BibleEntityDetailModal {...defaultProps} entity={mockEntityNoImage} rawEntry={undefined} />,
    );

    expect(screen.queryByTestId('auth-image')).not.toBeInTheDocument();
    expect(screen.getByText(/Chưa có bản vẽ/i)).toBeInTheDocument();
    expect(screen.queryByTestId('concept-comments-section')).not.toBeInTheDocument();
    expect(screen.queryByTestId('detail-rework-btn')).not.toBeInTheDocument();

    // For producer, shows action to create revision to add image
    const addImgBtn = screen.getByRole('button', {
      name: /Tạo phiên bản mới để thêm ảnh/i,
    });
    expect(addImgBtn).toBeInTheDocument();

    fireEvent.click(addImgBtn);
    expect(defaultProps.onOpenAddRevision).toHaveBeenCalledWith(mockEntityNoImage);
  });

  it('does not display raw technical hashes or developer IDs to maintain clean creative UI', () => {
    render(<BibleEntityDetailModal {...defaultProps} />);

    // Technical jargon like raw hash and system id are hidden from artists/creators
    expect(screen.queryByText(/Chi tiết kỹ thuật & Mã băm/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mã băm nội dung/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mã định danh hệ thống/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('mock-char-1')).not.toBeInTheDocument();
  });

  it('closes on Escape key press and on close button click', () => {
    render(<BibleEntityDetailModal {...defaultProps} />);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(defaultProps.onClose).toHaveBeenCalledTimes(1);

    const closeBtn = screen.getByRole('button', { name: /Đóng cửa sổ chi tiết/i });
    fireEvent.click(closeBtn);
    expect(defaultProps.onClose).toHaveBeenCalledTimes(2);
  });

  it('renders turnaround gallery thumbnails and switches active view on click (Step 3)', () => {
    const entityWithGallery: BibleEntity = {
      ...mockEntityWithImage,
      gallery: [
        { url: 'https://example.com/side.png', label: 'Góc nghiêng (Side)' },
        { url: 'https://example.com/expr.png', label: 'Biểu cảm vui' },
      ],
    };

    render(<BibleEntityDetailModal {...defaultProps} entity={entityWithGallery} />);

    expect(screen.getByText(/Góc nhìn & Biểu cảm \(2\):/i)).toBeInTheDocument();
    expect(screen.getByText('Góc nghiêng (Side)')).toBeInTheDocument();
    expect(screen.getByText('Biểu cảm vui')).toBeInTheDocument();

    const sideThumb = screen.getByText('Góc nghiêng (Side)');
    fireEvent.click(sideThumb);

    expect(screen.getByText('Tần Mục - Góc nghiêng (Side)')).toBeInTheDocument();
  });

  it('deduplicates revisions with the same variant label', async () => {
    const rev1SameLabel: BibleEntryRevisionDto = {
      id: 'rev-1',
      bibleEntryId: 'ent-1',
      versionNumber: 1,
      summary: 'Bản đầu',
      stageName: 'Lúc nhỏ',
      snapshotJson: '{}',
      contentHash: 'hash-1',
      isInitialVersion: true,
      createdAt: '2026-10-15T08:00:00Z',
    };
    const rawWithMultiRev: BibleEntryDto = {
      ...mockRawEntry,
      effectiveRevision: {
        id: 'rev-2',
        bibleEntryId: 'ent-1',
        versionNumber: 2,
        summary: 'Đặt tên giai đoạn',
        stageName: 'Lúc nhỏ',
        snapshotJson: '{}',
        contentHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        isInitialVersion: false,
        createdAt: '2026-10-15T09:00:00Z',
      },
    };
    vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([
      rev1SameLabel,
      rawWithMultiRev.effectiveRevision!,
    ]);

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        seriesId='ser-1'
        isProducer={false}
        isWriter
        canCreateDraft
        rawEntry={rawWithMultiRev}
      />,
    );

    const variantSelector = screen.getByTestId('variant-selector');
    expect(variantSelector).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByTestId(/^variant-tab-/)).toHaveLength(1));
    expect(screen.getAllByText('Lúc nhỏ').length).toBeGreaterThanOrEqual(1);
    // Must not duplicate with fallback 'Giai đoạn khởi đầu'
    expect(screen.queryByText('Giai đoạn khởi đầu')).not.toBeInTheDocument();
  });

  it('hides the variant bar when the entry has a single variant', () => {
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isArtist
        rawEntry={mockRawEntry}
      />,
    );

    expect(screen.queryByTestId('variant-selector')).not.toBeInTheDocument();
  });

  it('disables rework button when revision is CanonLocked', () => {
    const rawWithLocked: BibleEntryDto = {
      ...mockRawEntry,
      effectiveRevision: {
        id: 'rev-locked',
        bibleEntryId: 'ent-1',
        versionNumber: 2,
        summary: 'Canon đã khoá',
        stageName: 'Mặc định',
        snapshotJson: '{}',
        contentHash: 'abc',
        isInitialVersion: false,
        createdAt: '2026-10-15T09:00:00Z',
        isLocked: true,
        reviewStatus: 'CanonLocked',
        referenceImageUrl: 'https://example.com/sheet.png',
      },
    };

    render(<BibleEntityDetailModal {...defaultProps} rawEntry={rawWithLocked} canEndorse={true} />);

    const reworkBtn = screen.getByTestId('detail-rework-btn');
    expect(reworkBtn).toBeDisabled();
    expect(screen.getAllByText(/Đã khóa Canon|Chính thức/i).length).toBeGreaterThan(0);
  });

  it('renders correct category type badge in header for characters and locations (Bug 1)', () => {
    const { rerender } = render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={{ ...mockEntityWithImage, category: 'characters' }}
      />,
    );
    expect(screen.getByText('Nhân vật')).toBeInTheDocument();

    rerender(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={{ ...mockEntityWithImage, category: 'locations' }}
      />,
    );
    expect(screen.getByText('Bối cảnh & Địa điểm')).toBeInTheDocument();
  });

  it('selects latestSavedRevision immediately without overriding current view (Bug 4)', () => {
    const newRev = {
      id: 'rev-new-submitted',
      bibleEntryId: 'ent-1',
      versionNumber: 3,
      summary: 'Artist nộp concept mới',
      snapshotJson: '{}',
      contentHash: 'hash3',
      stageName: 'Mặc định',
      isInitialVersion: false,
      createdAt: '2026-10-29T10:00:00Z',
      reviewStatus: 'ConceptSubmitted' as const,
      referenceImageUrl: 'https://example.com/new.png',
    };

    render(<BibleEntityDetailModal {...defaultProps} latestSavedRevision={newRev} />);

    expect(screen.getAllByText('v3').length).toBeGreaterThan(0);
    expectArtworkStatus('Đã nộp · Chờ duyệt');
  });

  it('does not close workbench when Escape is pressed while a child modal is open (Bug 2)', () => {
    const childModal = document.createElement('div');
    childModal.setAttribute('data-child-modal', 'true');
    document.body.appendChild(childModal);

    render(<BibleEntityDetailModal {...defaultProps} />);
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(defaultProps.onClose).not.toHaveBeenCalled();
    document.body.removeChild(childModal);
  });

  it('hides empty unset spec fields in read-only mode, never defaulting to "17 tuổi" or "178 cm"', () => {
    const characterWithoutAttributes: BibleEntity = {
      id: 'ent-unset',
      code: 'CHR-999',
      name: 'Nhân vật mới',
      category: 'characters',
      description: 'Mô tả nhân vật',
    };

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={characterWithoutAttributes}
        rawEntry={undefined}
      />,
    );

    // Empty fields are hidden in read-only mode instead of showing "Chưa thiết lập"
    expect(screen.queryByText('Chưa thiết lập')).not.toBeInTheDocument();

    // Absolutely must NOT contain mock strings 17 tuổi or 178 cm
    expect(screen.queryByText('17 tuổi')).not.toBeInTheDocument();
    expect(screen.queryByText('178 cm')).not.toBeInTheDocument();
    expect(screen.queryByText(/Robotic prosthetic arm/i)).not.toBeInTheDocument();
  });

  it('shows the notes section only when the entry has artist notes', () => {
    const base: BibleEntity = {
      id: 'ent-notes',
      code: 'CHR-998',
      name: 'Nhân vật ghi chú',
      category: 'characters',
      description: 'Mô tả',
    };
    const { unmount } = render(
      <BibleEntityDetailModal {...defaultProps} entity={base} rawEntry={undefined} />,
    );
    expect(screen.queryByText('Tóc ngắn, áo choàng xanh')).not.toBeInTheDocument();
    unmount();

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={{ ...base, attributes: { artistNotes: 'Tóc ngắn, áo choàng xanh' } } as BibleEntity}
        rawEntry={undefined}
      />,
    );
    expect(screen.getByText('Tóc ngắn, áo choàng xanh')).toBeInTheDocument();
  });

  it('opens optional notes on demand and saves a draft without replacing the description', async () => {
    const onSaveSpecFields = vi.fn().mockResolvedValue(true);
    const characterWithoutAttributes: BibleEntity = {
      id: 'ent-inline',
      code: 'CHR-998',
      name: 'Nhân vật nhập nhanh',
      category: 'characters',
      description: 'Cầu thủ số 11 của đội.',
      attributes: { height: '178 cm' },
    };

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isWriter
        canCreateDraft
        entity={characterWithoutAttributes}
        rawEntry={undefined}
        onSaveSpecFields={onSaveSpecFields}
      />,
    );

    const specs = screen.getByTestId('bible-spec-column');
    expect(within(specs).getByText(characterWithoutAttributes.description)).toBeInTheDocument();
    expect(within(specs).queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(within(specs).getByRole('button', { name: 'Sửa ghi chú' }));
    fireEvent.change(screen.getByTestId('spec-input-artistNotes'), {
      target: { value: 'Tóc ngắn, áo choàng xanh' },
    });
    fireEvent.click(screen.getByTestId('save-spec-inline-btn'));

    await waitFor(() => expect(onSaveSpecFields).toHaveBeenCalledTimes(1));
    const [entityArg, attrs] = onSaveSpecFields.mock.calls[0];
    expect(entityArg.id).toBe('ent-inline');
    expect(entityArg.description).toBe(characterWithoutAttributes.description);
    // Giữ trường cũ, thêm trường mới
    expect(attrs).toMatchObject({
      artistNotes: 'Tóc ngắn, áo choàng xanh',
      height: '178 cm',
    });
    // Không gửi nhãn hiển thị "Mặc định" (BE coi là đổi variant_label → 409)
    expect(onSaveSpecFields.mock.calls[0][2]).not.toBe('Mặc định');
    // Gửi id phiên bản đang sửa để BE giữ đúng biến thể khi có nhiều biến thể
    expect(onSaveSpecFields.mock.calls[0]).toHaveLength(5);
  });

  it('updates the description with the notes when the description was copied from the notes', async () => {
    const onSaveSpecFields = vi.fn().mockResolvedValue(true);
    const copied = '15 tuổi: tóc nâu rối, áo bóng rổ cam số 7.';
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isWriter
        canCreateDraft
        rawEntry={undefined}
        entity={{
          id: 'ent-stage',
          code: 'CHR-997',
          name: 'HARUTO',
          category: 'characters',
          description: copied,
          attributes: { artistNotes: copied },
        }}
        onSaveSpecFields={onSaveSpecFields}
      />,
    );

    const specs = screen.getByTestId('bible-spec-column');
    fireEvent.click(within(specs).getByRole('button', { name: 'Sửa ghi chú' }));
    fireEvent.change(screen.getByTestId('spec-input-artistNotes'), {
      target: { value: '23 tuổi: tóc ngắn, áo thể thao đen cam.' },
    });
    fireEvent.click(screen.getByTestId('save-spec-inline-btn'));

    await waitFor(() => expect(onSaveSpecFields).toHaveBeenCalledTimes(1));
    expect(onSaveSpecFields.mock.calls[0][0].description).toBe(
      '23 tuổi: tóc ngắn, áo thể thao đen cam.',
    );
  });

  it('shows matching descriptions and notes once and keeps editing unavailable to Editor', () => {
    const description = 'Tóc đen, áo bóng rổ số 11.';
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        workspaceRole='EDITOR'
        canCreateDraft
        rawEntry={undefined}
        entity={{
          ...defaultProps.entity,
          description,
          attributes: { artistNotes: description },
          isVisualDesign: true,
        }}
        onSaveSpecFields={vi.fn()}
      />,
    );

    const specs = screen.getByTestId('bible-spec-column');
    expect(within(specs).getAllByText(description)).toHaveLength(1);
    expect(within(specs).queryByTestId('spec-edit-artistNotes')).not.toBeInTheDocument();
  });

  it('renders location specifications and concept art labels instead of character fields for locations', () => {
    const locationEntity: BibleEntity = {
      id: 'ent-loc',
      code: 'LOC-002',
      name: 'Hệ thống hang động ngầm',
      category: 'locations',
      subtitle: 'Hang động cổ xưa',
      description: 'Cầu đá cổ bị gãy nhịp, vực sâu không đáy.',
    };

    render(
      <BibleEntityDetailModal {...defaultProps} entity={locationEntity} rawEntry={undefined} />,
    );

    // Must NOT render Character age field
    expect(screen.queryByText('Độ tuổi:')).not.toBeInTheDocument();
    expect(screen.queryByText('17 tuổi')).not.toBeInTheDocument();
    expect(screen.queryByText('178 cm')).not.toBeInTheDocument();

    // Artwork view without a lock button
    expect(screen.getByTestId('bible-artwork-column')).toBeInTheDocument();
    expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();
  });

  it('renders artwork beside versions and audit history', async () => {
    const rev1: BibleEntryRevisionDto = {
      id: 'rev-v1',
      bibleEntryId: mockEntityWithImage.id,
      versionNumber: 1,
      summary: 'Initial draft',
      snapshotJson: '{}',
      contentHash: 'hash1',
      reviewStatus: 'Draft',
      isLocked: false,
      isInitialVersion: true,
      referenceImageUrl: '/api/series/ser-1/bible/assets/hash-v1',
      stageName: 'Mặc định',
      createdAt: '2026-10-01T00:00:00Z',
    };

    const rev2: BibleEntryRevisionDto = {
      id: 'rev-v2',
      bibleEntryId: mockEntityWithImage.id,
      versionNumber: 2,
      summary: 'Concept submitted',
      snapshotJson: '{}',
      contentHash: 'hash2',
      reviewStatus: 'ConceptSubmitted',
      isLocked: false,
      isInitialVersion: false,
      referenceImageUrl: '/api/series/ser-1/bible/assets/hash-v2',
      stageName: 'Mặc định',
      createdAt: '2026-10-15T00:00:00Z',
    };

    vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([rev1, rev2]);

    const entryWithTwoRevisions: BibleEntryDto = {
      id: mockEntityWithImage.id,
      seriesBibleId: 'sb-1',
      code: mockEntityWithImage.code,
      name: mockEntityWithImage.name,
      description: mockEntityWithImage.description,
      detailsJson: '{}',
      category: 'Character',
      priority: 'Standard',
      strictCheck: false,
      isActive: true,
      effectiveRevision: rev2,
      createdAt: '2026-10-01T00:00:00Z',
    };

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        seriesId='ser-1'
        entity={mockEntityWithImage}
        rawEntry={entryWithTwoRevisions}
        latestSavedRevision={rev2}
      />,
    );

    // Hai phiên bản của cùng một biến thể: không cần thanh biến thể
    expect(screen.queryByTestId('variant-selector')).not.toBeInTheDocument();

    expect(screen.getByTestId('auth-image')).toBeInTheDocument();

    expect(await screen.findByTestId('bible-versions-card')).toHaveTextContent('Phiên bản');
    expect(screen.getByTestId('artist-entry-history')).toHaveTextContent('Lịch sử duyệt');
  });

  it('renders conceptImageUrl and chronological events in the audit trail when available', () => {
    const revWithEvents = {
      id: 'rev-with-events-1',
      bibleEntryId: mockEntityWithImage.id,
      versionNumber: 2,
      summary: 'Revision with events',
      snapshotJson: '{}',
      contentHash: 'hash-events-1234567890',
      stageName: 'Mặc định',
      isInitialVersion: false,
      createdAt: '2026-11-02T10:00:00Z',
      isLocked: false,
      reviewStatus: 'ConceptSubmitted' as const,
      conceptImageUrl: 'https://example.com/concept-special.png',
      events: [
        {
          id: 'evt-1',
          type: 'Created' as const,
          actorId: null,
          comment: null,
          imageUrl: null,
          eventHash: 'hash-created-event',
          createdAt: '2026-11-02T09:00:00Z',
        },
        {
          id: 'evt-2',
          type: 'ConceptSubmitted' as const,
          actorId: 'artist-1',
          comment: 'Bản vẽ chi tiết phục trang',
          imageUrl: 'https://example.com/concept-special.png',
          eventHash: 'hash-concept-event',
          createdAt: '2026-11-02T10:00:00Z',
        },
      ],
    };

    const entryWithEvents: BibleEntryDto = {
      id: mockEntityWithImage.id,
      seriesBibleId: 'sb-1',
      code: mockEntityWithImage.code,
      name: mockEntityWithImage.name,
      description: mockEntityWithImage.description,
      detailsJson: '{}',
      category: 'Character',
      priority: 'Standard',
      strictCheck: false,
      isActive: true,
      effectiveRevision: revWithEvents,
      createdAt: '2026-10-01T00:00:00Z',
    };

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        entity={mockEntityWithImage}
        rawEntry={entryWithEvents}
        latestSavedRevision={revWithEvents}
      />,
    );

    // Verify Audit Trail has the real event items
    const history = screen.getByTestId('artist-entry-history');
    expect(within(history).getByText('Lịch sử duyệt')).toBeInTheDocument();
    expect(
      within(history).getByText(/Đã nộp bản vẽ.*Bản vẽ chi tiết phục trang/),
    ).toBeInTheDocument();
  });

  describe('workbench Writer ↔ Artist (sidebar, trạng thái, đặc tả theo danh mục)', () => {
    const draftEntry: BibleEntryDto = {
      ...mockRawEntry,
      category: 1,
      detailsJson: JSON.stringify({
        age: '17',
        artistNotes: 'tóc ngắn rối, không đeo kính',
      }),
      effectiveRevision: {
        ...mockRawEntry.effectiveRevision!,
        isLocked: false,
        lockedAt: null,
        reviewStatus: 'Draft',
      },
    };

    it('renders one unified character notes field without a completion counter', () => {
      render(<BibleEntityDetailModal {...defaultProps} rawEntry={draftEntry} />);

      expect(screen.getByText('tóc ngắn rối, không đeo kính')).toBeInTheDocument();
      expect(screen.queryByText('17')).not.toBeInTheDocument();
      expect(screen.queryByTestId('spec-completeness')).not.toBeInTheDocument();
      expect(screen.queryByText('Turnaround trước / nghiêng / sau')).not.toBeInTheDocument();
      expect(screen.getByTestId('bible-workbench-primary')).toHaveClass('order-1');
      // Chỉ một phiên bản thì không cần thẻ phiên bản.
      expect(screen.queryByTestId('bible-workbench-sidebar')).not.toBeInTheDocument();
      expect(screen.queryByTestId('bible-versions-card')).not.toBeInTheDocument();
    });

    it('keeps the variant bar for a Writer and the comment box always visible', () => {
      render(<BibleEntityDetailModal {...defaultProps} isProducer={false} isWriter />);

      expect(screen.getByTestId('variant-selector')).toHaveAccessibleName('Biến thể nhân vật');
      expect(screen.queryByTestId('bible-workbench-sidebar')).not.toBeInTheDocument();

      // Ô nhận xét luôn hiện cạnh bản vẽ, không cần bấm vào ảnh.
      const comments = screen.getByTestId('bible-comments-column');
      expect(within(comments).getByTestId('concept-comments-section')).toBeInTheDocument();
      expect(within(comments).getByTestId('create-concept-comment-btn')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('shows concept comments read-only to a Producer without a series craft role (§5.1)', () => {
      render(<BibleEntityDetailModal {...defaultProps} />);

      const comments = screen.getByTestId('bible-comments-column');
      expect(within(comments).getByTestId('concept-comments-section')).toBeInTheDocument();
      expect(within(comments).queryByTestId('create-concept-comment-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('detail-toggle-crowd-btn')).not.toBeInTheDocument();
    });

    it('shows the artwork status for Artist on a Draft visual entry', () => {
      localStorage.setItem(
        'activeWorkspace',
        JSON.stringify({ id: 'ws-1', currentUserRole: 'ARTIST' }),
      );
      render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isArtist
          rawEntry={draftEntry}
        />,
      );

      expectArtworkStatus('Ảnh tham chiếu · Chưa nộp duyệt');
      expect(screen.getByTestId('artist-entry-next-step')).not.toHaveTextContent(
        'Đang chờ Writer và Editor',
      );
      expect(screen.getByTestId('bible-status-strip')).not.toHaveTextContent('Đang chờ');
      localStorage.removeItem('activeWorkspace');
    });

    it.each(['ARTIST', 'PRODUCER', 'WRITER', 'EDITOR', 'LETTERER'])(
      'shows the visual workbench for %s with its existing comment permissions',
      async (workspaceRole) => {
        vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([]);
        vi.spyOn(bibleService, 'getEntryUsages').mockResolvedValue([
          {
            chapterId: 'c3',
            chapterNumber: 3,
            chapterTitle: 'Biến cố',
            lineCount: 1,
            isScriptFrozen: false,
            isCanonSatisfied: false,
          },
        ]);
        render(
          <BibleEntityDetailModal
            {...defaultProps}
            seriesId='ser-1'
            isProducer={false}
            workspaceRole={workspaceRole}
            canCreateDraft={false}
            rawEntry={draftEntry}
          />,
        );

        const chapters = await screen.findByTestId('artist-entry-chapters');
        expect(await within(chapters).findByText('Biến cố')).toBeInTheDocument();
        const deck = screen.getByTestId('bible-control-deck');
        expect(within(deck).getByText(/Chương 3/)).toBeInTheDocument();
        expectArtworkStatus('Ảnh tham chiếu · Chưa nộp duyệt');
        const specs = screen.getByTestId('bible-spec-column');
        expect(within(specs).getByText('Ghi chú của Writer')).toBeInTheDocument();
        expect(within(specs).getByTestId('bible-entry-summary')).toHaveTextContent(
          draftEntry.description!,
        );
        expect(screen.getByTestId('bible-artwork-column')).toBeInTheDocument();
        // "Việc cần làm tiếp" chỉ cho người vẽ.
        if (workspaceRole === 'ARTIST') {
          expect(screen.getByTestId('artist-entry-next-step')).toBeInTheDocument();
        } else {
          expect(screen.queryByTestId('artist-entry-next-step')).not.toBeInTheDocument();
        }
        const comments = screen.getByTestId('bible-comments-column');
        expect(within(comments).getByTestId('concept-comments-section')).toBeInTheDocument();
        const composer = within(comments).queryByTestId('create-concept-comment-btn');
        if (['ARTIST', 'LETTERER', 'PRODUCER'].includes(workspaceRole)) {
          expect(composer).not.toBeInTheDocument();
        } else {
          expect(composer).toBeInTheDocument();
        }
        if (workspaceRole === 'ARTIST') {
          expect(screen.queryByTestId('artist-entry-info')).not.toBeInTheDocument();
          expect(screen.queryByTestId('bible-workbench-sidebar')).not.toBeInTheDocument();
        }
      },
    );

    it('treats BE category 3 as a Prop (visual, lockable) even though the list tab groups it with terminology', () => {
      render(
        <BibleEntityDetailModal
          {...defaultProps}
          entity={{ ...mockEntityNoImage, category: 'terminology', isVisualDesign: true }}
          rawEntry={{ ...draftEntry, category: 3, detailsJson: '{}' }}
        />,
      );

      expect(screen.getByTestId('bible-artwork-column')).toBeInTheDocument();
    });

    it('hides the artwork column for text-only entries', () => {
      render(
        <BibleEntityDetailModal
          {...defaultProps}
          entity={{ ...mockEntityNoImage, category: 'terminology' }}
          rawEntry={{ ...draftEntry, category: 4, detailsJson: '{}' }}
        />,
      );

      expect(screen.queryByTestId('bible-artwork-column')).toBeNull();
    });

    it('lists script usages without a redundant Gate explanation', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([]);
      vi.spyOn(bibleService, 'getEntryUsages').mockResolvedValue([
        {
          chapterId: 'c1',
          chapterNumber: 1,
          chapterTitle: 'Mở đầu',
          lineCount: 2,
          isScriptFrozen: true,
          isCanonSatisfied: true,
        },
        {
          chapterId: 'c3',
          chapterNumber: 3,
          chapterTitle: 'Biến cố',
          lineCount: 1,
          isScriptFrozen: false,
          isCanonSatisfied: false,
        },
      ]);
      render(<BibleEntityDetailModal {...defaultProps} seriesId='ser-1' rawEntry={draftEntry} />);

      expect(await screen.findByText('Biến cố')).toBeInTheDocument();
      expect(screen.getByText('Đạt chuẩn')).toBeInTheDocument();
      expect(screen.getByText('Chưa khoá Canon')).toBeInTheDocument();
      expect(screen.queryByText(/bị chặn ở Gate 1/)).not.toBeInTheDocument();
    });

    it('does not render the redundant same-category navigator', () => {
      const onSelectEntity = vi.fn();
      const other = {
        ...mockEntityNoImage,
        id: 'ent-2',
        code: 'CHR-002',
        name: 'Lão Mã',
        category: mockEntityWithImage.category,
      };
      render(
        <BibleEntityDetailModal
          {...defaultProps}
          entities={[mockEntityWithImage, other]}
          onSelectEntity={onSelectEntity}
        />,
      );

      expect(screen.queryByRole('button', { name: /Lão Mã/ })).not.toBeInTheDocument();
      expect(onSelectEntity).not.toHaveBeenCalled();
    });
  });

  describe('Khóa Canon & Duyệt thiết kế (2026-11-04 Handoff & Breaking changes)', () => {
    it('Editor tự nộp concept chỉ thấy nút khoá khi Series cho tác giả solo tự duyệt', () => {
      const ownSubmitted: BibleEntryRevisionDto = {
        ...mockRawEntry.effectiveRevision!,
        reviewStatus: 'ConceptSubmitted',
        isLocked: false,
        artistUserId: 'editor-solo',
      };
      const props = {
        ...defaultProps,
        isProducer: false,
        isEditor: true,
        canEndorse: true,
        currentUserId: 'editor-solo',
        rawEntry: { ...mockRawEntry, effectiveRevision: ownSubmitted },
      };
      const { rerender } = render(<BibleEntityDetailModal {...props} />);
      expect(screen.queryByTestId('detail-confirm-btn')).not.toBeInTheDocument();

      rerender(<BibleEntityDetailModal {...props} allowSoloCreatorReview />);
      expect(screen.getByTestId('detail-confirm-btn')).toBeInTheDocument();
    });

    it('không cho Producer khoá Canon ở bất kỳ trạng thái duyệt nào', () => {
      const baseRev: BibleEntryRevisionDto = {
        id: 'rev-test-lock',
        bibleEntryId: mockEntityWithImage.id,
        versionNumber: 1,
        summary: 'Bản vẽ',
        snapshotJson: '{}',
        contentHash: 'hash-test-lock-12345',
        stageName: 'Mặc định',
        isInitialVersion: true,
        createdAt: '2026-11-04T10:00:00Z',
        reviewStatus: 'Draft',
        referenceImageUrl: 'https://example.com/concept.png',
      };

      const makeEntry = (rev: BibleEntryRevisionDto): BibleEntryDto => ({
        id: mockEntityWithImage.id,
        seriesBibleId: 'sb-1',
        code: mockEntityWithImage.code,
        name: mockEntityWithImage.name,
        description: mockEntityWithImage.description,
        detailsJson: '{}',
        category: 'Character',
        priority: 'Standard',
        strictCheck: false,
        isActive: true,
        effectiveRevision: rev,
        createdAt: '2026-10-01T00:00:00Z',
      });

      // 1. Khi Draft: không có nút khóa Canon
      const { rerender } = render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={true}
          entity={mockEntityWithImage}
          rawEntry={makeEntry(baseRev)}
          latestSavedRevision={baseRev}
        />,
      );
      expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();

      // 2. Khi ConceptSubmitted: không có nút khóa Canon
      const conceptRev: BibleEntryRevisionDto = { ...baseRev, reviewStatus: 'ConceptSubmitted' };
      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={true}
          entity={mockEntityWithImage}
          rawEntry={makeEntry(conceptRev)}
          latestSavedRevision={conceptRev}
        />,
      );
      expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();

      // 3. Khi ReworkRequired: không có nút khóa Canon
      const reworkRev: BibleEntryRevisionDto = { ...baseRev, reviewStatus: 'ReworkRequired' };
      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={true}
          entity={mockEntityWithImage}
          rawEntry={makeEntry(reworkRev)}
          latestSavedRevision={reworkRev}
        />,
      );
      expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();

      // 4. Producer never sees confirm/lock per Q20/Q22
      const conceptRevProducer: BibleEntryRevisionDto = {
        ...baseRev,
        reviewStatus: 'ConceptSubmitted',
      };
      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={true}
          entity={mockEntityWithImage}
          rawEntry={makeEntry(conceptRevProducer)}
          latestSavedRevision={conceptRevProducer}
        />,
      );
      expect(screen.queryByTestId('detail-lock-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('detail-confirm-btn')).not.toBeInTheDocument();
    });

    it('vô hiệu hóa nút Duyệt thiết kế khi revision đang ReworkRequired', () => {
      const reworkRev: BibleEntryRevisionDto = {
        id: 'rev-rework',
        bibleEntryId: mockEntityWithImage.id,
        versionNumber: 1,
        summary: 'Bản vẽ cần sửa',
        snapshotJson: '{}',
        contentHash: 'hash-rework-123',
        stageName: 'Mặc định',
        isInitialVersion: true,
        createdAt: '2026-11-04T10:00:00Z',
        isLocked: false,
        reviewStatus: 'ReworkRequired',
        referenceImageUrl: 'https://example.com/concept.png',
      };

      const reworkEntry: BibleEntryDto = {
        id: mockEntityWithImage.id,
        seriesBibleId: 'sb-1',
        code: mockEntityWithImage.code,
        name: mockEntityWithImage.name,
        description: mockEntityWithImage.description,
        detailsJson: '{}',
        category: 'Character',
        priority: 'Standard',
        strictCheck: false,
        isActive: true,
        effectiveRevision: reworkRev,
        createdAt: '2026-10-01T00:00:00Z',
      };

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          canEndorse={true}
          entity={mockEntityWithImage}
          rawEntry={reworkEntry}
          latestSavedRevision={reworkRev}
        />,
      );

      const confirmBtn = screen.getByTestId('detail-confirm-btn');
      expect(confirmBtn).toBeDisabled();
      expect(confirmBtn).toHaveAttribute(
        'title',
        'Bản vẽ đang cần sửa; Artist phải nộp lại trước khi duyệt',
      );
    });

    it('không bị lỗi crash khi revision từ backend chỉ có stageName hoặc thiếu variantLabel', async () => {
      const revWithoutVariantLabel: BibleEntryRevisionDto = {
        id: 'rev-no-label',
        bibleEntryId: mockEntityWithImage.id,
        versionNumber: 1,
        summary: 'Khởi tạo mục Luffy (Version 1)',
        snapshotJson: '{}',
        contentHash: 'hash-luffy',
        stageName: null,
        isInitialVersion: true,
        createdAt: '2026-11-18T10:00:00Z',
        isLocked: false,
        reviewStatus: 'Draft',
      };

      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([revWithoutVariantLabel]);

      const entryWithoutVariantLabel: BibleEntryDto = {
        ...mockRawEntry,
        effectiveRevision: revWithoutVariantLabel,
      };

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          seriesId='ser-1'
          isWriter
          canCreateDraft
          rawEntry={entryWithoutVariantLabel}
          latestSavedRevision={revWithoutVariantLabel}
        />,
      );

      expect(screen.getByTestId('bible-entity-workbench')).toBeInTheDocument();
      expect(await screen.findAllByText('Mặc định')).not.toHaveLength(0);
    });

    it('hiển thị nút Yêu cầu vẽ lại và Yêu cầu sửa thông tin cho Editor', async () => {
      const conceptRev: BibleEntryRevisionDto = {
        id: 'rev-concept',
        bibleEntryId: mockEntityWithImage.id,
        versionNumber: 1,
        summary: 'Bản vẽ concept',
        snapshotJson: '{}',
        contentHash: 'hash-concept-123',
        stageName: 'Mặc định',
        isInitialVersion: true,
        createdAt: '2026-11-04T10:00:00Z',
        isLocked: false,
        reviewStatus: 'ConceptSubmitted',
        referenceImageUrl: 'https://example.com/concept.png',
      };

      const conceptEntry: BibleEntryDto = {
        id: mockEntityWithImage.id,
        seriesBibleId: 'sb-1',
        code: mockEntityWithImage.code,
        name: mockEntityWithImage.name,
        description: mockEntityWithImage.description,
        detailsJson: '{}',
        category: 'Character',
        priority: 'Standard',
        strictCheck: false,
        isActive: true,
        effectiveRevision: conceptRev,
        createdAt: '2026-10-01T00:00:00Z',
      };

      const mockToast = vi.fn();
      const mockRework = vi.fn();
      const addCommentSpy = vi
        .spyOn(bibleService, 'createConceptComment')
        .mockResolvedValue({ id: 'c-1', body: 'test' } as any);

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='series-123'
          isEditor={true}
          isProducer={false}
          canEndorse={true}
          canRequestRework={true}
          entity={mockEntityWithImage}
          rawEntry={conceptEntry}
          latestSavedRevision={conceptRev}
          onRequestRework={mockRework}
          onShowToast={mockToast}
        />,
      );

      // Verify artwork rework button
      const artworkBtn = screen.getByTestId('detail-rework-btn');
      expect(artworkBtn).toBeInTheDocument();
      expect(artworkBtn.textContent).toContain('Yêu cầu vẽ lại');

      fireEvent.click(artworkBtn);
      expect(mockRework).toHaveBeenCalledWith(mockEntityWithImage, conceptRev);
      expectArtworkStatus('Đã nộp · Chờ duyệt');

      // Yêu cầu sửa đặc tả bị gỡ: không có đường BE khi chưa có bản concept.
      expect(screen.queryByTestId('detail-request-info-btn')).not.toBeInTheDocument();
      expect(addCommentSpy).not.toHaveBeenCalled();
    });
  });

  describe('Bible Stub Definition in Detail Workbench', () => {
    const stubEntity: BibleEntity = {
      id: 'stub-detail-1',
      code: 'HAC_Y',
      name: 'Hắc Y Nhân',
      category: 'characters',
      subtitle: '',
      description: '',
      isStub: true,
    };

    it('offers "Định nghĩa" modal with read-only name and AI draft to Writer while blocking normal revision/spec bypass', async () => {
      const defineSpy = vi
        .spyOn(bibleService, 'defineBibleEntry')
        .mockResolvedValueOnce({ id: 'stub-detail-1', isStub: false } as any);
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([]);
      vi.spyOn(bibleService, 'getEntryUsages').mockResolvedValue([]);

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          entity={stubEntity}
          rawEntry={undefined}
          seriesId='series-123'
          isProducer={false}
          isWriter={true}
          canCreateDraft={true}
          onSaveSpecFields={vi.fn()}
        />,
      );

      // Offers "Định nghĩa", hides create-revision / new-variant / inline-spec / upload-sheet actions
      const defineBtn = screen.getByTestId('detail-define-stub-btn');
      expect(defineBtn).toHaveTextContent('Định nghĩa');
      expect(screen.queryByRole('button', { name: /Tạo bản nháp mới/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId('add-new-variant-btn')).not.toBeInTheDocument();
      expect(screen.queryByTestId('spec-input-age')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Tải lên Model Sheet/i }),
      ).not.toBeInTheDocument();

      fireEvent.click(defineBtn);

      expect(screen.getByTestId('define-entity-name-readonly')).toHaveTextContent('Hắc Y Nhân');
      expect(screen.getByRole('button', { name: /Soạn nháp/i })).toBeInTheDocument();

      fireEvent.change(screen.getByTestId('define-entity-description-input'), {
        target: { value: 'Nhân vật bí ẩn mặc áo choàng đen.' },
      });
      fireEvent.click(screen.getByTestId('save-define-stub-btn'));

      await waitFor(() => {
        expect(defineSpy).toHaveBeenCalledWith('series-123', 'stub-detail-1', {
          name: 'Hắc Y Nhân',
          description: 'Nhân vật bí ẩn mặc áo choàng đen.',
          artistNotes: 'Nhân vật bí ẩn mặc áo choàng đen.',
          detailsJson: JSON.stringify({ artistNotes: 'Nhân vật bí ẩn mặc áo choàng đen.' }),
          stageName: 'Mặc định',
          variantLabel: 'Mặc định',
        });
      });
    });

    it('hides both "Định nghĩa" and create-revision actions when non-Writer views a stub', () => {
      render(
        <BibleEntityDetailModal
          {...defaultProps}
          entity={stubEntity}
          rawEntry={undefined}
          seriesId='series-123'
          isProducer={true}
          isWriter={false}
          canCreateDraft={false}
        />,
      );

      expect(screen.queryByTestId('detail-define-stub-btn')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Tạo phiên bản mới/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Tạo bản nháp mới/i })).not.toBeInTheDocument();
      expect(screen.queryByTestId('add-new-variant-btn')).not.toBeInTheDocument();
    });
  });

  it('Writer xác nhận tạo hình bản concept đang chờ (Q20) và Editor thấy dấu xác nhận', async () => {
    const submitted: BibleEntryRevisionDto = {
      id: 'rev-endorse',
      bibleEntryId: mockEntityWithImage.id,
      versionNumber: 2,
      summary: 'Concept',
      snapshotJson: '{}',
      contentHash: 'hash-endorse',
      stageName: 'Mặc định',
      isInitialVersion: false,
      createdAt: '2026-11-02T10:00:00Z',
      isLocked: false,
      reviewStatus: 'ConceptSubmitted',
      conceptImageUrl: 'https://example.com/concept.png',
    };
    const entry: BibleEntryDto = { ...mockRawEntry, effectiveRevision: submitted };
    vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([submitted]);
    const endorse = vi.spyOn(bibleService, 'endorseRevision').mockResolvedValue({
      ...submitted,
      writerEndorsement: { endorsed: true, endorsedByName: 'Writer A' },
    });

    const { unmount } = render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isWriter
        seriesId='ser-1'
        rawEntry={entry}
        latestSavedRevision={submitted}
      />,
    );
    fireEvent.click(screen.getByTestId('detail-writer-endorse-btn'));
    await waitFor(() => expect(endorse).toHaveBeenCalledWith('ser-1', 'rev-endorse', true));
    await waitFor(() =>
      expect(screen.getByTestId('detail-writer-endorse-btn')).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    unmount();

    const endorsed = { ...submitted, writerEndorsement: { endorsed: true } };
    vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([endorsed]);
    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isEditor
        canEndorse
        seriesId='ser-1'
        rawEntry={{ ...entry, effectiveRevision: endorsed }}
        latestSavedRevision={endorsed}
      />,
    );
    expect(screen.queryByTestId('detail-writer-endorse-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('detail-writer-endorsed-badge')).toBeInTheDocument();
  });
  it('TASK-44.7: hồ sơ mục không có form giao cho Editor, Artist khác người được giao bị chặn nộp', async () => {
    const rework: BibleEntryRevisionDto = {
      id: 'rev-rework',
      bibleEntryId: mockEntityWithImage.id,
      versionNumber: 3,
      summary: 'Sửa áo',
      snapshotJson: '{}',
      contentHash: 'hash-rework',
      stageName: 'Mặc định',
      isInitialVersion: false,
      createdAt: '2026-11-02T10:00:00Z',
      isLocked: false,
      reviewStatus: 'ReworkRequired',
      conceptImageUrl: 'https://example.com/concept.png',
    };
    const entry: BibleEntryDto = {
      ...mockRawEntry,
      effectiveRevision: rework,
      assignedArtistUserId: 'artist-a',
      assignmentDueDate: '2026-12-20',
    };
    vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([rework]);
    vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue([
      {
        userId: 'artist-a',
        displayName: 'Họa sĩ A',
        heldWorkTypes: ['Artwork'],
        openTaskCount: 0,
        isEligible: true,
        blockedReason: null,
      },
      {
        userId: 'artist-b',
        displayName: 'Họa sĩ B',
        heldWorkTypes: ['Artwork'],
        openTaskCount: 0,
        isEligible: true,
        blockedReason: null,
      },
    ]);
    const assign = vi.spyOn(bibleService, 'assignDesign').mockResolvedValue([
      {
        entryId: entry.id,
        revisionId: 'rev-rework',
        assignedArtistUserId: 'artist-b',
        assignmentDueDate: '2026-12-24',
      },
    ]);
    // TASK-44.8 (Q-c): design-queue trả chương đang chờ thời kỳ này kèm hạn chương.
    vi.spyOn(bibleService, 'getBibleDesignQueue').mockResolvedValue([
      {
        entryId: entry.id,
        code: 'CHR-1',
        name: entry.name,
        category: entry.category,
        revisionId: 'rev-rework',
        reviewStatus: 'ReworkRequired',
        updatedAt: '2026-12-01T00:00:00Z',
        waitingChapterNumbers: [3],
        earliestWaitingDueDate: '2027-01-15',
      },
    ]);

    const { unmount } = render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isEditor
        seriesId='ser-1'
        rawEntry={entry}
        latestSavedRevision={rework}
      />,
    );
    // Editor giao người vẽ ở tab Quản lý sản xuất, hồ sơ mục không còn form giao.
    expect(await screen.findByTestId('bible-comments-column')).toBeInTheDocument();
    expect(screen.queryByTestId('detail-design-assignment')).not.toBeInTheDocument();
    expect(screen.queryByTestId('detail-assign-era')).not.toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
    unmount();

    render(
      <BibleEntityDetailModal
        {...defaultProps}
        isProducer={false}
        isArtist
        currentUserId='artist-b'
        seriesId='ser-1'
        rawEntry={entry}
        latestSavedRevision={rework}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId('detail-artist-not-assignee')).toHaveTextContent('Họa sĩ A'),
    );
    expect(screen.getByTestId('detail-artist-rework-btn')).toBeDisabled();
    expect(screen.queryByTestId('detail-assign-entry')).not.toBeInTheDocument();
  });

  describe('Q53: xoá bản và thời kỳ Mặc định', () => {
    const lockedRev = (
      id: string,
      stageName: string,
      createdAt: string,
    ): BibleEntryRevisionDto => ({
      id,
      bibleEntryId: 'ent-1',
      versionNumber: 1,
      summary: stageName,
      snapshotJson: '{}',
      contentHash: `hash-${id}`,
      stageName,
      isInitialVersion: id === 'rev-kid',
      createdAt,
      isLocked: true,
      reviewStatus: 'CanonLocked',
      lockedAt: createdAt,
    });
    const kid = lockedRev('rev-kid', 'Lúc nhỏ', '2026-11-01T00:00:00Z');
    const adult = lockedRev('rev-adult', 'Trưởng thành', '2026-11-05T00:00:00Z');
    const entry: BibleEntryDto = {
      ...mockRawEntry,
      effectiveRevision: kid,
      defaultStageName: 'Lúc nhỏ',
    };

    const openAdultEra = async () => {
      await waitFor(() => expect(screen.getAllByTestId(/^variant-tab-/).length).toBe(2));
      const adultTab = screen
        .getAllByTestId(/^variant-tab-/)
        .find((tab) => tab.textContent?.includes('Trưởng thành'))!;
      fireEvent.click(adultTab);
    };

    it('Writer đặt thời kỳ khác làm Mặc định và xoá bản của thời kỳ đó', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([kid, adult]);
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const onSetDefaultStage = vi.fn().mockResolvedValue(undefined);
      const onDeleteRevision = vi.fn().mockResolvedValue(undefined);

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isWriter
          canCreateDraft
          seriesId='ser-1'
          rawEntry={entry}
          onSetDefaultStage={onSetDefaultStage}
          onDeleteRevision={onDeleteRevision}
        />,
      );

      await waitFor(() => expect(screen.getAllByTestId(/^variant-tab-/).length).toBe(2));
      const defaultTab = screen
        .getAllByTestId(/^variant-tab-/)
        .find((tab) => tab.textContent?.includes('Lúc nhỏ'))!;
      expect(within(defaultTab).getByText('Mặc định')).toBeInTheDocument();
      expect(screen.queryByTestId('set-default-era-btn')).not.toBeInTheDocument();

      await openAdultEra();
      fireEvent.click(screen.getByTestId('set-default-era-btn'));
      await waitFor(() =>
        expect(onSetDefaultStage).toHaveBeenCalledWith(mockEntityWithImage, 'Trưởng thành'),
      );

      fireEvent.click(screen.getByTestId('delete-revision-btn-rev-adult'));
      await waitFor(() =>
        expect(onDeleteRevision).toHaveBeenCalledWith(
          mockEntityWithImage,
          expect.objectContaining({ id: 'rev-adult' }),
        ),
      );
    });

    it('Editor không thấy nút xoá bản hay đặt Mặc định', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([kid, adult]);

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isEditor
          seriesId='ser-1'
          rawEntry={entry}
          onSetDefaultStage={vi.fn()}
          onDeleteRevision={vi.fn()}
        />,
      );

      await openAdultEra();
      expect(screen.queryByTestId('era-actions')).not.toBeInTheDocument();
    });
  });

  describe('AI Model Sheet button & drawer (TASK-456.17)', () => {
    const artistDraftEntry: BibleEntryDto = {
      ...mockRawEntry,
      referenceImageUrl: null,
      effectiveRevision: {
        ...mockRawEntry.effectiveRevision!,
        isLocked: false,
        reviewStatus: 'Draft',
        lockedAt: null,
        referenceImageUrl: null,
        conceptImageUrl: null,
      },
    };

    const artistEntityNoArt: BibleEntity = {
      ...mockEntityWithImage,
      imageUrl: undefined,
      isLocked: false,
    };

    it('hiện nút AI vẽ model sheet cho Artist cả khi chưa có và đã có bản vẽ', () => {
      const { rerender } = render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isArtist
          workspaceRole='ARTIST'
          seriesId='ser-1'
          aiImageLevel='DraftPerStep'
          entity={artistEntityNoArt}
          rawEntry={artistDraftEntry}
        />,
      );
      expect(screen.getByTestId('bible-ai-sheet-open-btn')).toBeEnabled();

      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isArtist
          workspaceRole='ARTIST'
          seriesId='ser-1'
          aiImageLevel='DraftPerStep'
          entity={{ ...artistEntityNoArt, imageUrl: 'https://example.com/concept.png' }}
          rawEntry={{
            ...artistDraftEntry,
            effectiveRevision: {
              ...artistDraftEntry.effectiveRevision!,
              reviewStatus: 'ConceptSubmitted',
              conceptImageUrl: 'https://example.com/concept.png',
            },
          }}
        />,
      );
      expect(screen.getByTestId('bible-ai-sheet-open-btn')).toBeEnabled();
    });

    it('ẩn nút với Editor, Producer, Writer, khi tắt AI, với stub và với mục đám đông', () => {
      const cases = [
        { name: 'Editor', isProducer: false, isEditor: true, workspaceRole: 'EDITOR' },
        { name: 'Producer', isProducer: true, workspaceRole: 'PRODUCER' },
        { name: 'Writer', isProducer: false, isWriter: true, workspaceRole: 'WRITER' },
        {
          name: 'AI tắt',
          isProducer: false,
          isArtist: true,
          workspaceRole: 'ARTIST',
          aiImageLevel: 'Off',
        },
        {
          name: 'Stub',
          isProducer: false,
          isArtist: true,
          workspaceRole: 'ARTIST',
          entity: { ...artistEntityNoArt, isStub: true },
        },
        {
          name: 'Crowd',
          isProducer: false,
          isArtist: true,
          workspaceRole: 'ARTIST',
          entity: { ...artistEntityNoArt, isCrowd: true },
        },
      ];

      for (const c of cases) {
        const { unmount } = render(
          <BibleEntityDetailModal
            {...defaultProps}
            seriesId='ser-1'
            aiImageLevel={c.aiImageLevel ?? 'DraftPerStep'}
            entity={c.entity ?? artistEntityNoArt}
            rawEntry={artistDraftEntry}
            isProducer={Boolean(c.isProducer)}
            isArtist={Boolean(c.isArtist)}
            isEditor={Boolean(c.isEditor)}
            isWriter={Boolean(c.isWriter)}
            workspaceRole={c.workspaceRole}
          />,
        );
        expect(screen.queryByTestId('bible-ai-sheet-open-btn'), c.name).not.toBeInTheDocument();
        unmount();
      }
    });

    it('khoá nút kèm lý do bằng chữ khi đã khoá Canon hoặc giao cho Artist khác', async () => {
      vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue([
        {
          userId: 'artist-other',
          displayName: 'Hoạ sĩ B',
          heldWorkTypes: ['Artwork'],
          openTaskCount: 0,
          isEligible: true,
          blockedReason: null,
        },
      ]);

      const { rerender } = render(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isArtist
          workspaceRole='ARTIST'
          seriesId='ser-1'
          aiImageLevel='DraftPerStep'
          entity={mockEntityWithImage}
          rawEntry={mockRawEntry}
        />,
      );
      expect(screen.getByTestId('bible-ai-sheet-open-btn')).toBeDisabled();
      expect(screen.getByTestId('bible-ai-sheet-blocked-reason')).toHaveTextContent(/khoá Canon/i);

      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          isProducer={false}
          isArtist
          workspaceRole='ARTIST'
          currentUserId='artist-me'
          seriesId='ser-1'
          aiImageLevel='DraftPerStep'
          entity={artistEntityNoArt}
          rawEntry={{ ...artistDraftEntry, assignedArtistUserId: 'artist-other' }}
        />,
      );
      await waitFor(() => expect(screen.getByTestId('bible-ai-sheet-open-btn')).toBeDisabled());
      expect(screen.getByTestId('bible-ai-sheet-blocked-reason')).toHaveTextContent(
        /Hoạ sĩ B|giao cho/,
      );
    });

    it('mở Drawer chứa BibleModelSheetStudio và tải lại màn chi tiết sau khi Dùng', async () => {
      const historySpy = vi
        .spyOn(bibleService, 'getEntryHistory')
        .mockResolvedValue([artistDraftEntry.effectiveRevision!]);
      vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([
        {
          id: 'draft-1',
          seriesId: 'ser-1',
          chapterId: null,
          pageId: null,
          panelId: null,
          bibleEntryId: 'ent-1',
          bibleRevisionIdsJson: '["rev-1"]',
          status: 'Ready',
          createdAt: '2026-12-16T00:00:00Z',
        } as any,
      ]);
      const updatedRev = {
        ...artistDraftEntry.effectiveRevision!,
        versionNumber: 3,
        reviewStatus: 'ConceptSubmitted' as const,
        conceptImageUrl: 'https://example.com/new-concept.png',
      };
      const useSpy = vi.spyOn(aiImageDraftsService, 'useBibleDraft').mockResolvedValue(updatedRev);
      const onRefreshBible = vi.fn();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      render(
        <QueryClientProvider client={client}>
          <BibleEntityDetailModal
            {...defaultProps}
            isProducer={false}
            isArtist
            workspaceRole='ARTIST'
            seriesId='ser-1'
            aiImageLevel='DraftPerStep'
            entity={artistEntityNoArt}
            rawEntry={artistDraftEntry}
            onRefreshBible={onRefreshBible}
          />
        </QueryClientProvider>,
      );

      fireEvent.click(screen.getByTestId('bible-ai-sheet-open-btn'));
      expect(await screen.findByTestId('bible-ai-sheet-drawer')).toBeInTheDocument();
      const useBtn = await screen.findByTestId('bible-sheet-use');
      historySpy.mockResolvedValueOnce([updatedRev]);
      fireEvent.click(useBtn);

      await waitFor(() =>
        expect(useSpy).toHaveBeenCalledWith('ser-1', 'draft-1', {
          targetRevisionId: 'rev-1',
          expectedVersionNumber: 2,
        }),
      );
      await waitFor(() => expect(onRefreshBible).toHaveBeenCalled());
      expect(historySpy).toHaveBeenCalledWith('ser-1', 'ent-1');
    });

    it('TASK-456.26 LỖI 3: lớp con dùng useEscapeKey gỡ DOM đồng bộ khi nhấn Esc vẫn không đóng workbench', () => {
      const onWorkbenchClose = vi.fn();

      const ChildEscapeLayer: React.FC<{ onClose: () => void }> = ({ onClose }) => {
        useEscapeKey(true, onClose);
        return <div role='dialog' data-testid='child-escape-layer' />;
      };

      const Wrapper: React.FC = () => {
        const [childOpen, setChildOpen] = useState(false);
        const [closeHandler, setCloseHandler] = useState<() => void>(
          () => () => onWorkbenchClose(),
        );
        return (
          <>
            <button type='button' onClick={() => setChildOpen(true)}>
              Mở lớp con
            </button>
            <button type='button' onClick={() => setCloseHandler(() => () => onWorkbenchClose())}>
              Cập nhật cha
            </button>
            <BibleEntityDetailModal {...defaultProps} onClose={closeHandler} />
            {childOpen && <ChildEscapeLayer onClose={() => flushSync(() => setChildOpen(false))} />}
          </>
        );
      };

      render(<Wrapper />);

      fireEvent.click(screen.getByRole('button', { name: 'Mở lớp con' }));
      expect(screen.getByTestId('child-escape-layer')).toBeInTheDocument();

      // Re-render cha đổi tham chiếu onClose SAU khi lớp con đã đăng ký handleWindowEscape
      fireEvent.click(screen.getByRole('button', { name: 'Cập nhật cha' }));

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(screen.queryByTestId('child-escape-layer')).not.toBeInTheDocument();
      expect(onWorkbenchClose).not.toHaveBeenCalled();

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
      expect(onWorkbenchClose).toHaveBeenCalledTimes(1);
    });

    it('TASK-456.26 LỖI 3: nhấn Esc lần đầu chỉ đóng ngăn AI vẽ model sheet, lần hai mới đóng trang chi tiết', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([
        artistDraftEntry.effectiveRevision!,
      ]);
      vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([]);
      const onCloseSpy = vi.fn();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

      render(
        <QueryClientProvider client={client}>
          <BibleEntityDetailModal
            {...defaultProps}
            isProducer={false}
            isArtist
            workspaceRole='ARTIST'
            seriesId='ser-1'
            aiImageLevel='DraftPerStep'
            entity={artistEntityNoArt}
            rawEntry={artistDraftEntry}
            onClose={onCloseSpy}
          />
        </QueryClientProvider>,
      );

      fireEvent.click(screen.getByTestId('bible-ai-sheet-open-btn'));
      expect(await screen.findByTestId('bible-ai-sheet-drawer')).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('bible-ai-sheet-drawer')).not.toBeInTheDocument();
      expect(onCloseSpy).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCloseSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('TASK-520: Visual DNA read-only display', () => {
    it('renders read-only visualDna with lang="en" when present on active revision', () => {
      const dnaText = 'Face: sharp jawline, dark eyes; Hair: short messy black hair';
      const rawWithDna: BibleEntryDto = {
        ...mockRawEntry,
        effectiveRevision: {
          ...mockRawEntry.effectiveRevision!,
          visualDna: dnaText,
        },
      };

      render(<BibleEntityDetailModal {...defaultProps} rawEntry={rawWithDna} />);

      const block = screen.getByTestId('bible-visual-dna');
      expect(block).toHaveTextContent('Visual DNA');
      const textEl = within(block).getByText(dnaText);
      expect(textEl).toHaveAttribute('lang', 'en');
      expect(block.querySelector('input, textarea')).toBeNull();
    });

    it('hides visualDna block when visualDna is null or whitespace', () => {
      const rawNull: BibleEntryDto = {
        ...mockRawEntry,
        effectiveRevision: {
          ...mockRawEntry.effectiveRevision!,
          visualDna: null,
        },
      };

      const { rerender } = render(<BibleEntityDetailModal {...defaultProps} rawEntry={rawNull} />);
      expect(screen.queryByTestId('bible-visual-dna')).not.toBeInTheDocument();

      rerender(
        <BibleEntityDetailModal
          {...defaultProps}
          rawEntry={{
            ...mockRawEntry,
            effectiveRevision: {
              ...mockRawEntry.effectiveRevision!,
              visualDna: '   ',
            },
          }}
        />,
      );
      expect(screen.queryByTestId('bible-visual-dna')).not.toBeInTheDocument();
    });

    it('updates and hides visualDna when switching between revisions', async () => {
      const dnaText = 'Face: oval face, amber eyes; Hair: braided silver hair';
      const rev2: BibleEntryRevisionDto = {
        ...mockRawEntry.effectiveRevision!,
        id: 'rev-2',
        versionNumber: 2,
        visualDna: dnaText,
      };
      const rev1: BibleEntryRevisionDto = {
        ...mockRawEntry.effectiveRevision!,
        id: 'rev-1',
        versionNumber: 1,
        reviewStatus: 'Draft',
        isLocked: false,
        visualDna: null,
      };
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([rev2, rev1]);

      render(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='ser-1'
          rawEntry={{ ...mockRawEntry, effectiveRevision: rev2 }}
        />,
      );

      expect(
        await within(screen.getByTestId('bible-visual-dna')).findByText(dnaText),
      ).toBeInTheDocument();

      const versionsCard = screen.getByTestId('bible-versions-card');
      // v1 chỉ hiện sau khi lịch sử phiên bản tải xong.
      fireEvent.click(await within(versionsCard).findByRole('button', { name: /v1/i }));

      await waitFor(() => {
        expect(screen.queryByTestId('bible-visual-dna')).not.toBeInTheDocument();
      });
    });
  });

  describe('Nguồn gốc ảnh AI (TASK-523)', () => {
    let activeClient: QueryClient | null = null;

    const renderWithQuery = (ui: React.ReactElement) => {
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0 } },
      });
      activeClient = client;
      return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
    };

    const makeAiDraft = (overrides: Partial<AiImageDraftDto> = {}): AiImageDraftDto => ({
      id: 'draft-ai-modal-1',
      seriesId: 'ser-1',
      chapterId: null,
      pageId: null,
      panelId: null,
      bibleEntryId: mockEntityWithImage.id,
      usedBibleRevisionId: 'rev-ai-1',
      tool: 'TextToImage',
      purpose: 'Reference',
      backgroundOnly: false,
      status: 'Used',
      requestedByUserId: 'u-artist-1',
      instruction: 'Vẽ góc chính diện và góc nghiêng',
      prompt: 'full prompt',
      promptTemplate: 'ModelSheet({editablePrompt})',
      bibleRevisionIdsJson: '["rev-ai-1"]',
      referenceEntryIdsJson: '[]',
      parentDraftId: null,
      provider: 'Gemini',
      model: 'gemini-nano-banana-2.1',
      sha256: 'sha-ai-1',
      createdAt: '2026-12-30T08:00:00Z',
      completedAt: '2026-12-30T08:05:00Z',
      decidedByUserId: 'u-editor-1',
      decidedAt: '2026-12-30T08:10:00Z',
      editablePrompt: 'Áo choàng đen, tóc ngắn rối',
      lockedConstraints: 'Flat background',
      kind: 'Bible',
      ...overrides,
    });

    const aiSubmittedRev: BibleEntryRevisionDto = {
      ...mockRawEntry.effectiveRevision!,
      id: 'rev-ai-1',
      versionNumber: 2,
      stageName: 'Mặc định',
      isLocked: false,
      lockedAt: null,
      reviewStatus: 'ConceptSubmitted',
      conceptImageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
      currentConceptEventId: 'evt-ai-1',
      events: [
        {
          id: 'evt-ai-1',
          type: 'ConceptSubmitted',
          actorId: 'u-artist-1',
          comment: 'Model Sheet AI (gemini-nano-banana-2.1)',
          imageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
          eventHash: 'evt-hash-ai-1',
          createdAt: '2026-12-30T08:10:00Z',
          conceptVersionNumber: 1,
          assetSha256: 'sha-ai-1',
        },
      ],
    };

    beforeEach(() => {
      vi.spyOn(bibleService, 'getEntryUsages').mockResolvedValue([]);
      vi.spyOn(bibleService, 'getConceptComments').mockResolvedValue([]);
      vi.spyOn(seriesWorkService, 'getAssignableMembers').mockResolvedValue([]);
      vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([
        {
          userId: 'u-artist-1',
          fullName: 'Minh Artist',
          email: 'minh@studio.test',
          role: 'Artist',
          isOwner: false,
          joinedAt: '2026-01-01T00:00:00Z',
        },
        {
          userId: 'u-editor-1',
          fullName: 'Lan Editor',
          email: 'lan@studio.test',
          role: 'Editor',
          isOwner: false,
          joinedAt: '2026-01-01T00:00:00Z',
        },
      ]);
    });

    afterEach(() => {
      activeClient?.clear();
      activeClient = null;
      localStorage.removeItem('activeWorkspace');
      localStorage.removeItem('workspaceRole');
      vi.restoreAllMocks();
    });

    it.each([
      {
        label: 'Producer',
        isProducer: true,
        isWriter: false,
        workspaceRole: 'PRODUCER',
      },
      {
        label: 'Writer',
        isProducer: false,
        isWriter: true,
        workspaceRole: 'WRITER',
      },
    ])(
      'vai $label xem được Nguồn gốc ảnh AI trong cột phải trước Lịch sử duyệt',
      async ({ isProducer, isWriter, workspaceRole }) => {
        vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([aiSubmittedRev]);
        vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([makeAiDraft()]);

        renderWithQuery(
          <BibleEntityDetailModal
            {...defaultProps}
            seriesId='ser-1'
            workspaceId='ws-1'
            isProducer={isProducer}
            isWriter={isWriter}
            isArtist={false}
            workspaceRole={workspaceRole}
            entity={{
              ...mockEntityWithImage,
              imageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
              isLocked: false,
            }}
            rawEntry={{ ...mockRawEntry, effectiveRevision: aiSubmittedRev }}
          />,
        );

        const aiOrigin = await screen.findByTestId('bible-ai-origin');
        expect(await within(aiOrigin).findByText('Minh Artist')).toBeInTheDocument();
        expect(await within(aiOrigin).findByText('Lan Editor')).toBeInTheDocument();
        expect(within(aiOrigin).getByText('Gemini / gemini-nano-banana-2.1')).toBeInTheDocument();

        const commentsCol = screen.getByTestId('bible-comments-column');
        const historySection = within(commentsCol).getByTestId('artist-entry-history');
        expect(commentsCol).toContainElement(aiOrigin);
        expect(
          Boolean(
            aiOrigin.compareDocumentPosition(historySection) & Node.DOCUMENT_POSITION_FOLLOWING,
          ),
        ).toBe(true);
      },
    );

    it('hiển thị nguồn gốc AI ở biến thể "Mặc định" và ẩn khi chuyển sang biến thể "Giai đoạn chuẩn" không dùng AI', async () => {
      const nonAiVariantRev: BibleEntryRevisionDto = {
        ...mockRawEntry.effectiveRevision!,
        id: 'rev-standard-1',
        versionNumber: 1,
        stageName: 'Giai đoạn chuẩn',
        isInitialVersion: true,
        isLocked: false,
        lockedAt: null,
        reviewStatus: 'Draft',
        referenceImageUrl: null,
        conceptImageUrl: null,
        events: [],
        createdAt: '2026-12-30T09:00:00Z',
      };

      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([
        aiSubmittedRev,
        nonAiVariantRev,
      ]);
      vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([makeAiDraft()]);

      renderWithQuery(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='ser-1'
          workspaceId='ws-1'
          isProducer={true}
          isArtist={false}
          workspaceRole='PRODUCER'
          entity={{
            ...mockEntityWithImage,
            imageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
            isLocked: false,
          }}
          rawEntry={{
            ...mockRawEntry,
            defaultStageName: 'Mặc định',
            effectiveRevision: aiSubmittedRev,
          }}
        />,
      );

      expect(await screen.findByTestId('bible-ai-origin-summary')).toBeInTheDocument();

      const variantSelector = await screen.findByTestId('variant-selector');
      fireEvent.click(within(variantSelector).getByRole('button', { name: /Giai đoạn chuẩn/i }));

      await waitFor(() => {
        expect(screen.queryByTestId('bible-ai-origin')).not.toBeInTheDocument();
      });
      expect(screen.queryByText(/vẽ tay|không dùng AI/i)).not.toBeInTheDocument();
    });

    it('ẩn Nguồn gốc ảnh AI khi bản vẽ tay mới hơn thay thế ảnh AI trong cùng revision', async () => {
      const replacedRev: BibleEntryRevisionDto = {
        ...aiSubmittedRev,
        conceptImageUrl: 'https://example.com/manual-replacement.png',
        currentConceptEventId: 'evt-manual-2',
        events: [
          ...aiSubmittedRev.events!,
          {
            id: 'evt-manual-2',
            type: 'ConceptSubmitted',
            actorId: 'u-artist-1',
            comment: 'Nộp lại ảnh concept mới',
            imageUrl: 'https://example.com/manual-replacement.png',
            eventHash: 'evt-hash-manual-2',
            createdAt: '2026-12-30T10:00:00Z',
            conceptVersionNumber: 2,
            assetSha256: 'sha-manual-new',
          },
        ],
      };

      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([replacedRev]);
      const listSpy = vi
        .spyOn(aiImageDraftsService, 'listBibleDrafts')
        .mockResolvedValue([makeAiDraft()]);

      renderWithQuery(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='ser-1'
          workspaceId='ws-1'
          entity={{
            ...mockEntityWithImage,
            imageUrl: 'https://example.com/manual-replacement.png',
            isLocked: false,
          }}
          rawEntry={{ ...mockRawEntry, effectiveRevision: replacedRev }}
        />,
      );

      await waitFor(() => {
        expect(listSpy).toHaveBeenCalledWith('ser-1', mockEntityWithImage.id);
        expect(screen.queryByTestId('bible-ai-origin')).not.toBeInTheDocument();
      });
      expect(screen.queryByText(/vẽ tay|không dùng AI/i)).not.toBeInTheDocument();
    });

    it('ẩn Nguồn gốc ảnh AI khi Artist chọn tệp ảnh cục bộ chưa nộp để xem trước', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([aiSubmittedRev]);
      vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([makeAiDraft()]);

      renderWithQuery(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='ser-1'
          workspaceId='ws-1'
          isProducer={false}
          isArtist={true}
          workspaceRole='ARTIST'
          canCreateDraft={false}
          entity={{
            ...mockEntityWithImage,
            imageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
            isLocked: false,
          }}
          rawEntry={{ ...mockRawEntry, effectiveRevision: aiSubmittedRev }}
          onSubmitConceptFile={vi.fn().mockResolvedValue(true)}
        />,
      );

      expect(await screen.findByTestId('bible-ai-origin-summary')).toBeInTheDocument();

      const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(fileInput).not.toBeNull();
      const localFile = new File(['local-art'], 'local-concept.png', { type: 'image/png' });
      fireEvent.change(fileInput!, { target: { files: [localFile] } });

      expect(await screen.findByAltText('local-concept.png')).toBeInTheDocument();
      expect(screen.queryByTestId('bible-ai-origin')).not.toBeInTheDocument();
    });

    it('lỗi khi tải listBibleDrafts chỉ gói gọn trong bible-ai-origin kèm nút thử lại, phần còn lại của modal vẫn bình thường', async () => {
      vi.spyOn(bibleService, 'getEntryHistory').mockResolvedValue([aiSubmittedRev]);
      vi.spyOn(aiImageDraftsService, 'listBibleDrafts')
        .mockRejectedValueOnce(new Error('500 Server Error'))
        .mockResolvedValueOnce([makeAiDraft()]);

      renderWithQuery(
        <BibleEntityDetailModal
          {...defaultProps}
          seriesId='ser-1'
          workspaceId='ws-1'
          isProducer={true}
          workspaceRole='PRODUCER'
          entity={{
            ...mockEntityWithImage,
            imageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
            isLocked: false,
          }}
          rawEntry={{ ...mockRawEntry, effectiveRevision: aiSubmittedRev }}
        />,
      );

      const aiOrigin = await screen.findByTestId('bible-ai-origin');
      expect(await within(aiOrigin).findByRole('alert')).toHaveTextContent(
        'Không tải được thông tin nguồn gốc ảnh AI của bản vẽ này.',
      );
      const retryBtn = within(aiOrigin).getByTestId('bible-ai-origin-retry');
      expect(retryBtn).toHaveTextContent('Thử lại');

      // Phần còn lại của BibleEntityDetailModal vẫn hoạt động bình thường
      expect(screen.getByTestId('bible-entity-workbench')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Tần Mục' })).toBeInTheDocument();
      expect(screen.getByTestId('bible-artwork-column')).toBeInTheDocument();
      expect(screen.getByTestId('artwork-preview')).toBeInTheDocument();
      expect(screen.getByTestId('bible-spec-column')).toBeInTheDocument();
      expect(screen.getByTestId('concept-comments-section')).toBeInTheDocument();
      expect(screen.getByTestId('artist-entry-history')).toBeInTheDocument();

      fireEvent.click(retryBtn);
      const summary = await screen.findByTestId('bible-ai-origin-summary');
      expect(within(summary).getByText('Gemini / gemini-nano-banana-2.1')).toBeInTheDocument();
    });
  });
});
