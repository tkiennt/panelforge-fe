import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import type { ProducerChapterInfo } from '../lib/chapterProduction';
import type { ChapterColumn } from '../lib/chapterBoard';
import { BoardChapterRow } from './BoardChapterRow';

const NOW = new Date('2026-06-15T12:00:00Z');

const makeInfo = (over: Partial<ProducerChapterInfo> = {}): ProducerChapterInfo => ({
  phase: 'production',
  locked: false,
  prog: [100, 40, 0],
  pageCount: 18,
  targetReleaseDate: null,
  ...over,
  chapter: {
    id: 'ch-1',
    seriesId: 's1',
    chapterNumber: 7,
    title: 'Đêm mưa',
    versionVector: 1,
    createdAt: '2026-01-01T00:00:00Z',
    pagesCount: over.pageCount ?? 18,
    ...over.chapter,
  },
});

const renderRow = (info: ProducerChapterInfo, column: ChapterColumn = 'drawing') =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <ul>
          <BoardChapterRow workspaceId='ws-1' seriesId='s1' info={info} column={column} now={NOW} />
        </ul>
      </MemoryRouter>
    </I18nProvider>,
  );

describe('BoardChapterRow', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('renders an li with overlay link, pages, and omits "Chưa có hạn" when undated', () => {
    renderRow(makeInfo({ phase: 'preProduction', targetReleaseDate: null }), 'script');
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('7');
    expect(item).toHaveTextContent('18 trang');
    expect(item).not.toHaveTextContent('Chưa có hạn');

    const link = screen.getByTestId('chapter-card-ch-1');
    expect(link).toHaveAttribute('title', 'Đêm mưa');
    expect(link).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/s1/production?chapter=ch-1&tab=pre',
    );
    expect(link).toHaveClass('after:absolute', 'after:inset-0');
  });

  it('styles overdue, soon, and later due dates with accessible labels', () => {
    const overdue = renderRow(makeInfo({ targetReleaseDate: '2026-06-10T12:00:00Z' }), 'drawing');
    const overdueTime = overdue.container.querySelector('time');
    expect(overdueTime).toHaveClass('text-studio-danger');
    expect(overdueTime).toHaveAttribute('title', 'Quá hạn');
    expect(overdueTime).toHaveTextContent('(Quá hạn)');
    overdue.unmount();

    const soon = renderRow(makeInfo({ targetReleaseDate: '2026-06-18T12:00:00Z' }), 'drawing');
    const soonTime = soon.container.querySelector('time');
    expect(soonTime).toHaveClass('text-studio-accent-text');
    expect(soonTime).not.toHaveAttribute('title');
    soon.unmount();

    const later = renderRow(makeInfo({ targetReleaseDate: '2026-07-10T12:00:00Z' }), 'drawing');
    const laterTime = later.container.querySelector('time');
    expect(laterTime).not.toHaveClass('text-studio-danger');
    expect(laterTime).not.toHaveClass('text-studio-accent-text');
  });

  it('renders column square dot, label, and status in danger only for rework', () => {
    const rework = renderRow(
      makeInfo({
        progress: {
          chapterId: 'ch-1',
          chapterNumber: 7,
          status: 'InProduction',
          percentComplete: 50,
          pageCount: 18,
          overdueAssignments: 0,
          title: null,
          targetReleaseDate: null,
          panelCount: 0,
          assignmentsByStatus: {},
          stages: [
            {
              stageId: 'st-1',
              name: 'Ink',
              stageOrder: 1,
              notStarted: 0,
              inProgress: 0,
              submitted: 0,
              inReview: 0,
              changesRequested: 2,
              approved: 1,
            },
          ],
        },
      }),
      'drawing',
    );
    const dot = rework.container.querySelector('.rounded-none.size-2');
    expect(dot).toHaveClass(phaseTokens.production.dot);
    expect(rework.getByText('Đang vẽ')).toBeInTheDocument();
    expect(rework.getByText('2 ô cần sửa')).toHaveClass('text-studio-danger');
    rework.unmount();

    const waiting = renderRow(
      makeInfo({
        progress: {
          chapterId: 'ch-1',
          chapterNumber: 7,
          status: 'InProduction',
          percentComplete: 50,
          pageCount: 18,
          overdueAssignments: 0,
          title: null,
          targetReleaseDate: null,
          panelCount: 0,
          assignmentsByStatus: {},
          stages: [
            {
              stageId: 'st-2',
              name: 'Letter',
              stageOrder: 2,
              notStarted: 0,
              inProgress: 0,
              submitted: 3,
              inReview: 0,
              changesRequested: 0,
              approved: 1,
            },
          ],
        },
      }),
      'lettering',
    );
    expect(waiting.getByText('Đặt chữ và duyệt trang')).toBeInTheDocument();
    expect(waiting.getByText('3 ô chờ duyệt')).toHaveClass('text-studio-ink-muted');
  });
});
