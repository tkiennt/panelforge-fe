import { describe, it, expect } from 'vitest';
import {
  extractScriptCharacters,
  formatScriptAppearance,
  isCharacterCompliant,
} from './chapterScript';
import type { ScriptVersionRow } from '@/services/chapter.service';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';

describe('chapterScript pure functions', () => {
  it('gom nhân vật từ các dòng Dialogue và Thought, đếm đúng số lời', () => {
    const rows: ScriptVersionRow[] = [
      {
        key: 'r1',
        type: 'Action',
        page: 1,
        panel: 1,
        text: 'Mặt trời mọc trên cánh đồng',
      },
      {
        key: 'r2',
        type: 'Dialogue',
        page: 1,
        panel: 1,
        label: 'Ren',
        text: 'Hôm nay trời đẹp quá.',
      },
      {
        key: 'r3',
        type: 'Thought',
        page: 1,
        panel: 2,
        label: 'Ren',
        text: 'Liệu Kaito có đến không?',
      },
      {
        key: 'r4',
        type: 'Dialogue',
        page: 2,
        panel: 1,
        label: 'Kaito',
        text: 'Tôi đã tới rồi đây!',
      },
      {
        key: 'r5',
        type: 'Narration',
        page: 2,
        panel: 2,
        text: 'Cả hai nhìn nhau mỉm cười.',
      },
    ];

    const result = extractScriptCharacters(rows);
    expect(result).toHaveLength(2);

    const ren = result.find((c) => c.name === 'Ren');
    expect(ren).toBeDefined();
    expect(ren?.lineCount).toBe(2);

    const kaito = result.find((c) => c.name === 'Kaito');
    expect(kaito).toBeDefined();
    expect(kaito?.lineCount).toBe(1);
  });

  it('xác định vị trí đầu tiên chính xác khi nhân vật xuất hiện ở nhiều khung/trang', () => {
    const rows: ScriptVersionRow[] = [
      {
        key: 'r1',
        type: 'Dialogue',
        page: 2,
        panel: 3,
        label: 'Aoi',
        text: 'Câu nói sau ở trang 2',
      },
      {
        key: 'r2',
        type: 'Dialogue',
        page: 1,
        panel: 2,
        label: 'Aoi',
        text: 'Câu nói đầu tiên ở trang 1 khung 2',
      },
      {
        key: 'r3',
        type: 'Thought',
        page: 1,
        panel: 4,
        label: 'Aoi',
        text: 'Câu nói sau ở trang 1 khung 4',
      },
    ];

    const result = extractScriptCharacters(rows);
    expect(result).toHaveLength(1);
    expect(result[0].firstAppearance).toEqual({ page: 1, panel: 2 });
    expect(formatScriptAppearance(result[0].firstAppearance)).toBe('Tr.1 K2');
  });

  it('xử lý dòng không có khung: không ghi K1 hoặc K0', () => {
    const rows: ScriptVersionRow[] = [
      {
        key: 'r1',
        type: 'Dialogue',
        page: 3,
        panel: 0, // Không có số khung
        label: 'Kuro',
        text: 'Tiếng gọi vang lên từ xa.',
      },
    ];

    const result = extractScriptCharacters(rows);
    expect(result).toHaveLength(1);
    expect(result[0].firstAppearance.panel).toBeNull();
    // Không có số khung thì chỉ hiển thị "Tr.3", tuyệt đối không ghi "K1"
    expect(formatScriptAppearance(result[0].firstAppearance)).toBe('Tr.3');
  });

  it('hai nhân vật cùng tên trong Bible khi không có ID: không tự ý gán nối', () => {
    const rows: ScriptVersionRow[] = [
      {
        key: 'r1',
        type: 'Dialogue',
        page: 1,
        panel: 1,
        label: 'Yuki',
        text: 'Tôi là ai?',
      },
    ];

    // Có 2 nhân vật cùng tên "Yuki" trong Bible
    const bibleEntries: BibleEntryDto[] = [
      {
        id: 'entry-yuki-1',
        seriesBibleId: 'sb-1',
        category: 'Character',
        code: 'YUK1',
        name: 'Yuki',
        description: 'Yuki nữ thần băng tuyết',
        detailsJson: '{}',
        createdAt: '2026-01-01',
      },
      {
        id: 'entry-yuki-2',
        seriesBibleId: 'sb-1',
        category: 'Character',
        code: 'YUK2',
        name: 'Yuki',
        description: 'Yuki kiếm sĩ mù',
        detailsJson: '{}',
        createdAt: '2026-01-01',
      },
    ];

    const castItems: ChapterCastItemDto[] = [
      {
        bibleEntryId: 'entry-yuki-1',
        code: 'YUK1',
        name: 'Yuki',
        category: 'Character',
        isStub: false,
        isCrowd: false,
        source: 'Speaker',
        bibleStatus: 'Active',
        chosenByWriter: true,
        panelRevisions: [],
        availableRevisions: [],
        mentions: [],
      },
      {
        bibleEntryId: 'entry-yuki-2',
        code: 'YUK2',
        name: 'Yuki',
        category: 'Character',
        isStub: false,
        isCrowd: false,
        source: 'Speaker',
        bibleStatus: 'Active',
        chosenByWriter: true,
        panelRevisions: [],
        availableRevisions: [],
        mentions: [],
      },
    ];

    const result = extractScriptCharacters(rows, castItems, bibleEntries);
    expect(result).toHaveLength(1);
    // Vì không thể nối chắc chắn giữa 2 mục cùng tên nên không gán ID
    expect(result[0].bibleEntryId).toBeNull();
    expect(result[0].status).toBe('missing_bible');
  });

  it('nối đúng bằng ID qua castRevisions khi tên trùng lặp', () => {
    const rows: ScriptVersionRow[] = [
      {
        key: 'r1',
        type: 'Dialogue',
        page: 1,
        panel: 1,
        label: 'Yuki',
        text: 'Tôi là Yuki kiếm sĩ.',
        castRevisions: [{ entryId: 'entry-yuki-2', revisionId: 'rev-2' }],
      },
    ];

    const castItems: ChapterCastItemDto[] = [
      {
        bibleEntryId: 'entry-yuki-1',
        code: 'YUK1',
        name: 'Yuki',
        category: 'Character',
        isStub: false,
        isCrowd: false,
        source: 'Speaker',
        bibleStatus: 'Active',
        chosenByWriter: true,
        panelRevisions: [],
        availableRevisions: [],
        mentions: [],
      },
      {
        bibleEntryId: 'entry-yuki-2',
        code: 'YUK2',
        name: 'Yuki',
        category: 'Character',
        isStub: false,
        isCrowd: false,
        source: 'Speaker',
        bibleStatus: 'Active',
        boundRevision: {
          revisionId: 'rev-2',
          versionNumber: 2,
          variantLabel: 'Arc 1 - Kiếm sĩ',
          status: 'CanonLocked',
          isCanonLocked: true,
        },
        chosenByWriter: true,
        panelRevisions: [],
        availableRevisions: [],
        mentions: [],
      },
    ];

    const result = extractScriptCharacters(rows, castItems);
    expect(result).toHaveLength(1);
    expect(result[0].bibleEntryId).toBe('entry-yuki-2');
    expect(result[0].status).toBe('canon_locked');
    expect(result[0].variantLabel).toBe('Arc 1 - Kiếm sĩ');
    expect(isCharacterCompliant(result[0])).toBe(true);
  });
});
