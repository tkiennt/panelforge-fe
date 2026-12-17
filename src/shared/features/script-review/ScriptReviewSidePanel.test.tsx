import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import type { ScriptCommentDto, ScriptVersionRow } from '@/services/chapter.service';
import { ScriptReviewSidePanel } from './ScriptReviewSidePanel';

const comment = (id: string, quotedText: string): ScriptCommentDto => ({
  id,
  chapterId: 'ch-2',
  scriptVersionId: 'v-4',
  scriptVersionNumber: 4,
  status: 'UnresolvedAtFreeze',
  reopenCount: 0,
  scriptLineId: id,
  quotedText,
  body: 'Góp ý',
  authorUserId: 'editor-1',
  authorName: 'Emma Editor',
  createdAt: '2026-12-17T09:54:00Z',
});

const rows: ScriptVersionRow[] = [
  {
    key: 'line:l-1',
    type: 'Dialogue',
    page: 1,
    panel: 1,
    label: 'Lam Vũ',
    text: 'Có ai ở đây không?',
  },
  {
    key: 'line:l-2',
    type: 'Narration',
    page: 1,
    panel: 1,
    text: 'Con đò cập bến, sóng vỗ mạn thuyền.',
  },
  {
    key: 'line:l-3',
    type: 'Dialogue',
    page: 1,
    panel: 1,
    label: 'Bà Tư',
    text: 'Đò cuối cùng đã đi rồi.',
  },
];

describe('ScriptReviewSidePanel - "Nội dung đã đổi"', () => {
  it('ignores the speaker or caption label stored in the quote and flags only real edits', () => {
    render(
      <ScriptReviewSidePanel
        chapter={null}
        liveRows={rows}
        comments={[
          comment('l-1', 'LAM VŨ: Có ai ở đây không?'),
          comment('l-2', 'Lời dẫn Con đò cập bến, sóng vỗ mạn thuyền.'),
          comment('l-3', 'BÀ TƯ: Đò cuối cùng đã đi rồi, cháu ạ.'),
        ]}
      />,
    );
    expect(screen.getAllByText('Nội dung đã đổi')).toHaveLength(1);
  });
});
