import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReleaseReviewLockDialog } from './ReleaseReviewLockDialog';

describe('ReleaseReviewLockDialog', () => {
  const renderDialog = () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ReleaseReviewLockDialog
        isOpen
        holderName='Lan'
        pageNumber={4}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    return { onConfirm, onCancel };
  };

  it('shows the holder and page, and keeps confirm disabled under 10 characters', async () => {
    const user = userEvent.setup();
    const { onConfirm } = renderDialog();
    expect(screen.getByText('Thu hồi khoá của Lan?')).toBeInTheDocument();
    expect(screen.getByText('Trang 4 về hàng chờ duyệt.')).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Thu hồi khoá' });
    expect(confirm).toBeDisabled();

    await user.type(screen.getByTestId('release-review-reason'), 'ngắn  ');
    expect(confirm).toBeDisabled();
    expect(screen.getByText('Cần ít nhất 10 ký tự')).toBeInTheDocument();

    await user.type(screen.getByTestId('release-review-reason'), 'quá rồi');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith('ngắn  quá rồi');
  });

  it('labels the cancel button "Để nguyên"', async () => {
    const user = userEvent.setup();
    const { onCancel, onConfirm } = renderDialog();
    await user.click(screen.getByRole('button', { name: 'Để nguyên' }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
