import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import { PanelStageModal } from './PanelStageModal';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';

const entities = [
  {
    bibleEntryId: 'naruto',
    code: '',
    name: 'Naruto',
    category: 'Character',
    isStub: false,
    isCrowd: false,
    source: 'Speaker',
    bibleStatus: 'Approved',
    chosenByWriter: false,
    panelRevisions: [],
    mentions: [],
    availableRevisions: [
      {
        revisionId: 'r-kid',
        versionNumber: 1,
        variantLabel: 'Lúc nhỏ',
        status: 'Draft',
        isCanonLocked: false,
      },
    ],
  },
] as ChapterCastItemDto[];

const targets = [
  { key: '1.1', pageNumber: 1, panelNumber: 1 },
  { key: '1.2', pageNumber: 1, panelNumber: 2 },
];

const renderModal = (
  onApply = vi.fn(),
  onCreateEra?: React.ComponentProps<typeof PanelStageModal>['onCreateEra'],
) => {
  render(
    <PanelStageModal
      isOpen
      onClose={vi.fn()}
      targets={targets}
      entities={entities}
      currentStages={(key) =>
        key === '1.2'
          ? [
              {
                bibleEntryId: 'naruto',
                revisionId: 'r-kid',
                variantLabel: 'Lúc nhỏ',
                versionNumber: 1,
              },
            ]
          : []
      }
      onApply={onApply}
      onCreateEra={onCreateEra}
    />,
  );
  return onApply;
};

describe('PanelStageModal', () => {
  it('đặt giai đoạn cho nhiều Panel cùng lúc', () => {
    const onApply = renderModal();
    const dialog = screen.getByRole('dialog', { hidden: true });
    const checkboxes = within(dialog).getAllByRole('checkbox', { hidden: true });
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);
    const [entitySelect, revisionSelect] = within(dialog).getAllByRole('combobox', {
      hidden: true,
    });
    fireEvent.change(entitySelect, { target: { value: 'naruto' } });
    fireEvent.change(revisionSelect, { target: { value: 'r-kid' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Áp dụng', hidden: true }));
    expect(onApply).toHaveBeenCalledWith(['1.1', '1.2'], 'naruto', 'r-kid');
  });

  it('hiện giai đoạn riêng hiện có và gỡ được', () => {
    const onApply = renderModal();
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(within(dialog).getByText(/Naruto · Lúc nhỏ · v1/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getAllByRole('checkbox', { hidden: true })[1]);
    fireEvent.change(within(dialog).getAllByRole('combobox', { hidden: true })[0], {
      target: { value: 'naruto' },
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Gỡ giai đoạn riêng', hidden: true }),
    );
    expect(onApply).toHaveBeenCalledWith(['1.2'], 'naruto', null);
  });

  it('tạo thời kỳ mới và đặt revision mới vào castRevisions của Panel', async () => {
    const onApply = vi.fn();
    const onCreateEra = vi.fn().mockResolvedValue({
      id: 'r-teen',
      bibleEntryId: 'naruto',
      versionNumber: 2,
      stageName: 'Thiếu niên',
      reviewStatus: 'Draft',
    });
    renderModal(onApply, onCreateEra);
    const dialog = screen.getByRole('dialog', { hidden: true });
    fireEvent.click(within(dialog).getAllByRole('checkbox', { hidden: true })[0]);
    const [entitySelect, revisionSelect] = within(dialog).getAllByRole('combobox', {
      hidden: true,
    });
    fireEvent.change(entitySelect, { target: { value: 'naruto' } });
    fireEvent.change(revisionSelect, { target: { value: '__new-era__' } });
    fireEvent.change(within(dialog).getByLabelText(/Tên thời kỳ/), {
      target: { value: '  Thiếu niên  ' },
    });
    fireEvent.change(within(dialog).getByLabelText(/Ghi chú cho Artist/), {
      target: { value: 'Áo cam rách vai' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu', hidden: true }));

    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith(
        ['1.1'],
        'naruto',
        'r-teen',
        expect.objectContaining({
          bibleEntryId: 'naruto',
          revisionId: 'r-teen',
          variantLabel: 'Thiếu niên',
          status: 'Draft',
        }),
      ),
    );
    expect(onCreateEra).toHaveBeenCalledWith('naruto', {
      stageName: 'Thiếu niên',
      artistNotes: 'Áo cam rách vai',
    });
  });
});
