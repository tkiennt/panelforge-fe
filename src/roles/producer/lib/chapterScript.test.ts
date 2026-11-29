import { describe, it, expect } from 'vitest';
import {
  extractScriptCharacters,
  formatScriptAppearance,
  isCharacterCompliant,
  normalizeSpeakerName,
  isBibleEntryUsedInChapter,
  filterUsedBibleEntries,
  resolveScriptVersionId,
} from './chapterScript';
import type { ScriptVersionRow, ScriptVersionSummaryDto } from '@/services/chapter.service';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import type { BibleEntryDto } from '@/services/bible.service';

describe('chapterScript pure functions', () => {
  describe('resolveScriptVersionId', () => {
    it('đã chốt: chỉ dùng frozenScriptVersionId, thiếu ID thì trả về null (trống) không lấy versions[0]', () => {
      const versions: ScriptVersionSummaryDto[] = [
        {
          id: 'ver-fallback',
          versionNumber: 1,
          message: 'Init',
          authorUserId: 'u1',
          createdAt: '2026-11-20',
          lineCount: 10,
          contentHash: 'hash',
        },
      ];

      // Đã chốt nhưng không có frozenScriptVersionId
      const resultMissing = resolveScriptVersionId(
        { isScriptFrozen: true, frozenScriptVersionId: null, scriptStatus: 'Frozen' },
        'preProduction',
        versions,
      );
      expect(resultMissing).toBeNull();

      // Đã chốt ở giai đoạn production
      const resultProdMissing = resolveScriptVersionId(
        { frozenScriptVersionId: undefined },
        'production',
        versions,
      );
      expect(resultProdMissing).toBeNull();

      // Đã chốt có ID
      const resultWithId = resolveScriptVersionId(
        { isScriptFrozen: true, frozenScriptVersionId: 'frozen-ver-123' },
        'preProduction',
        versions,
      );
      expect(resultWithId).toBe('frozen-ver-123');
    });

    it('InReview: ưu tiên lastSubmittedVersionId, thiếu ID thì chọn bản có submittedAt mới nhất dù mảng không theo thứ tự', () => {
      // Có lastSubmittedVersionId
      const resWithLast = resolveScriptVersionId(
        { scriptStatus: 'InReview', lastSubmittedVersionId: 'sub-99' },
        'preProduction',
        [],
      );
      expect(resWithLast).toBe('sub-99');

      // Thiếu lastSubmittedVersionId, mảng versions đảo lộn thứ tự thời gian
      const unorderedVersions: ScriptVersionSummaryDto[] = [
        {
          id: 'ver-old',
          versionNumber: 1,
          message: 'Old',
          authorUserId: 'u1',
          createdAt: '2026-11-01',
          submittedAt: '2026-11-05T10:00:00Z',
          lineCount: 10,
          contentHash: 'h1',
        },
        {
          id: 'ver-newest',
          versionNumber: 3,
          message: 'Newest',
          authorUserId: 'u1',
          createdAt: '2026-11-20',
          submittedAt: '2026-11-25T15:30:00Z', // Mới nhất
          lineCount: 15,
          contentHash: 'h3',
        },
        {
          id: 'ver-mid',
          versionNumber: 2,
          message: 'Mid',
          authorUserId: 'u1',
          createdAt: '2026-11-10',
          submittedAt: '2026-11-15T12:00:00Z',
          lineCount: 12,
          contentHash: 'h2',
        },
        {
          id: 'ver-draft',
          versionNumber: 4,
          message: 'Draft',
          authorUserId: 'u1',
          createdAt: '2026-11-26',
          submittedAt: null, // Chưa submit
          lineCount: 20,
          contentHash: 'h4',
        },
      ];

      const resLatest = resolveScriptVersionId(
        { scriptStatus: 'InReview', lastSubmittedVersionId: null },
        'preProduction',
        unorderedVersions,
      );
      expect(resLatest).toBe('ver-newest');
    });

    it('Draft, không có scriptStatus hoặc trạng thái lạ: trả về null (trống)', () => {
      const versions: ScriptVersionSummaryDto[] = [
        {
          id: 'ver-1',
          versionNumber: 1,
          message: 'Init',
          authorUserId: 'u1',
          createdAt: '2026-11-20',
          submittedAt: '2026-11-20T10:00:00Z',
          lineCount: 10,
          contentHash: 'h1',
        },
      ];

      expect(
        resolveScriptVersionId({ scriptStatus: 'Draft' }, 'preProduction', versions),
      ).toBeNull();
      expect(resolveScriptVersionId({ scriptStatus: null }, 'preProduction', versions)).toBeNull();
      expect(
        resolveScriptVersionId({ scriptStatus: 'StrangeCustomStatus' }, 'preProduction', versions),
      ).toBeNull();
    });
  });

  describe('isBibleEntryUsedInChapter & filterUsedBibleEntries', () => {
    it('mục Bible không dùng trong chương bị loại; chỉ hiện mục có trong castData.entities hoặc rows.refs', () => {
      const entries: BibleEntryDto[] = [
        {
          id: 'entry-loc-1',
          seriesBibleId: 'sb-1',
          category: 'Location',
          code: 'LOC1',
          name: 'Phòng trà',
          description: '',
          detailsJson: '{}',
          createdAt: '2026-01-01',
        },
        {
          id: 'entry-loc-2',
          seriesBibleId: 'sb-1',
          category: 'Location',
          code: 'LOC2',
          name: 'Lâu đài quỷ',
          description: '',
          detailsJson: '{}',
          createdAt: '2026-01-01',
        },
        {
          id: 'entry-prop-1',
          seriesBibleId: 'sb-1',
          category: 'Prop',
          code: 'PRP1',
          name: 'Kiếm gãy',
          description: '',
          detailsJson: '{}',
          createdAt: '2026-01-01',
        },
      ];

      const castEntities: ChapterCastItemDto[] = [
        {
          bibleEntryId: 'entry-loc-1',
          code: 'LOC1',
          name: 'Phòng trà',
          category: 'Location',
          isStub: false,
          isCrowd: false,
          source: 'Highlight',
          bibleStatus: 'Active',
          chosenByWriter: true,
          panelRevisions: [],
          availableRevisions: [],
          mentions: [],
        },
      ];

      const scriptRows: ScriptVersionRow[] = [
        {
          key: 'r1',
          type: 'Action',
          page: 1,
          panel: 1,
          text: 'Hero cầm kiếm gãy',
          refs: [{ entryId: 'entry-prop-1', surfaceText: 'kiếm gãy' }],
        },
      ];

      // entry-loc-1 có trong castEntities -> used
      expect(isBibleEntryUsedInChapter(entries[0], castEntities, scriptRows)).toBe(true);
      // entry-loc-2 không có trong castEntities lẫn refs -> KHÔNG used (bị loại)
      expect(isBibleEntryUsedInChapter(entries[1], castEntities, scriptRows)).toBe(false);
      // entry-prop-1 có trong refs -> used
      expect(isBibleEntryUsedInChapter(entries[2], castEntities, scriptRows)).toBe(true);

      const filtered = filterUsedBibleEntries(entries, castEntities, scriptRows);
      expect(filtered).toHaveLength(2);
      expect(filtered.map((e) => e.id)).toEqual(['entry-loc-1', 'entry-prop-1']);
    });
  });

  describe('extractScriptCharacters', () => {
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

    it('chuẩn hoá tên có hậu tố (nghĩ): gộp chung với tên gốc', () => {
      const rows: ScriptVersionRow[] = [
        {
          key: 'r1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Ren',
          text: 'Chào buổi sáng!',
        },
        {
          key: 'r2',
          type: 'Thought',
          page: 1,
          panel: 2,
          label: 'Ren (nghĩ)',
          text: 'Hôm nay mệt thật.',
        },
        {
          key: 'r3',
          type: 'Thought',
          page: 2,
          panel: 1,
          label: 'Ren (Nghĩ)',
          text: 'Không biết đã mấy giờ rồi.',
        },
      ];

      expect(normalizeSpeakerName('Ren (nghĩ)')).toBe('ren');
      expect(normalizeSpeakerName('Ren (Nghĩ)')).toBe('ren');

      const result = extractScriptCharacters(rows);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('Ren');
      expect(result[0].lineCount).toBe(3);
    });

    it('entityId của dòng không bị coi là ID Bible', () => {
      const rows: ScriptVersionRow[] = [
        {
          key: 'line:guid-line-123',
          entityId: 'guid-line-123', // ID dòng kịch bản, KHÔNG PHẢI ID Bible
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Hero',
          text: 'Tôi là anh hùng.',
        },
      ];

      const bibleEntries: BibleEntryDto[] = [
        {
          id: 'bible-hero-id',
          seriesBibleId: 'sb-1',
          category: 'Character',
          code: 'HERO',
          name: 'Hero',
          description: 'Dũng sĩ',
          detailsJson: '{}',
          createdAt: '2026-01-01',
        },
      ];

      const result = extractScriptCharacters(rows, [], bibleEntries);
      expect(result).toHaveLength(1);
      // Không được lấy 'guid-line-123' làm bibleEntryId
      expect(result[0].bibleEntryId).not.toBe('guid-line-123');
      // Nối được với 'bible-hero-id' qua tên duy nhất
      expect(result[0].bibleEntryId).toBe('bible-hero-id');
    });

    it('ID mâu thuẫn thì không gán và không quay lại so tên', () => {
      const rows: ScriptVersionRow[] = [
        {
          key: 'r1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Yuki',
          text: 'Lời thoại 1',
          refs: [{ entryId: 'entry-yuki-1', surfaceText: 'Yuki' }],
        },
        {
          key: 'r2',
          type: 'Dialogue',
          page: 1,
          panel: 2,
          label: 'Yuki',
          text: 'Lời thoại 2',
          refs: [{ entryId: 'entry-yuki-2', surfaceText: 'Yuki' }], // ID mâu thuẫn!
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
      ];

      const result = extractScriptCharacters(rows, castItems);
      expect(result).toHaveLength(1);
      // Mâu thuẫn giữa entry-yuki-1 và entry-yuki-2: không gán và không quay lại so tên
      expect(result[0].bibleEntryId).toBeNull();
      expect(result[0].status).toBe('missing_bible');
    });

    it('nhân vật quần chúng (isCrowd) không cần canon: không tính là chưa đạt, hiện chip Quần chúng', () => {
      const rows: ScriptVersionRow[] = [
        {
          key: 'r1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Dân làng A',
          text: 'Cháy nhà rồi bà con ơi!',
        },
      ];

      const castItems: ChapterCastItemDto[] = [
        {
          bibleEntryId: 'entry-villager-a',
          code: 'VIL1',
          name: 'Dân làng A',
          category: 'Character',
          isStub: false,
          isCrowd: true, // Quần chúng
          source: 'Speaker',
          bibleStatus: 'Active',
          chosenByWriter: true,
          panelRevisions: [],
          availableRevisions: [],
          mentions: [],
        },
      ];

      const result = extractScriptCharacters(rows, castItems);
      expect(result).toHaveLength(1);
      expect(result[0].isCrowd).toBe(true);
      expect(result[0].status).toBe('crowd');
      // Không bị tính là chưa đạt
      expect(isCharacterCompliant(result[0])).toBe(true);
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
          panel: 0,
          label: 'Kuro',
          text: 'Tiếng gọi vang lên từ xa.',
        },
      ];

      const result = extractScriptCharacters(rows);
      expect(result).toHaveLength(1);
      expect(result[0].firstAppearance.panel).toBeNull();
      expect(formatScriptAppearance(result[0].firstAppearance)).toBe('Tr.3');
    });

    it('nối đúng bằng ID qua mentions khi tên trùng lặp', () => {
      const rows: ScriptVersionRow[] = [
        {
          key: 'line:line-uuid-1',
          entityId: 'line-uuid-1',
          type: 'Dialogue',
          page: 1,
          panel: 1,
          label: 'Yuki',
          text: 'Tôi là Yuki kiếm sĩ.',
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
          mentions: [
            {
              lineId: 'line-uuid-1',
              lineOrder: 1,
              surfaceText: 'Yuki',
              kind: 0,
              pageNumber: 1,
              panelNumber: 1,
            },
          ],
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
});
