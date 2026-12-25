import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import type { DashboardMemberRow } from '../lib/studioDashboard';
import { BoardMemberList } from './BoardMemberList';

const makeMember = (
  over: Partial<DashboardMemberRow> & { userId: string },
): DashboardMemberRow => ({
  fullName: `Member ${over.userId}`,
  roles: ['ARTIST'],
  open: 2,
  overdue: 0,
  waitingReview: 0,
  done: 0,
  inProgress: 2,
  total: 2,
  completionPercent: 0,
  ...over,
});

const renderList = (members: DashboardMemberRow[], seriesId?: string | null) =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <BoardMemberList workspaceId='ws-1' members={members} seriesId={seriesId} />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('BoardMemberList', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('sorts by overdue then open work, hides MEMBER role, and highlights only overdue count', () => {
    renderList([
      makeMember({ userId: 'u-low', fullName: 'An', open: 3, overdue: 0 }),
      makeMember({ userId: 'u-open', fullName: 'Bình', open: 9, overdue: 0 }),
      makeMember({
        userId: 'u-over',
        fullName: 'Cường',
        roles: ['MEMBER', 'ARTIST', 'LETTERER'],
        open: 6,
        waitingReview: 2,
        overdue: 1,
      }),
    ]);

    const rows = screen.getAllByRole('listitem');
    expect(rows.map((el) => el.getAttribute('data-testid'))).toEqual([
      'board-member-row-u-over',
      'board-member-row-u-open',
      'board-member-row-u-low',
    ]);
    expect(rows[0]).toHaveTextContent('Artist, Letterer');
    expect(rows[0]).not.toHaveTextContent('Thành viên');
    expect(rows[0]).toHaveTextContent('6 việc mở · 2 chờ duyệt · 1 trễ');
    expect(within(rows[0]).getByText('1 trễ')).toHaveClass('text-studio-danger');
    expect(rows[0].querySelectorAll('.text-studio-danger')).toHaveLength(1);
    expect(within(rows[0]).getByRole('link', { name: 'Cường' })).toHaveAttribute(
      'href',
      '/workspaces/ws-1/board?assignee=u-over',
    );
  });

  it('includes seriesId in member links when provided', () => {
    renderList([makeMember({ userId: 'u1', fullName: 'Hùng Trần' })], 'ser-9');
    expect(screen.getByRole('link', { name: 'Hùng Trần' })).toHaveAttribute(
      'href',
      '/workspaces/ws-1/board?series=ser-9&assignee=u1',
    );
  });

  it('shows 20 members at first and loads 20 more per click with a neutral label', () => {
    const members = Array.from({ length: 45 }, (_, i) =>
      makeMember({ userId: `u-${i}`, fullName: `Người ${i}`, open: 45 - i }),
    );
    renderList(members);

    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    const btn = screen.getByTestId('board-members-show-more');
    expect(btn).toHaveTextContent('Xem thêm (20/45)');
    expect(btn.textContent).not.toMatch(/chương/i);

    fireEvent.click(btn);
    expect(screen.getAllByRole('listitem')).toHaveLength(40);
    expect(screen.getByTestId('board-members-show-more')).toHaveTextContent('Xem thêm (40/45)');

    fireEvent.click(screen.getByTestId('board-members-show-more'));
    expect(screen.getAllByRole('listitem')).toHaveLength(45);
    expect(screen.queryByTestId('board-members-show-more')).not.toBeInTheDocument();
  });
});
