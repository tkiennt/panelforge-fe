import { describe, it, expect } from 'vitest';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import {
  applyPanelStage,
  labelPanelCast,
  listPanelTargets,
  readPanelCast,
} from './chapterCastStage';

const cast = {
  chapterId: 'c1',
  chapterNumber: 3,
  chapterTitle: '',
  submitGate: { canSubmit: true, blockers: [] },
  gate: { canStart: true, blockers: [] },
  entities: [
    {
      bibleEntryId: 'naruto',
      code: '',
      name: 'Naruto',
      category: 'Character',
      isStub: false,
      isCrowd: false,
      source: 'Speaker',
      bibleStatus: 'Approved',
      chosenByWriter: false,
      panelRevisions: [],
      mentions: [],
      availableRevisions: [
        {
          revisionId: 'r-kid',
          versionNumber: 1,
          variantLabel: 'Lúc nhỏ',
          status: 'Draft',
          isCanonLocked: false,
        },
      ],
    },
  ],
} as ChapterCastDto;

describe('chapterCastStage', () => {
  it('thay bản riêng của một thực thể và giữ thực thể khác của Panel', () => {
    const current = [
      { bibleEntryId: 'naruto', revisionId: 'r-old' },
      { bibleEntryId: 'sasuke', revisionId: 'r-s' },
    ];
    expect(applyPanelStage(current, { bibleEntryId: 'naruto', revisionId: 'r-kid' })).toEqual([
      { bibleEntryId: 'sasuke', revisionId: 'r-s' },
      { bibleEntryId: 'naruto', revisionId: 'r-kid' },
    ]);
  });

  it('gỡ giai đoạn riêng của thực thể khi revisionId null', () => {
    expect(
      applyPanelStage([{ bibleEntryId: 'naruto', revisionId: 'r-kid' }], {
        bibleEntryId: 'naruto',
        revisionId: null,
      }),
    ).toEqual([]);
  });

  it('đọc castRevisions dạng entryId hoặc bibleEntryId và gắn nhãn từ Danh sách thực thể', () => {
    const panel = { castRevisions: [{ entryId: 'naruto', revisionId: 'r-kid' }] } as any;
    const read = readPanelCast(panel);
    expect(read).toEqual([{ bibleEntryId: 'naruto', revisionId: 'r-kid' }]);
    expect(labelPanelCast(read, cast)).toEqual([
      {
        bibleEntryId: 'naruto',
        revisionId: 'r-kid',
        entryName: 'Naruto',
        variantLabel: 'Lúc nhỏ',
        versionNumber: 1,
        status: 'Draft',
      },
    ]);
  });

  it('liệt kê Panel theo thứ tự Trang → Panel', () => {
    const pages = [
      { id: 'p2', pageNumber: 2 },
      { id: 'p1', pageNumber: 1 },
    ] as any;
    const panels = [
      { id: 'a', pageId: 'p2', panelNumber: 1 },
      { id: 'b', pageId: 'p1', panelNumber: 2 },
      { id: 'c', pageId: 'p1', panelNumber: 1 },
    ] as any;
    expect(listPanelTargets(pages, panels).map((t) => t.key)).toEqual(['1.1', '1.2', '2.1']);
  });
});
