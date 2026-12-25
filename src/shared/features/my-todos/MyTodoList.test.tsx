import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { MyTodo } from '@/shared/lib/myTodos';
import { bibleCell } from '@/test/bibleCells';
import { MyTodoList } from './MyTodoList';

const todo = (over: Partial<MyTodo>): MyTodo => ({
  key: 'lot-a',
  kind: 'lot',
  bucket: 'inProgress',
  workspaceId: 'ws1',
  workspaceName: 'Studio Mực',
  role: 'ARTIST',
  seriesId: 's1',
  seriesTitle: 'Sông Đà',
  chapterId: 'c1',
  chapterNumber: 4,
  stageName: 'Ink',
  dueDate: null,
  dueGroup: 'none',
  isOverdue: false,
  pages: [2, 3, 4],
  pagesByState: { rework: [], inProgress: [2], ready: [3, 4], review: [] },
  flaggedTargets: [],
  href: '/workspaces/ws1/series/s1/artist/desk?chapterId=c1&page=2',
  isInProgress: true,
  ...over,
});

const renderList = (props: React.ComponentProps<typeof MyTodoList>) =>
  render(
    <MemoryRouter>
      <MyTodoList {...props} />
    </MemoryRouter>,
  );

describe('MyTodoList (CTR-02)', () => {
  it('renders due groups in fixed order with counts and only non-empty groups', () => {
    renderList({
      todos: [
        todo({ key: 'none', dueGroup: 'none' }),
        todo({ key: 'late', dueGroup: 'overdue', dueDate: '2026-12-01', bucket: 'rework' }),
        todo({ key: 'soon', dueGroup: 'week', dueDate: '2026-12-12' }),
      ],
    });
    const groups = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(groups).toEqual(['Quá hạn1', 'Trong 7 ngày1', 'Chưa có hạn1']);
    expect(screen.queryByTestId('my-todo-group-today')).not.toBeInTheDocument();
    const late = screen.getByTestId('my-todo-late');
    expect(within(late).getByText('Cần sửa')).toBeInTheDocument();
    expect(within(late).getByRole('button', { name: 'Sửa' })).toBeInTheDocument();
  });

  it('shows studio only when asked and opens the work desk through onOpen', () => {
    const onOpen = vi.fn();
    const item = todo({});
    renderList({ todos: [item], showStudio: true, onOpen });
    expect(screen.getByTestId(`my-todo-studio-${item.key}`)).toHaveTextContent('Studio Mực');
    expect(screen.getByText(/Trang 2–4/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Làm tiếp' }));
    expect(onOpen).toHaveBeenCalledWith(item);
  });

  it('shows the empty state when there is no work', () => {
    renderList({ todos: [], emptyTitle: 'Chương này không có việc của bạn' });
    expect(screen.getByText('Chương này không có việc của bạn')).toBeInTheDocument();
  });

  it('folds three Bible tasks in one due group into one row', () => {
    renderList({
      todos: [1, 2, 3].map((index) =>
        todo({
          key: `bible-${index}`,
          kind: 'bible',
          stageName: 'Bible',
        }),
      ),
    });

    const fold = screen.getByTestId('my-todo-bible-fold-none');
    expect(screen.getAllByTestId('my-todo-bible-fold-none')).toHaveLength(1);
    expect(within(fold).getAllByTestId(/^my-todo-bible-[1-3]$/)).toHaveLength(3);
  });

  it('flat mode groups 3+ Bible tasks of the same series and state, keeps counts real, and hides Mặc định', () => {
    const mkBible = (idx: number, over: Partial<MyTodo> = {}) =>
      todo({
        key: `bible-${idx}`,
        kind: 'bible',
        stageName: 'Bible',
        seriesId: over.seriesId ?? 's1',
        seriesTitle: over.seriesTitle ?? 'Dragon Ball',
        bibleCell: bibleCell({
          seriesId: over.seriesId ?? 's1',
          seriesTitle: over.seriesTitle ?? 'Dragon Ball',
          entryId: `e-${idx}`,
          entryName: `Nhân vật ${idx}`,
          stageName: idx === 2 ? 'Trưởng thành' : 'Mặc định',
        }),
        ...over,
      });

    renderList({
      flat: true,
      todos: [
        mkBible(1),
        mkBible(2),
        mkBible(3),
        // Different series -> must stay separate
        mkBible(4, { seriesId: 's2', seriesTitle: 'One Piece' }),
        // Different state (rework) -> must stay separate
        mkBible(5, { bucket: 'rework', isInProgress: false }),
      ],
    });

    const section = screen.getByTestId('my-todo-group-none');
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('Chưa có hạn');
    expect(section).toHaveTextContent('5');

    const group = screen.getByTestId('my-todo-bible-fold-none-s1-inProgress');
    const toggle = within(group).getByRole('button');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Thiết kế nhân vật và bối cảnh · 3 mục');
    expect(toggle).toHaveTextContent('Dragon Ball');

    // Separate tasks remain visible outside the group
    expect(screen.getByTestId('my-todo-bible-4')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-bible-5')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const child2 = screen.getByTestId('my-todo-bible-2');
    expect(child2).toHaveTextContent('Nhân vật 2 (Trưởng thành)');
    expect(screen.getByTestId('my-todo-bible-1')).not.toHaveTextContent('Mặc định');
  });

  it('flat mode auto-expands a Bible group containing the focusKey item', () => {
    const items = [1, 2, 3].map((idx) =>
      todo({
        key: `bible-${idx}`,
        kind: 'bible',
        stageName: 'Bible',
        bibleCell: bibleCell({
          entryId: `e-${idx}`,
          entryName: `Mục ${idx}`,
          stageName: 'Mặc định',
        }),
      }),
    );

    renderList({ flat: true, todos: items, focusKey: 'bible-2' });

    const group = screen.getByTestId('my-todo-bible-fold-none-s1-inProgress');
    expect(within(group).getByRole('button', { expanded: true })).toBeInTheDocument();
    expect(screen.getByTestId('my-work-focus-flag')).toBeInTheDocument();
    expect(screen.getByTestId('my-todo-bible-2')).toBeInTheDocument();
  });
});
