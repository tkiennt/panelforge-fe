import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { chapterService } from '@/services/chapter.service';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import type { ScriptCommentDto } from '@/services/chapter.service';
import { ScriptCommentItemCard, ScriptCommentComposer } from './ScriptCommentCard';

describe('ScriptCommentComposer - IME-safe Enter submit', () => {
  it('does NOT trigger onSave when Enter is pressed during IME composition (isComposing: true)', () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();

    render(<ScriptCommentComposer initialText='Đang soạn' onSave={onSave} onCancel={onCancel} />);

    const input = screen.getByPlaceholderText('Viết góp ý…');

    // Simulate Enter keydown while IME is composing text (Vietnamese Telex/VNI)
    fireEvent.keyDown(input, {
      key: 'Enter',
      ctrlKey: true,
      isComposing: true,
      nativeEvent: { isComposing: true },
    });

    expect(onSave).not.toHaveBeenCalled();

    // Plain Enter should not trigger onSave (per E07 spec: textarea uses Enter for newline, submit only via button or Ctrl/Cmd+Enter)
    fireEvent.keyDown(input, {
      key: 'Enter',
      ctrlKey: false,
      isComposing: false,
      nativeEvent: { isComposing: false },
    });

    expect(onSave).not.toHaveBeenCalled();

    // Now simulate Ctrl+Enter keydown after composition is complete
    fireEvent.keyDown(input, {
      key: 'Enter',
      ctrlKey: true,
      isComposing: false,
      nativeEvent: { isComposing: false },
    });

    expect(onSave).toHaveBeenCalledWith('Đang soạn');
  });

  it('does NOT trigger onSave when Enter is pressed with keyCode 229 (VK_PROCESSKEY fallback)', () => {
    const onSave = vi.fn();
    const onCancel = vi.fn();

    render(<ScriptCommentComposer initialText='Đang soạn' onSave={onSave} onCancel={onCancel} />);

    const input = screen.getByPlaceholderText('Viết góp ý…');

    // Simulate Enter keydown with keyCode 229
    fireEvent.keyDown(input, {
      key: 'Enter',
      ctrlKey: true,
      keyCode: 229,
    });

    expect(onSave).not.toHaveBeenCalled();
  });
});

const resolved: ScriptCommentDto = {
  id: 'comment',
  chapterId: 'chapter',
  authorUserId: 'editor',
  body: 'Check this wording',
  createdAt: '2026-12-16',
  scriptVersionId: 'submitted',
  scriptVersionNumber: 3,
  status: 'Resolved',
  resolution: 'Fixed',
  reopenCount: 0,
};

it('requires a reason and reopens the author’s comment once', async () => {
  const reopen = vi.fn().mockResolvedValue(undefined);
  const { rerender } = render(
    <ScriptCommentItemCard comment={resolved} currentUserId='editor' onReopenComment={reopen} />,
  );
  expect(screen.getByText(/trên bản v3/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Mở lại' }));
  const input = screen.getByRole('textbox');
  expect(input).toHaveAttribute('maxlength', '500');
  const submit = screen.getAllByRole('button', { name: 'Mở lại' }).at(-1)!;
  expect(submit).toBeDisabled();
  fireEvent.change(input, { target: { value: '  Still unclear  ' } });
  fireEvent.click(submit);
  expect(reopen).toHaveBeenCalledWith('comment', 'Still unclear');
  for (const [comment, currentUserId, frozen] of [
    [resolved, 'writer', false],
    [{ ...resolved, reopenCount: 1 }, 'editor', false],
    [resolved, 'editor', true],
    [{ ...resolved, status: 'Open' }, 'editor', false],
  ] as const) {
    rerender(
      <ScriptCommentItemCard
        comment={comment}
        currentUserId={currentUserId}
        frozen={frozen}
        onReopenComment={reopen}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Mở lại' })).not.toBeInTheDocument();
  }
});

it('shows unresolved-at-freeze history without mutation controls', () => {
  render(
    <ScriptCommentItemCard
      comment={{ ...resolved, status: 'UnresolvedAtFreeze' }}
      currentUserId='editor'
      frozen
      isWriter
      onWithdrawComment={vi.fn()}
      onReopenComment={vi.fn()}
    />,
  );
  expect(screen.getByText('Không xử lý trước khi khoá')).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it.each([
  ['Revised line', 'Revised line'],
  [null, 'Dòng đã xoá'],
])('compares submitted line text including deletions', async (next, expected) => {
  const version = vi.spyOn(chapterService, 'getScriptVersion').mockImplementation(async (_, id) => {
    const text = id === 'submitted' ? 'Original line' : next;
    return {
      version: {
        id,
        versionNumber: 3,
        message: '',
        authorUserId: 'w',
        createdAt: '2026-12-16',
        lineCount: 1,
        contentHash: id,
      },
      rows: text ? [{ key: 'line:line1', type: 'Action', page: 1, panel: 1, text }] : [],
    };
  });
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ScriptCommentItemCard
          comment={{
            ...resolved,
            scriptLineId: 'line1',
            resolvedInVersionId: 'revised',
            resolvedInVersionNumber: 4,
          }}
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'So dòng v3 ↔ v4' }));
    expect((await screen.findByText('Original line')).tagName).toBe('DEL');
    expect(screen.getByText(expected).tagName).toBe('INS');
    expect(version).toHaveBeenCalledWith('chapter', 'submitted');
    expect(version).toHaveBeenCalledWith('chapter', 'revised');
  } finally {
    version.mockRestore();
  }
});

describe('ScriptCommentItemCard - GY-4 reopened thread', () => {
  it('shows the first reply, the reopen reason and the second reply in order', () => {
    const comment: ScriptCommentDto = {
      id: 'c-1',
      chapterId: 'ch-1',
      scriptVersionId: 'v-4',
      scriptVersionNumber: 4,
      status: 'Resolved',
      reopenCount: 1,
      reopenReason: 'Nhịp vẫn cụt, cần dấu ba chấm.',
      previousResolution: 'Kept',
      previousResolutionReply: 'Giữ câu hỏi ngắn.',
      resolution: 'Fixed',
      resolutionReply: 'Đã thêm dấu ba chấm.',
      body: 'Thêm dấu ba chấm cho câu hỏi.',
      authorUserId: 'editor-1',
      authorName: 'Emma Editor',
      createdAt: '2026-12-17T09:53:00Z',
    };
    render(<ScriptCommentItemCard comment={comment} />);
    const first = screen.getByTestId('comment-previous-reply');
    const reason = screen.getByTestId('comment-reopen-reason');
    const second = screen.getByTestId('comment-resolution-reply');
    expect(first).toHaveTextContent('Phản hồi lần 1 · Giữ nguyên: Giữ câu hỏi ngắn.');
    expect(reason).toHaveTextContent('Nhịp vẫn cụt, cần dấu ba chấm.');
    expect(second).toHaveTextContent('Đã thêm dấu ba chấm.');
    expect(first.compareDocumentPosition(reason) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(reason.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

it('shortens a long quote until the reader asks for all of it', () => {
  const quote = 'Cậu Khang ghé qua hiên nhà '.repeat(5).trim();
  render(<ScriptCommentItemCard comment={{ ...resolved, quotedText: quote }} />);
  const block = screen.getByText(new RegExp(quote));
  expect(block).toHaveClass('line-clamp-2');
  fireEvent.click(screen.getByRole('button', { name: 'Xem thêm' }));
  expect(block).not.toHaveClass('line-clamp-2');
});
