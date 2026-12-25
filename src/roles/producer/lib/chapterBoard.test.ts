import { describe, expect, it } from 'vitest';
import type { ChapterDto } from '@/services/chapter.service';
import type { ChapterProgressDto, StageBreakdownDto } from '@/services/series.service';
import { chapterBoardStatus, chapterColumnOf, groupBoardChapters } from './chapterBoard';
import { computeProducerChapterInfo } from './chapterProduction';

const NOW = new Date('2026-12-22T00:00:00Z');
const stage = (name: string, over: Partial<StageBreakdownDto>): StageBreakdownDto => ({
  stageId: name,
  name,
  stageOrder: 1,
  notStarted: 0,
  inProgress: 0,
  submitted: 0,
  inReview: 0,
  changesRequested: 0,
  approved: 0,
  ...over,
});
const build = (chapter: Partial<ChapterDto>, stages: StageBreakdownDto[] = []) =>
  computeProducerChapterInfo(
    { id: 'c1', chapterNumber: 1, status: 'InProduction', ...chapter } as ChapterDto,
    { chapterId: 'c1', stages } as unknown as ChapterProgressDto,
  );
const place = (info: ReturnType<typeof build>) => {
  const column = chapterColumnOf(info, NOW);
  return column && [column, chapterBoardStatus(info, column).key];
};

describe('chapterBoard', () => {
  it('places pre-production chapters by script state', () => {
    expect(place(build({ status: 'PreProduction' }))).toEqual(['script', 'drafting']);
    expect(place(build({ status: 'PreProduction', scriptStatus: 'InReview' }))).toEqual([
      'script',
      'scriptReview',
    ]);
  });

  it('keeps a chapter in drawing until every drawing cell is approved', () => {
    const pencil = stage('Pencil', { approved: 2 });
    const letter = stage('Letter', { notStarted: 2 });
    expect(
      place(build({}, [pencil, stage('Ink', { inProgress: 1, approved: 1 }), letter])),
    ).toEqual(['drawing', 'progress']);
    expect(place(build({}, [pencil, stage('Ink', { approved: 2 }), letter]))).toEqual([
      'lettering',
      'progress',
    ]);
  });

  it('shows rework before waiting review, counting only the cells of its column', () => {
    const info = build({}, [
      stage('Pencil', { changesRequested: 1, submitted: 3 }),
      stage('Letter', { changesRequested: 5 }),
    ]);
    expect(chapterBoardStatus(info, 'drawing')).toMatchObject({
      key: 'rework',
      params: { count: 1 },
    });
  });

  it('keeps handed-off chapters until readers can see them', () => {
    expect(place(build({ status: 'ChapterApproved' }))).toEqual(['ready', 'approved']);
    expect(place(build({ status: 'ChapterApproved', isHandedOff: true }))).toEqual([
      'ready',
      'handedOff',
    ]);
    expect(
      place(build({ status: 'HandedOffAndPublished', publishedAt: '2026-12-01T00:00:00Z' })),
    ).toBeNull();
  });
});

describe('groupBoardChapters', () => {
  const series = (title: string, chapters: ReturnType<typeof build>[]) => ({
    title,
    id: title,
    chapters,
  });
  it('orders by urgency, then deadline and number, and breaks series ties by title', () => {
    const plain = build({ chapterNumber: 1 });
    const soon = build({ chapterNumber: 2, targetReleaseDate: '2026-12-24' });
    const review = build({ chapterNumber: 3 }, [stage('Pencil', { submitted: 1 })]);
    const rework = build({ chapterNumber: 4 }, [stage('Ink', { changesRequested: 1 })]);
    const late = build({ chapterNumber: 5, targetReleaseDate: '2026-12-18' });
    const older = build({ chapterNumber: 6, targetReleaseDate: '2026-12-17' });
    const tie = build({ chapterNumber: 7, targetReleaseDate: '2026-12-17' });
    const input = [plain, soon, review, rework, late, tie, older];
    const { groups } = groupBoardChapters(
      [series('B', [review]), series('A', [review]), series('Z', input)],
      NOW,
      'en',
      '',
    );
    expect(groups.map((g) => g.title)).toEqual(['Z', 'A', 'B']);
    expect(groups[0].rows.map((r) => r.info.chapter.chapterNumber)).toEqual([6, 7, 5, 4, 3, 2, 1]);
    expect(input[0]).toBe(plain);
  });
  it.each(['12', 'Ch 12', 'CHƯƠNG 12', 'duong pho', 'ĐƯỜNG PHỐ'])(
    'matches %s and counts every matching step before filtering',
    (find) => {
      const items = [
        build({ chapterNumber: 12, title: 'Đường phố' }),
        build({ chapterNumber: 12, title: 'Đường phố', status: 'PreProduction' }),
        build({ chapterNumber: 123, title: 'Khác' }),
        build({
          chapterNumber: 12,
          title: 'Đường phố',
          status: 'HandedOffAndPublished',
          publishedAt: '2026-01-01',
        }),
      ];
      const { groups, counts, total } = groupBoardChapters(
        [series('A', items)],
        NOW,
        'vi',
        find,
        'script',
      );
      expect(total).toBe(3);
      expect(counts).toEqual({ all: 2, drawing: 1, script: 1, lettering: 0, ready: 0 });
      expect(groups[0].rows.map((row) => row.column)).toEqual(['script']);
    },
  );
});
