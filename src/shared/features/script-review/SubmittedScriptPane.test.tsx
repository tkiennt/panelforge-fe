import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SubmittedScriptPane } from './SubmittedScriptPane';

it('hides an open composer as soon as commenting is disabled', () => {
  const props = {
    rows: [{ key: 'line:l1', type: 'Action', page: 1, panel: 1, text: 'Rain falls.' }],
    renderText: () => 'Rain falls.',
    marks: new Map(),
    activeLineId: 'l1',
    composer: { scriptLineId: 'l1', quotedText: 'Rain falls.' },
    onSelectLine: vi.fn(),
    onStartComment: vi.fn(),
    onSaveComment: vi.fn(),
    onCancelComment: vi.fn(),
  };
  const { rerender } = render(<SubmittedScriptPane {...props} canComment />);
  expect(screen.getByTestId('script-comment-composer')).toBeInTheDocument();
  rerender(<SubmittedScriptPane {...props} canComment={false} />);
  expect(screen.queryByTestId('script-comment-composer')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
