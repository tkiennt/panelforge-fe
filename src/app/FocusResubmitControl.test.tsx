import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FocusResubmitControl } from './FocusResubmitControl';

describe('FocusResubmitControl (BR-27)', () => {
  it('ô còn chờ duyệt: hiện nút "Nộp bản mới" và gọi onResubmit', () => {
    const onResubmit = vi.fn();
    render(<FocusResubmitControl onResubmit={onResubmit} />);

    const btn = screen.getByTestId('focus-resubmit-btn');
    expect(btn).toHaveTextContent('Nộp bản mới');
    fireEvent.click(btn);
    expect(onResubmit).toHaveBeenCalledTimes(1);
  });

  it('đang nộp: nút bị khoá và đổi nhãn', () => {
    render(<FocusResubmitControl onResubmit={vi.fn()} isResubmitting />);

    const btn = screen.getByTestId('focus-resubmit-btn');
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent('Đang nộp bản mới...');
  });

  it('Editor đang duyệt: không có nút, hiện nhãn khoá kèm lý do', () => {
    const reason = 'Editor đã mở duyệt trang này nên không nộp bản mới được nữa.';
    render(<FocusResubmitControl lockedReason={reason} />);

    expect(screen.queryByTestId('focus-resubmit-btn')).not.toBeInTheDocument();
    const locked = screen.getByTestId('focus-resubmit-locked');
    expect(locked).toHaveTextContent('Editor đang duyệt');
    expect(locked).toHaveAttribute('title', reason);
    expect(locked).toHaveTextContent(reason);
  });

  it('không có bài chờ duyệt: không hiện gì', () => {
    const { container } = render(<FocusResubmitControl />);
    expect(container).toBeEmptyDOMElement();
  });
});
