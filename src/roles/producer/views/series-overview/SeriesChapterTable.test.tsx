import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/lib/i18n';
import type { ChapterDto, ChapterReadinessDto } from '@/services/chapter.service';
import type { StoryArcDto } from '@/services/story.service';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import { SeriesChapterTable } from './SeriesChapterTable';

const NOW = new Date('2026-06-15T12:00:00Z').getTime();

const makeChapter = (
  over: Partial<Omit<ProducerChapterInfo, 'chapter'>> & {
    chapter: Partial<ChapterDto> & Pick<ChapterDto, 'id' | 'chapterNumber'>;
  },
): ProducerChapterInfo => ({
  phase: 'production',
  locked: false,
  prog: [100, 50, 0],
  pageCount: 0,
  targetReleaseDate: null,
  ...over,
  chapter: {
    seriesId: 'ser-1',
    title: null,
    versionVector: 1,
    createdAt: '2026-01-01T00:00:00Z',
    pagesCount: over.pageCount ?? 0,
    ...over.chapter,
  },
});

const makeReadiness = (
  chapterId: string,
  over: Partial<ChapterReadinessDto> = {},
): ChapterReadinessDto => ({
  chapterId,
  seriesId: 'ser-1',
  chapterNumber: 1,
  chapterTitle: 'Chương 1',
  chapterStatus: 'InProduction',
  isHandedOff: false,
  status: 'STARTED',
  canStartProduction: false,
  checks: [],
  blockers: [],
  warnings: [],
  summary: { required: 0, passed: 0, remaining: 0 },
  script: {
    scriptStatus: 'Frozen',
    isScriptFrozen: true,
    hasUnpushedDraftChanges: false,
    pageCount: 20,
    panelCount: 80,
    lineCount: 100,
    unresolvedCommentsCount: 0,
    openFindingsCount: 0,
  },
  bible: {
    requiredTotal: 5,
    readyCount: 3,
    missingDefinitionCount: 2,
    missingArtCount: 0,
    pendingApprovalCount: 0,
    reworkCount: 0,
    crowdOptionalCount: 0,
    nonVisualReadyCount: 0,
    byCategory: [],
  },
  production: {
    totalPages: 20,
    completedPages: 4,
    pageProgressPercent: 20,
    totalTasks: 40,
    approvedTasks: 8,
    submittedTasks: 0,
    inProgressTasks: 4,
    reworkTasks: 0,
    unassignedTasks: 0,
    overdueTasks: 0,
    taskProgressPercent: 20,
    totalPanels: 80,
    approvedPanels: 16,
    panelProgressPercent: 20,
    stages: [],
  },
  evaluatedAt: '2026-06-15T12:00:00Z',
  ...over,
});

const makeArc = (id: string, title: string, chapterIds: string[]): StoryArcDto => ({
  id,
  title,
  order: 1,
  goal: null,
  status: 'Active',
  reopenReason: null,
  rowVersion: 1,
  chapterIds,
});

