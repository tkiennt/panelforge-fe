import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { MyTodo } from '@/shared/lib/myTodos';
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
    expect(groups).toEqual(['Quá hạn1', 'Trong 7 ngày1', 'Chưa đặt hạn1']);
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
});
