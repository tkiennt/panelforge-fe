import { describe, expect, it } from 'vitest';
import type { AiImageDraftDto, AiImageDraftStatus } from '@/services/aiImageDrafts.service';
import type { BibleRevisionEventDto } from '@/services/bible.service';
import {
  bibleDraftsKey,
  extractBibleAssetSha256,
  findMatchingBibleAiDraft,
  formatAiOriginTimestamp,
  parseReferenceEntryIds,
  resolveConceptImageSha256,
} from './bibleAiOrigin';

function makeDraft(overrides: Partial<AiImageDraftDto> = {}): AiImageDraftDto {
  return {
    id: 'draft-1',
    seriesId: 'ser-1',
    chapterId: null,
    pageId: null,
    panelId: null,
    bibleEntryId: 'ent-1',
    usedBibleRevisionId: 'rev-1',
    tool: 'TextToImage',
    purpose: 'Reference',
    backgroundOnly: false,
    status: 'Used',
    requestedByUserId: 'user-req-1',
    instruction: 'Giữ nét mực đậm',
    prompt: 'full prompt',
    promptTemplate: 'template: {subject}',
    bibleRevisionIdsJson: '["rev-1"]',
    referenceEntryIdsJson: '[]',
    parentDraftId: null,
    provider: 'Gemini',
    model: 'gemini-nano-banana-2.1',
    sha256: 'abc123def456',
    createdAt: '2026-12-30T08:00:00Z',
    completedAt: '2026-12-30T08:02:00Z',
    decidedByUserId: 'user-dec-1',
    decidedAt: '2026-12-30T08:05:00Z',
    editablePrompt: 'Tần Mục áo đen',
    lockedConstraints: 'No text, white background',
    kind: 'Bible',
    ...overrides,
  };
}

function makeConceptEvent(overrides: Partial<BibleRevisionEventDto> = {}): BibleRevisionEventDto {
  return {
    id: 'evt-1',
    type: 'ConceptSubmitted',
    actorId: 'user-req-1',
    comment: null,
    imageUrl: null,
    eventHash: 'evt-hash-1',
    createdAt: '2026-12-30T08:05:00Z',
    assetSha256: 'abc123def456',
    ...overrides,
  };
}

