import { describe, expect, it } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { MyTaskLotDto } from '@/types/pipeline';
import { flattenMyWork } from '@/shared/views/myWorkItems';
import { stageLabel } from '@/shared/features/production/ChapterStageStepper';
import { writableChapters } from './personalWork';
import {
  formatWorkDeadline,
  parseWorkCalendarDate,
  trimNotificationChapterNumber,
  workDeadlineBucket,
  workNotificationCopy,
  workRoleLabel,
  workStageLabel,
} from './workDisplay';

const cell = (id: string, pageNumber: number, status: MyTaskLotDto['tasks'][number]['status']) => ({
  id,
  pageNumber,
  status,
  isStartable: false,
  isInputOutdated: false,
});
const artistLot: MyTaskLotDto = {
  id: 'lot',
  seriesId: 'story',
  seriesTitle: 'Dragonball',
  chapterId: 'chapter',
  chapterNumber: 3,
  pipelineStageId: 'ink',
  stageName: 'Ink',
  stageOrder: 2,
  assignedRole: 'Artist',
  status: 'Active',
  isOverdue: false,
  tasks: [cell('approved', 1, 'Approved'), cell('open', 2, 'InProgress')],
};

describe('personal series work', () => {
  it('counts one item per open lot, keeps the open page, and includes an unfinished script', () => {
    const items = flattenMyWork([
      {
        workspaceId: 'studio',
        workspaceName: 'Toei Animation',
        reviewQueue: [],
        lots: [artistLot, { ...artistLot, id: 'finished', tasks: artistLot.tasks.slice(0, 1) }],
        scriptChapters: [
          {
            seriesId: 'story',
            seriesTitle: 'Dragonball',
            chapterId: 'script',
            chapterNumber: 2,
            status: 'Draft',
          },
        ],
      },
    ]);
    expect(items.map((item) => item.key)).toEqual(['lot-lot', 'script-script']);
    expect(items[0].pages).toEqual([2]);
    expect(items[0].href).toContain('/artist/desk?chapterId=chapter&stage=ink&page=2');
    expect(items[1].href).toContain('/script/editor?chapterId=script');
  });

  it('sorts writable chapters by deadline and excludes locked chapters', () => {
    const chapter = (
      id: string,
      chapterNumber: number,
      targetReleaseDate?: string,
      isScriptFrozen = false,
    ) => ({ id, chapterNumber, targetReleaseDate, isScriptFrozen }) as ChapterDto;
    expect(
      writableChapters([
        chapter('late', 2, '2026-12-30'),
        chapter('locked', 1, '2026-12-02', true),
        chapter('next', 3, '2026-12-06'),
        chapter('no-date', 4),
      ]).map(({ id }) => id),
    ).toEqual(['next', 'late', 'no-date']);
    expect(writableChapters([])).toEqual([]);
  });

  it('formats a deadline in the same business time zone and categorizes calendar days', () => {
    const midnight = '2026-12-26T18:00:00Z';
    expect(formatWorkDeadline(midnight, 'vi')).toBe('27/12/2026');
    expect(formatWorkDeadline(midnight, 'en')).toBe('12/27/2026');
    expect(parseWorkCalendarDate(midnight)).toEqual(new Date(2026, 11, 27));
    expect(parseWorkCalendarDate('2026-12-27')).toEqual(new Date(2026, 11, 27));
    const now = new Date('2026-12-27T00:00:00Z');
    expect(workDeadlineBucket('2026-12-26', now)).toBe('overdue');
    expect(workDeadlineBucket('2027-01-03', now)).toBe('soon');
    expect(workDeadlineBucket('2027-01-04', now)).toBe('later');
    expect(workDeadlineBucket(null, now)).toBe('undated');
  });

  it('localizes production stages and removes zero decimals from chapter labels', () => {
    expect(workStageLabel('Pencil', 'vi')).toBe('Phác thảo');
    expect(workStageLabel('Pencil', 'en')).toBe('Pencil');
    expect(trimNotificationChapterNumber('Bản thảo Chương 1.00')).toBe('Bản thảo Chương 1');
    expect(trimNotificationChapterNumber('Chapter 7.00 / Chapter 7.05')).toBe(
      'Chapter 7 / Chapter 7.05',
    );
  });

  it.each([
    ['vi', 'Biên kịch', 'Hoạ sĩ', 'Đặt chữ'],
    ['en', 'Writer', 'Artist', 'Letterer'],
  ] as const)('localizes all three contributor roles in %s', (lang, writer, artist, letterer) => {
    expect(workRoleLabel('WRITER', lang)).toBe(writer);
    expect(workRoleLabel('Artist', lang)).toBe(artist);
    expect(workRoleLabel(3, lang)).toBe(letterer);
  });

  it('localizes stored page assignments and preserves the assignment brief', () => {
    const assignment = {
      type: 'AssignmentAssigned',
      title: 'Bạn được giao 1 ô – Pencil',
      message: 'Pencil (hạn 2026-12-26 18:00 UTC)',
    };
    expect(workNotificationCopy(assignment, 'vi')).toEqual({
      title: 'Đã giao 1 ô · Phác thảo',
      message: 'Phác thảo · Hạn 27/12/2026',
    });
    expect(
      workNotificationCopy(
        { ...assignment, message: 'Check panel 3 (hạn 2026-12-26 18:00 UTC)' },
        'en',
      ),
    ).toEqual({
      title: 'Assigned page tasks: 1 · Pencil',
      message: 'Check panel 3 · Due 12/27/2026',
    });
    expect(workNotificationCopy({ ...assignment, title: 'From the studio' }, 'vi').message).toBe(
      'Pencil (hạn 01:00 27/12/2026)',
    );
  });

  it('hides the raw lot id and rewords stale cells', () => {
    const lot = {
      type: 'AssignmentOverdue',
      title: 'Lô việc trễ hạn quá 24 giờ',
      message: 'lô 9c5e5d1d-1f20-4c81-b2d1-ff98bfaa4426. Gia hạn.',
    };
    expect(workNotificationCopy(lot, 'vi').message).toBe('lô #9C5E. Gia hạn.');
    const stale = {
      type: 'AssignmentUpdated',
      title: 'Chương 6: có ô bị ngâm',
      message: 'Có ô đã giao và đủ điều kiện quá 48 giờ mà chưa bắt đầu.',
    };
    expect(workNotificationCopy(stale, 'vi').title).toBe('Chương 6: có ô chậm tiến độ');
    expect(workNotificationCopy(stale, 'vi').message).toContain('sau 48 giờ');
  });

  it('localizes the stage in a page approval', () => {
    const approval = {
      type: 'AssignmentApproved',
      title: 'Ô việc của bạn đã được duyệt',
      message: 'Trang 1 · Letter đã duyệt',
    };
    expect(workNotificationCopy(approval, 'vi').message).toBe('Trang 1 · Đã duyệt Đặt chữ');
    expect(workNotificationCopy(approval, 'en').message).toBe('Page 1 · Lettering approved');
  });

  it('shows that lettering has started even when other pages are still in Pencil', () => {
    const idle = { notStarted: 0, submitted: 0, inReview: 0, changesRequested: 0 };
    expect(
      stageLabel(
        'production',
        [
          { ...idle, stageId: 'pencil', stageOrder: 1, name: 'Pencil', inProgress: 2, approved: 1 },
          { ...idle, stageId: 'letter', stageOrder: 2, name: 'Letter', inProgress: 0, approved: 1 },
        ],
        () => 'Final review',
        true,
      ),
    ).toBe(workStageLabel('Letter'));
  });
});
