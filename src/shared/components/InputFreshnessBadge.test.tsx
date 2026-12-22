import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InputFreshnessBadge } from './InputFreshnessBadge';

describe('InputFreshnessBadge', () => {
  it('chỉ hiện khi inputFreshness là Outdated kèm chữ và chú giải', () => {
    render(<InputFreshnessBadge freshness='Outdated' />);
    const badge = screen.getByTestId('input-freshness-outdated-badge');
    expect(badge).toHaveTextContent('Đầu vào cũ');
    expect(badge).toHaveAttribute('title', expect.stringMatching(/phiên bản cũ/i));
  });

  it.each(['Current', 'Unknown', null, undefined] as const)(
    'ẩn nhãn khi inputFreshness là %s',
    (freshness) => {
      const { container } = render(<InputFreshnessBadge freshness={freshness} />);
      expect(container.firstChild).toBeNull();
    },
  );
});
