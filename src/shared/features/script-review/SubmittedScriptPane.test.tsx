import { fireEvent, render, screen } from '@testing-library/react';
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

it('reads one page at a time and opens the page of the selected line', () => {
  const rows = [
    { key: 'line:l1', type: 'Action', page: 1, panel: 1, text: 'Rain falls.' },
    { key: 'line:l2', type: 'Action', page: 2, panel: 1, text: 'Sun rises.' },
  ];
  const props = {
    rows,
    renderText: (row: { text: string }) => row.text,
    marks: new Map(),
    composer: null,
    canComment: false,
    onSelectLine: vi.fn(),
    onStartComment: vi.fn(),
  };
  const { rerender } = render(<SubmittedScriptPane {...props} activeLineId={null} />);
  expect(screen.getByText('Rain falls.')).toBeInTheDocument();
  expect(screen.queryByText('Sun rises.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
  expect(screen.getByText('Sun rises.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Trang 2' })).toHaveAttribute('aria-current', 'page');
  rerender(<SubmittedScriptPane {...props} activeLineId='l1' />);
  expect(screen.getByText('Rain falls.')).toBeInTheDocument();
});

it('shows the narration label once, whatever label the row renderer puts in front', () => {
  render(
    <SubmittedScriptPane
      rows={[{ key: 'line:l1', type: 'Narration', page: 1, panel: 1, text: 'Gió rít.' }]}
      renderText={(row) => `Lời dẫn ${row.text}`}
      marks={new Map()}
      composer={null}
      canComment={false}
      activeLineId={null}
      onSelectLine={vi.fn()}
      onStartComment={vi.fn()}
    />,
  );
  expect(screen.getByText('Gió rít.')).toBeInTheDocument();
  expect(screen.queryByText(/Lời dẫn/)).not.toBeInTheDocument();
});
