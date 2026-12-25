import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { BibleEntryRevisionDto } from '@/services/bible.service';
import { ReworkModal } from './ReworkModal';

const renderModal = (rev: Partial<BibleEntryRevisionDto>) => {
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(
    <ReworkModal
      isOpen
      targetRev={{ id: 'r1', versionNumber: 2, ...rev } as BibleEntryRevisionDto}
      entityName='Kai'
      isSubmitting={false}
      onClose={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  return onSubmit;
};

it('BIB-06: hiện concept đang bị trả cạnh ô nhận xét', () => {
  const onSubmit = renderModal({ conceptImageUrl: 'https://cdn.test/kai.png' });
  expect(screen.getByRole('img', { name: 'Concept v2 của Kai' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Sửa tóc' } });
  fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu vẽ lại' }));
  expect(onSubmit).toHaveBeenCalledWith('Sửa tóc');
});

it('không có ảnh thì chỉ còn ô nhận xét', () => {
  renderModal({});
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByRole('textbox')).toBeInTheDocument();
});
