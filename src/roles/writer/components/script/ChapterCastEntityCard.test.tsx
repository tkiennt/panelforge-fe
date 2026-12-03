import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ChapterCastEntityCard } from './ChapterCastEntityCard';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';

const baseEntity: ChapterCastItemDto = {
  bibleEntryId: 'naruto',
  code: 'CHR-01',
  name: 'Naruto',
  category: 'Character',
  isStub: false,
  isCrowd: false,
  source: 'Speaker',
  bibleStatus: 'Approved',
  chosenByWriter: false,
  inheritedFromChapterNumber: 2,
  boundRevision: {
    revisionId: 'r-def',
    versionNumber: 1,
    variantLabel: 'Mặc định',
    status: 'CanonLocked',
    isCanonLocked: true,
  },
  panelRevisions: [],
  mentions: [],
  availableRevisions: [
    { revisionId: 'r-def', versionNumber: 1, variantLabel: 'Mặc định', status: 'CanonLocked', isCanonLocked: true },
    { revisionId: 'r-skip', versionNumber: 1, variantLabel: 'Timeskip', status: 'Draft', isCanonLocked: false },
  ],
};

describe('ChapterCastEntityCard', () => {
  it('hiện nguồn kế thừa từ chương trước', () => {
    render(<ChapterCastEntityCard entity={baseEntity} canEdit={false} />);
    expect(screen.getByText('Kế thừa từ chương 2')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('Writer đổi bản chương (kể cả bản chưa khoá) và thấy chương sau kế thừa cùng cảnh báo', async () => {
    const onChange = vi.fn().mockResolvedValue({
      chapterId: 'c3',
      bibleEntryId: 'naruto',
      boundRevisionId: 'r-skip',
      chosenByWriter: true,
      affectedChapterNumbers: [4, 5],
      warnings: ['Chương 6 đã đóng băng kịch bản với bản khác.'],
    });
    render(<ChapterCastEntityCard entity={baseEntity} canEdit onChangeRevision={onChange} />);

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r-skip' } });

    expect(onChange).toHaveBeenCalledWith('naruto', 'r-skip');
    await waitFor(() =>
      expect(screen.getByText('Các chương phía sau sẽ kế thừa: Ch. 4, 5')).toBeInTheDocument(),
    );
    expect(screen.getByText('Chương 6 đã đóng băng kịch bản với bản khác.')).toBeInTheDocument();
  });

  it('Writer bấm "Về bản kế thừa" để bỏ lựa chọn', () => {
    const onChange = vi.fn().mockResolvedValue(null);
    render(
      <ChapterCastEntityCard
        entity={{
          ...baseEntity,
          chosenByWriter: true,
          inheritedFromChapterNumber: null,
          boundRevision: { ...baseEntity.boundRevision!, revisionId: 'r-skip', variantLabel: 'Timeskip' },
        }}
        canEdit
        onChangeRevision={onChange}
      />,
    );
    expect(screen.getByText('Writer chọn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Về bản kế thừa/ }));
    expect(onChange).toHaveBeenCalledWith('naruto', null);
  });
});
