import { describe, expect, it } from 'vitest';
import type { ChapterProgressDto, SeriesProgressDto } from '@/services/series.service';
import { aggregateWorkload, buildChapterRows } from './studioDashboard';

const chapter = (p: Partial<ChapterProgressDto>): ChapterProgressDto => ({
  chapterId: 'c',
  chapterNumber: 1,
  title: null,
  status: 'InProduction',
  targetReleaseDate: null,
  pageCount: 0,
  panelCount: 0,
  percentComplete: 0,
  stages: [],
  assignmentsByStatus: {},
  overdueAssignments: 0,
  ...p,
});

const progress = (p: Partial<SeriesProgressDto>): SeriesProgressDto => ({
  seriesId: 's',
  generatedAt: '',
  chapters: [],
  workload: [],
  overdue: [],
  burndown: [],
  ...p,
});

describe('buildChapterRows', () => {
  it('puts open chapters first, nearest deadline first, and drops archived ones', () => {
    const rows = buildChapterRows(
      [
        { id: 'a', title: 'A' },
        { id: 'b', title: 'B' },
      ],
      [
        progress({
          chapters: [
            chapter({ chapterId: 'pub', status: 'HandedOffAndPublished' }),
            chapter({ chapterId: 'nodue', chapterNumber: 2 }),
            chapter({ chapterId: 'arch', status: 'Archived' }),
          ],
        }),
        progress({ chapters: [chapter({ chapterId: 'soon', targetReleaseDate: '2026-01-01' })] }),
      ],
    );
    expect(rows.map((r) => r.chapterId)).toEqual(['soon', 'nodue', 'pub']);
    expect(rows[0].seriesTitle).toBe('B');
    expect(rows[2].percentComplete).toBe(100);
  });

  it('tolerates series whose progress has not loaded', () => {
    expect(buildChapterRows([{ id: 'a', title: 'A' }], [undefined])).toEqual([]);
  });
});

const work = (
  userId: string,
  role: string,
  open: number,
  waitingReview: number,
  overdue: number,
  done: number,
) => ({
  userId,
  fullName: userId.toUpperCase(),
  role,
  open,
  overdue,
  waitingReview,
  done,
});

describe('aggregateWorkload', () => {
  it('sums one member across series; open already includes review and overdue', () => {
    const rows = aggregateWorkload([
      progress({ workload: [work('u', 'Artist', 3, 1, 1, 2)] }),
      progress({ workload: [work('u', 'Letterer', 0, 0, 0, 5)] }),
    ]);
    expect(rows[0]).toMatchObject({
      userId: 'u',
      roles: ['ARTIST', 'LETTERER'],
      open: 3,
      waitingReview: 1,
      inProgress: 2,
      overdue: 1,
      done: 7,
      total: 10,
      completionPercent: 70,
    });
  });

  it('lists every studio member, idle ones last, and skips rejected invites', () => {
    const rows = aggregateWorkload(
      [progress({ workload: [work('u', 'Artist', 1, 0, 0, 0)] })],
      [
        { userId: 'idle', fullName: 'Idle', role: 4, status: 'Active' },
        { userId: 'u', fullName: 'U', role: 'Artist', status: 'Active' },
        { userId: 'inv', fullName: 'Invited', role: 'Writer', status: 'Pending' },
        { userId: 'no', fullName: 'Nope', role: 'Writer', status: 'Rejected' },
      ],
    );
    expect(rows.map((r) => r.userId)).toEqual(['u', 'idle', 'inv']);
    expect(rows[1]).toMatchObject({ roles: ['EDITOR'], total: 0, completionPercent: null });
    expect(rows[2].isPending).toBe(true);
  });
});