describe('bibleAiOrigin', () => {
  describe('bibleDraftsKey', () => {
    it('trả về query key chuẩn cho danh sách nháp AI của mục Bible', () => {
      expect(bibleDraftsKey('ser-1', 'ent-1')).toEqual([
        'ai-studio',
        'bible-drafts',
        'ser-1',
        'ent-1',
      ]);
    });
  });

  describe('extractBibleAssetSha256 & resolveConceptImageSha256', () => {
    it('tách SHA-256 ở cuối /bible/assets/{sha}, bỏ query/hash/trailing slash và không phân biệt hoa thường', () => {
      expect(extractBibleAssetSha256('/api/series/ser-1/bible/assets/AbC123Def')).toBe('AbC123Def');
      expect(
        extractBibleAssetSha256(
          'https://cdn.example.com/API/Series/s1/BIBLE/ASSETS/deadBEEF42///?token=abc#view',
        ),
      ).toBe('deadBEEF42');
      expect(extractBibleAssetSha256('https://example.com/other/manual.png')).toBeNull();
      expect(extractBibleAssetSha256(null)).toBeNull();
      expect(extractBibleAssetSha256('   ')).toBeNull();
    });

    it('ưu tiên assetSha256 trên conceptEvent, rồi imageUrl trên event, và chỉ rơi về fallback khi event thiếu cả hai', () => {
      expect(
        resolveConceptImageSha256(
          { assetSha256: '  sha-event  ', imageUrl: '/bible/assets/sha-url' },
          '/bible/assets/sha-fallback',
        ),
      ).toBe('sha-event');

      expect(
        resolveConceptImageSha256(
          { assetSha256: null, imageUrl: '/api/series/ser-1/bible/assets/sha-url/?x=1#y' },
          '/bible/assets/sha-fallback',
        ),
      ).toBe('sha-url');

      // Event có URL riêng không khớp /bible/assets/{sha}: không được rơi về fallbackImageUrl
      expect(
        resolveConceptImageSha256(
          { assetSha256: null, imageUrl: 'https://cdn.example.com/manual-upload.png' },
          '/api/series/ser-1/bible/assets/sha-fallback',
        ),
      ).toBeNull();

      expect(
        resolveConceptImageSha256(
          { assetSha256: null, imageUrl: null },
          '/api/series/ser-1/bible/assets/sha-fallback',
        ),
      ).toBe('sha-fallback');

      expect(resolveConceptImageSha256(null, '/api/series/ser-1/bible/assets/sha-fallback')).toBe(
        'sha-fallback',
      );
    });
  });

  describe('findMatchingBibleAiDraft', () => {
    it('khớp chính xác khi status === Used, đúng usedBibleRevisionId và SHA-256 không phân biệt hoa thường', () => {
      const draft = makeDraft({ sha256: 'ABC123DEF456' });
      const matched = findMatchingBibleAiDraft({
        drafts: [draft],
        revisionId: 'rev-1',
        conceptEvent: makeConceptEvent({ assetSha256: 'abc123def456' }),
      });

      expect(matched).toBe(draft);
    });

    it('trả về null khi khác revisionId / biến thể', () => {
      const draft = makeDraft({ usedBibleRevisionId: 'rev-other' });
      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        }),
      ).toBeNull();
    });

    it.each<AiImageDraftStatus>(['Ready', 'Discarded', 'Queued', 'Running', 'Failed'])(
      'trả về null khi nháp có trạng thái %s thay vì Used',
      (status) => {
        const draft = makeDraft({ status });
        expect(
          findMatchingBibleAiDraft({
            drafts: [draft],
            revisionId: 'rev-1',
            conceptEvent: makeConceptEvent(),
          }),
        ).toBeNull();
      },
    );

    it('trả về null khi ảnh vẽ tay thay thế ảnh AI trong cùng revision (khác assetSha256 hoặc imageUrl không khớp)', () => {
      const draft = makeDraft({ usedBibleRevisionId: 'rev-1', sha256: 'sha-ai-1' });

      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent({
            assetSha256: 'sha-manual-upload',
            imageUrl: '/api/series/ser-1/bible/assets/sha-manual-upload',
          }),
        }),
      ).toBeNull();

      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent({
            assetSha256: null,
            imageUrl: 'https://cdn.example.com/manual-concept.png',
          }),
          fallbackImageUrl: '/api/series/ser-1/bible/assets/sha-ai-1',
        }),
      ).toBeNull();
    });

    it('khi thiếu assetSha256 thì tách SHA từ /bible/assets/{sha} trên conceptEvent.imageUrl (kèm query/hash/slash, hoa thường)', () => {
      const draft = makeDraft({ sha256: 'SHA-FROM-URL-99' });

      const matched = findMatchingBibleAiDraft({
        drafts: [draft],
        revisionId: 'rev-1',
        conceptEvent: makeConceptEvent({
          assetSha256: null,
          imageUrl:
            'https://api.example.com/api/series/ser-1/BIBLE/Assets/sha-from-url-99/?w=800#img',
        }),
      });

      expect(matched).toBe(draft);
    });

    it('chỉ dùng fallbackImageUrl khi conceptEvent thiếu cả assetSha256 và imageUrl', () => {
      const draft = makeDraft({ sha256: 'sha-fallback-1' });

      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent({ assetSha256: null, imageUrl: null }),
          fallbackImageUrl: '/api/series/ser-1/bible/assets/sha-fallback-1',
        }),
      ).toBe(draft);

      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent({
            assetSha256: null,
            imageUrl: 'https://example.com/custom-manual.png',
          }),
          fallbackImageUrl: '/api/series/ser-1/bible/assets/sha-fallback-1',
        }),
      ).toBeNull();
    });

    it('chọn nháp Used có decidedAt mới nhất bất kể thứ tự mảng và xử lý tie-break / thiếu decidedAt', () => {
      const older = makeDraft({
        id: 'draft-older',
        decidedAt: '2026-12-30T08:00:00Z',
        completedAt: '2026-12-30T07:59:00Z',
        createdAt: '2026-12-30T07:58:00Z',
      });
      const newer = makeDraft({
        id: 'draft-newer',
        decidedAt: '2026-12-30T10:00:00Z',
        completedAt: '2026-12-30T09:59:00Z',
        createdAt: '2026-12-30T09:58:00Z',
      });

      expect(
        findMatchingBibleAiDraft({
          drafts: [older, newer],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        })?.id,
      ).toBe('draft-newer');

      expect(
        findMatchingBibleAiDraft({
          drafts: [newer, older],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        })?.id,
      ).toBe('draft-newer');

      // Thiếu decidedAt thua nháp có decidedAt hợp lệ
      const missingDecided = makeDraft({
        id: 'draft-no-decided',
        decidedAt: null,
        completedAt: '2026-12-31T12:00:00Z',
        createdAt: '2026-12-31T11:00:00Z',
      });
      expect(
        findMatchingBibleAiDraft({
          drafts: [missingDecided, older],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        })?.id,
      ).toBe('draft-older');

      // Cùng decidedAt (hoặc cùng thiếu) -> tie-break theo completedAt rồi createdAt
      const tieEarly = makeDraft({
        id: 'draft-tie-early',
        decidedAt: '2026-12-30T10:00:00Z',
        completedAt: '2026-12-30T09:00:00Z',
        createdAt: '2026-12-30T08:00:00Z',
      });
      const tieLaterCompleted = makeDraft({
        id: 'draft-tie-late',
        decidedAt: '2026-12-30T10:00:00Z',
        completedAt: '2026-12-30T09:30:00Z',
        createdAt: '2026-12-30T07:00:00Z',
      });
      expect(
        findMatchingBibleAiDraft({
          drafts: [tieEarly, tieLaterCompleted],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        })?.id,
      ).toBe('draft-tie-late');

      const tieSameCompleted = makeDraft({
        id: 'draft-tie-created-late',
        decidedAt: null,
        completedAt: '2026-12-30T09:30:00Z',
        createdAt: '2026-12-30T09:10:00Z',
      });
      const tieSameCompletedEarly = makeDraft({
        id: 'draft-tie-created-early',
        decidedAt: null,
        completedAt: '2026-12-30T09:30:00Z',
        createdAt: '2026-12-30T09:00:00Z',
      });
      expect(
        findMatchingBibleAiDraft({
          drafts: [tieSameCompletedEarly, tieSameCompleted],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
        })?.id,
      ).toBe('draft-tie-created-late');
    });

    it('không suy đoán từ comment "Model Sheet AI (...)" khi nháp không khớp', () => {
      const draftWrongSha = makeDraft({ sha256: 'sha-different' });
      const draftReady = makeDraft({ status: 'Ready' });

      expect(
        findMatchingBibleAiDraft({
          drafts: [draftWrongSha, draftReady],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent({
            comment: 'Model Sheet AI (gemini-nano-banana-2.1)',
            assetSha256: 'abc123def456',
          }),
        }),
      ).toBeNull();
    });

    it('trả về null khi đang xem trước tệp cục bộ chưa nộp (isPreviewingLocalFile: true)', () => {
      const draft = makeDraft();
      expect(
        findMatchingBibleAiDraft({
          drafts: [draft],
          revisionId: 'rev-1',
          conceptEvent: makeConceptEvent(),
          isPreviewingLocalFile: true,
        }),
      ).toBeNull();
    });
  });

  describe('parseReferenceEntryIds', () => {
    it('đọc mảng hợp lệ, trim khoảng trắng, bỏ phần tử rỗng/không phải chuỗi và loại trùng', () => {
      expect(parseReferenceEntryIds('[" ent-1 ", "ent-2", "ent-1", "", "   ", 42, null]')).toEqual([
        'ent-1',
        'ent-2',
      ]);
    });

    it('trả về [] với mảng rỗng, chuỗi rỗng, null, JSON không phải mảng và JSON hỏng mà không ném lỗi', () => {
      expect(parseReferenceEntryIds('[]')).toEqual([]);
      expect(parseReferenceEntryIds('')).toEqual([]);
      expect(parseReferenceEntryIds('   ')).toEqual([]);
      expect(parseReferenceEntryIds(null)).toEqual([]);
      expect(parseReferenceEntryIds(undefined)).toEqual([]);
      expect(parseReferenceEntryIds('{"id":1}')).toEqual([]);
      expect(parseReferenceEntryIds('123')).toEqual([]);
      expect(parseReferenceEntryIds('{broken')).toEqual([]);
    });
  });

  describe('formatAiOriginTimestamp', () => {
    it('định dạng ISO hợp lệ gồm giờ và phút cho vi-VN và en-US', () => {
      const iso = '2026-12-30T10:25:00Z';

      const vi = formatAiOriginTimestamp(iso, 'vi-VN');
      expect(vi).not.toBeNull();
      expect(vi).toMatch(/\d{1,2}:\d{2}/);
      expect(vi).toBe(
        new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(iso),
        ),
      );

      const en = formatAiOriginTimestamp(iso, 'en-US');
      expect(en).not.toBeNull();
      expect(en).toMatch(/\d{1,2}:\d{2}/);
      expect(en).toBe(
        new Intl.DateTimeFormat('en-US', { dateStyle: 'short', timeStyle: 'short' }).format(
          new Date(iso),
        ),
      );
    });

    it('trả về null khi đầu vào là null, rỗng hoặc không hợp lệ', () => {
      expect(formatAiOriginTimestamp(null, 'vi-VN')).toBeNull();
      expect(formatAiOriginTimestamp(undefined, 'vi-VN')).toBeNull();
      expect(formatAiOriginTimestamp('', 'vi-VN')).toBeNull();
      expect(formatAiOriginTimestamp('   ', 'en-US')).toBeNull();
      expect(formatAiOriginTimestamp('not-a-valid-iso', 'vi-VN')).toBeNull();
    });
  });
});
