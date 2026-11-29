import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { ArtworkNotesTab } from './ArtworkNotesTab';
import type { ChangeRequestDto } from '@/types/pipeline';

vi.mock('@/lib/i18n', () => ({
  useTranslation: () => ({
    t: (key: string, params?: any) => {
      const map: Record<string, string> = {
        'scriptReview.notes.openTitle': 'Cần sửa',
        'scriptReview.notes.reject': 'Từ chối',
        'artworkReview.notes.assigneeObjection': 'Họa sĩ phản đối:',
        'artworkReview.notes.whole': 'Cả trang',
      };
      return map[key] || key;
    },
    lang: 'vi',
  }),
}));

const baseCr: ChangeRequestDto = {
  id: 'cr-1',
  assignmentId: 'a1',
  chapterId: 'c1',
  responsibleUserId: 'artist-1',
  createdByUserId: 'editor-1',
  description: 'Chỉnh lại viền khung',
  status: 'Open',
  createdAt: '2026-11-28T00:00:00Z',
};

describe('ArtworkNotesTab (BR-40: Objection & Reject rules)', () => {
  it('displays objection reason when present on Change Request', () => {
    const objectedCr: ChangeRequestDto = {
      ...baseCr,
      objectionReason: 'Viền khung đã tuân thủ style guide',
    };

    render(
      <ArtworkNotesTab
        drafts={[]}
        changeRequests={[objectedCr]}
        regionLabel={() => null}
        activeId={null}
        onSelect={vi.fn()}
        canDecide={true}
        busyId={null}
        currentUserId='editor-1'
        isProducer={false}
        onDraftText={vi.fn()}
        onDraftLayer={vi.fn()}
        onDeleteDraft={vi.fn()}
        onVerify={vi.fn()}
        onReopen={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(screen.getByText('Viền khung đã tuân thủ style guide')).toBeInTheDocument();
  });

  it('hides Reject button if current user is the responsible user', () => {
    render(
      <ArtworkNotesTab
        drafts={[]}
        changeRequests={[baseCr]}
        regionLabel={() => null}
        activeId={null}
        onSelect={vi.fn()}
        canDecide={true}
        busyId={null}
        currentUserId='artist-1'
        isProducer={false}
        onDraftText={vi.fn()}
        onDraftLayer={vi.fn()}
        onDeleteDraft={vi.fn()}
        onVerify={vi.fn()}
        onReopen={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Từ chối' })).not.toBeInTheDocument();
  });

  it('shows Reject button when current user is creator or producer', () => {
    render(
      <ArtworkNotesTab
        drafts={[]}
        changeRequests={[baseCr]}
        regionLabel={() => null}
        activeId={null}
        onSelect={vi.fn()}
        canDecide={true}
        busyId={null}
        currentUserId='editor-1'
        isProducer={false}
        onDraftText={vi.fn()}
        onDraftLayer={vi.fn()}
        onDeleteDraft={vi.fn()}
        onVerify={vi.fn()}
        onReopen={vi.fn()}
        onReject={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
  });
});