const renderTable = (props: Partial<React.ComponentProps<typeof SeriesChapterTable>> = {}) =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <SeriesChapterTable
          workspaceId='ws-1'
          seriesId='ser-1'
          chapters={[]}
          arcs={[]}
          readiness={new Map()}
          readinessErrors={new Map()}
          onRetryReadiness={vi.fn()}
          onArchive={vi.fn()}
          now={NOW}
          {...props}
        />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('SeriesChapterTable', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('renders a sorted list with data-variant="list", no table, no dashes and no badge pills', () => {
    const chapters = [
      makeChapter({
        phase: 'published',
        pageCount: 20,
        targetReleaseDate: '2026-01-01T12:00:00Z',
        chapter: {
          id: 'c1',
          chapterNumber: 1,
          title: 'Khởi đầu',
          scriptStatus: 'Frozen',
          isScriptFrozen: true,
          publishedAt: '2026-01-05T12:00:00Z',
        },
      }),
      makeChapter({
        phase: 'production',
        pageCount: 3,
        chapter: {
          id: 'c3',
          chapterNumber: 3,
          title: 'Cao trào',
          scriptStatus: 'Frozen',
          isScriptFrozen: true,
          targetPageCount: 20,
        },
      }),
      makeChapter({
        phase: 'preProduction',
        pageCount: 0,
        chapter: {
          id: 'c2',
          chapterNumber: 2,
          title: '',
          scriptStatus: 'InReview',
        },
      }),
    ];

    renderTable({
      chapters,
      arcs: [makeArc('arc-1', 'Phần 1', ['c3'])],
      readiness: new Map([
        ['c2', makeReadiness('c2')],
        ['c3', makeReadiness('c3')],
      ]),
    });

    const list = screen.getByRole('list', { name: 'Chương' });
    expect(list).toHaveAttribute('data-variant', 'list');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const items = within(list).getAllByRole('listitem');
    expect(items.map((el) => el.getAttribute('data-testid'))).toEqual([
      'overview-row-c3',
      'overview-row-c2',
      'overview-row-c1',
    ]);
    expect(list.textContent).not.toContain('—');
    expect(list.querySelector('[data-tone]')).not.toBeInTheDocument();

    expect(screen.getByTestId('overview-open-c3')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=c3&tab=grid',
    );
    expect(screen.getByTestId('overview-open-c2')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=c2&tab=pre',
    );
    expect(screen.getByTestId('overview-open-c1')).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/ser-1/production?chapter=c1',
    );
  });

  it('joins only existing meta parts, keeps overlay link title and highlights overdue due dates', () => {
    const chapters = [
      makeChapter({
        phase: 'production',
        pageCount: 3,
        targetReleaseDate: '2026-06-10T12:00:00Z',
        chapter: {
          id: 'c-overdue',
          chapterNumber: 4,
          title: 'Trận quyết chiến rất dài',
          scriptStatus: 'Frozen',
          isScriptFrozen: true,
          targetPageCount: 20,
        },
      }),
      makeChapter({
        phase: 'preProduction',
        pageCount: 0,
        targetReleaseDate: '2026-06-25T12:00:00Z',
        chapter: {
          id: 'c-minimal',
          chapterNumber: 2,
          title: 'Mở màn',
          scriptStatus: 'Draft',
        },
      }),
      makeChapter({
        phase: 'published',
        pageCount: 20,
        targetReleaseDate: '2026-01-01T12:00:00Z',
        chapter: {
          id: 'c-pub',
          chapterNumber: 1,
          title: 'Tập 1',
          scriptStatus: 'Frozen',
          isScriptFrozen: true,
          publishedAt: '2026-01-05T12:00:00Z',
        },
      }),
    ];

    renderTable({
      chapters,
      arcs: [makeArc('arc-1', 'Phần 2', ['c-overdue'])],
      readiness: new Map([
        ['c-overdue', makeReadiness('c-overdue')],
        ['c-minimal', makeReadiness('c-minimal')],
      ]),
    });

    const overdueRow = screen.getByTestId('overview-row-c-overdue');
    const overdueLink = screen.getByTestId('overview-open-c-overdue');
    expect(overdueLink).toHaveAttribute('title', 'Trận quyết chiến rất dài');
    expect(overdueLink).toHaveClass('after:absolute', 'after:inset-0');
    expect(overdueRow.querySelector('svg')).toBeInTheDocument();
    expect(overdueRow).toHaveTextContent('Đã khoá · 3/20 trang · Phần 2 · Hạn 10/06');
    expect(within(overdueRow).getByText(/Hạn 10\/06/)).toHaveClass('text-studio-danger');
    expect(within(overdueRow).getByText(/Hạn 10\/06/)).toHaveAttribute('title', 'Quá hạn');

    const minimalRow = screen.getByTestId('overview-row-c-minimal');
    expect(minimalRow).toHaveTextContent('Nháp · Hạn 25/06');
    expect(minimalRow.textContent).not.toMatch(/trang|Phần/);

    const pubRow = screen.getByTestId('overview-row-c-pub');
    expect(pubRow).toHaveTextContent('Đã khoá · 20 trang');
    expect(pubRow.textContent).not.toMatch(/Hạn/);
  });

  it('shows square phase dots, detail lines, loading ellipsis and clickable readiness retry', async () => {
    const user = userEvent.setup();
    const onRetryReadiness = vi.fn();
    const chapters = [
      makeChapter({
        phase: 'postProduction',
        chapter: {
          id: 'c-sched',
          chapterNumber: 7,
          title: 'Hẹn giờ',
          publishedAt: '2099-12-20T12:00:00Z',
        },
      }),
      makeChapter({
        phase: 'postProduction',
        chapter: { id: 'c-accept', chapterNumber: 6, title: 'Chờ chốt' },
      }),
      makeChapter({
        phase: 'preProduction',
        chapter: { id: 'c-bible', chapterNumber: 5, title: 'Thiếu Bible' },
      }),
      makeChapter({
        phase: 'preProduction',
        chapter: { id: 'c-err', chapterNumber: 4, title: 'Lỗi readiness' },
      }),
      makeChapter({
        phase: 'preProduction',
        chapter: { id: 'c-loading', chapterNumber: 3, title: 'Đang tải' },
      }),
      makeChapter({
        phase: 'production',
        chapter: { id: 'c-prod', chapterNumber: 2, title: 'Đang vẽ' },
      }),
      makeChapter({
        phase: 'published',
        chapter: {
          id: 'c-pub',
          chapterNumber: 1,
          title: 'Đã ra mắt',
          publishedAt: '2026-01-05T12:00:00Z',
        },
      }),
    ];

    renderTable({
      chapters,
      readiness: new Map([
        ['c-prod', makeReadiness('c-prod')],
        ['c-bible', makeReadiness('c-bible')],
      ]),
      readinessErrors: new Map([['c-err', true]]),
      onRetryReadiness,
    });

    const prodDot = screen.getByTestId('overview-row-c-prod').querySelector('.rounded-none.size-2');
    expect(prodDot).toHaveClass(phaseTokens.production.dot);
    expect(screen.getByTestId('overview-row-c-prod')).toHaveTextContent('Đang sản xuất');
    expect(screen.getByTestId('overview-row-c-prod')).toHaveTextContent('Xong hết 4/20 trang');

    expect(screen.getByTestId('overview-row-c-bible')).toHaveTextContent(
      'Bible: còn 2 mục cần chốt',
    );
    expect(screen.getByTestId('overview-row-c-accept')).toHaveTextContent('Đang chờ Producer chốt');
    expect(screen.getByTestId('overview-row-c-sched')).toHaveTextContent('Hẹn phát hành 20/12');
    expect(screen.getByTestId('overview-row-c-loading')).toHaveTextContent('…');
    expect(screen.getByTestId('overview-row-c-pub')).toHaveTextContent('Phát hành 05/01');

    const errRow = screen.getByTestId('overview-row-c-err');
    const retryBtn = within(errRow).getByRole('button', { name: 'Thử lại' });
    expect(retryBtn.closest('.relative.z-10')).not.toBeNull();
    await user.click(retryBtn);
    expect(onRetryReadiness).toHaveBeenCalledTimes(1);
  });
});
