import { describe, expect, it } from 'vitest';
import type { PipelineStageDto } from '@/services/pipeline.service';
import {
  buildArtistFocusStages,
  resolveArtworkVersionStripSlot,
  resolveCanvasPageFrame,
  isDeviationOnReplacedArtwork,
  resolveDefaultArtworkUploadMode,
  resolvePanelOverlayDisplay,
  resolveStageKey,
  resolveVersionScope,
} from './artistDeskHelpers';

const stage = (over: Partial<PipelineStageDto>): PipelineStageDto => ({
  id: 'stage',
  name: 'Stage',
  slug: 'stage',
  stageOrder: 1,
  isApprovalGate: false,
  isInitial: false,
  isTerminal: false,
  isEnabled: true,
  ...over,
});

describe('buildArtistFocusStages', () => {
  it('không hiển thị Color khi pipeline bộ truyện không bật công đoạn này', () => {
    const result = buildArtistFocusStages([
      stage({ id: 'pencil', name: 'Pencil', slug: 'pencil', stageOrder: 1 }),
      stage({ id: 'ink', name: 'Ink', slug: 'ink', stageOrder: 2 }),
      stage({ id: 'color', name: 'Color', slug: 'color', stageOrder: 3, isEnabled: false }),
      stage({ id: 'letter', name: 'Letter', slug: 'lettering', stageOrder: 4 }),
    ]);

    expect(result.map((item) => item.key)).toEqual(['pencil', 'ink']);
  });

  it('vẫn hiển thị Color khi pipeline bật Color', () => {
    const result = buildArtistFocusStages([
      stage({ id: 'color', name: 'Color', slug: 'color', stageOrder: 3 }),
    ]);

    expect(result.map((item) => item.key)).toEqual(['pencil', 'ink', 'color']);
  });
  it('giữ công đoạn Letter khi bàn làm việc yêu cầu', () => {
    const lettering = stage({ id: 'letter', name: 'Letter', slug: 'lettering' });
    expect(buildArtistFocusStages([lettering], true).at(-1)).toMatchObject({
      id: 'letter',
      key: 'lettering',
    });
  });
});

describe('resolveStageKey', () => {
  it('coi Color như công đoạn vẽ Ink khi có slug color', () => {
    expect(resolveStageKey({ slug: 'color', name: 'Color' })).toBe('ink');
  });

  it('coi Color như công đoạn vẽ Ink khi tên tiếng Việt "Tô màu"', () => {
    expect(resolveStageKey({ slug: '', name: 'Tô màu' })).toBe('ink');
  });

  it('giữ nguyên kết quả cho Pencil, Ink và Letter', () => {
    expect(resolveStageKey({ slug: 'pencil', name: 'Pencil' })).toBe('pencil');
    expect(resolveStageKey({ slug: 'ink', name: 'Ink' })).toBe('ink');
    expect(resolveStageKey({ slug: 'lettering', name: 'Letter' })).toBe('lettering');
  });
});

describe('resolvePanelOverlayDisplay', () => {
  it('khi trang có khung và đã có ảnh cả trang ở chế độ page vẫn hiện nét viền khung, cho chọn khung và không vẽ đè ảnh khung', () => {
    expect(
      resolvePanelOverlayDisplay({
        panelCount: 3,
        uploadMode: 'page',
        hasFullPageArtwork: true,
        isPageReadOnly: false,
        isLetterStage: false,
        isLettererRole: false,
      }),
    ).toEqual({
      visible: true,
      showArtworksInPageMode: false,
      canSelectPanel: true,
    });
  });

  it('giữ chỉ đọc khi không có quyền sửa, và giữ ẩn ở bước Letter / vai Letterer', () => {
    expect(
      resolvePanelOverlayDisplay({
        panelCount: 3,
        uploadMode: 'page',
        hasFullPageArtwork: true,
        isPageReadOnly: true,
        isLetterStage: false,
        isLettererRole: false,
      }),
    ).toEqual({
      visible: true,
      showArtworksInPageMode: false,
      canSelectPanel: false,
    });

    expect(
      resolvePanelOverlayDisplay({
        panelCount: 3,
        uploadMode: 'page',
        hasFullPageArtwork: true,
        isPageReadOnly: false,
        isLetterStage: true,
        isLettererRole: false,
      }).visible,
    ).toBe(false);

    expect(
      resolvePanelOverlayDisplay({
        panelCount: 3,
        uploadMode: 'page',
        hasFullPageArtwork: true,
        isPageReadOnly: false,
        isLetterStage: false,
        isLettererRole: true,
      }).visible,
    ).toBe(false);
  });

  it('giữ nguyên chế độ ghép ảnh khung khi chưa có ảnh cả trang và chế độ panel', () => {
    expect(
      resolvePanelOverlayDisplay({
        panelCount: 2,
        uploadMode: 'page',
        hasFullPageArtwork: false,
        isPageReadOnly: false,
        isLetterStage: false,
        isLettererRole: false,
      }),
    ).toEqual({
      visible: true,
      showArtworksInPageMode: true,
      canSelectPanel: false,
    });

    expect(
      resolvePanelOverlayDisplay({
        panelCount: 2,
        uploadMode: 'panel',
        hasFullPageArtwork: true,
        isPageReadOnly: false,
        isLetterStage: false,
        isLettererRole: false,
      }),
    ).toEqual({
      visible: true,
      showArtworksInPageMode: false,
      canSelectPanel: true,
    });

    expect(
      resolvePanelOverlayDisplay({
        panelCount: 0,
        uploadMode: 'page',
        hasFullPageArtwork: true,
        isPageReadOnly: false,
        isLetterStage: false,
        isLettererRole: false,
      }).visible,
    ).toBe(false);
  });
});

describe('resolveArtworkVersionStripSlot', () => {
  const pageArt = { id: 'a1', panelId: null };
  const panelArt = { id: 'a2', panelId: 'p1' };

  it('trang có khung, chưa chọn khung, có phiên bản cả trang -> hiện đúng một thanh', () => {
    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: false,
        stageArtworks: [pageArt, panelArt],
        panelCount: 2,
        selectedPanelId: null,
        isSidebarDrawerOpen: false,
      }),
    ).toBe('inspector');

    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: false,
        stageArtworks: [pageArt],
        panelCount: 2,
        selectedPanelId: null,
        isSidebarDrawerOpen: true,
      }),
    ).toBe('bottom');
  });

  it('trang có khung, chưa chọn khung, chỉ có ảnh từng khung -> không hiện thanh phiên bản', () => {
    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: false,
        stageArtworks: [panelArt],
        panelCount: 2,
        selectedPanelId: null,
        isSidebarDrawerOpen: false,
      }),
    ).toBe('none');

    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: false,
        stageArtworks: [panelArt],
        panelCount: 2,
        selectedPanelId: 'p1',
        isSidebarDrawerOpen: false,
      }),
    ).toBe('inspector');
  });

  it('trang chưa có khung -> hiện ở bottom; vai Letterer hoặc chưa có artwork -> none', () => {
    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: false,
        stageArtworks: [pageArt],
        panelCount: 0,
        selectedPanelId: null,
      }),
    ).toBe('bottom');

    expect(
      resolveArtworkVersionStripSlot({
        hasChapterAndPage: true,
        isLettererRole: true,
        stageArtworks: [pageArt],
        panelCount: 0,
        selectedPanelId: null,
      }),
    ).toBe('none');
  });
});

describe('resolveCanvasPageFrame', () => {
  it.each([
    [1600, 2400, '1600 / 2400', 1.5],
    [2400, 1600, '2400 / 1600', 0.666666],
    [800, 4000, '800 / 4000', 5],
  ])('dùng tỉ lệ thật cho trang %ix%i', (w, h, expectedAspect, expectedRatio) => {
    const frame = resolveCanvasPageFrame(w, h);
    expect(frame.widthPx).toBe(w);
    expect(frame.heightPx).toBe(h);
    expect(frame.aspectRatio).toBe(expectedAspect);
    expect(frame.heightOverWidth).toBe(expectedRatio);
    expect(frame.heightCss).toBe(
      `min(calc(100cqh - 1rem), calc((100cqw - 1rem) * ${expectedRatio}))`,
    );
  });

  it.each([
    [undefined, undefined],
    [0, 1800],
    [1200, -10],
    [Number.NaN, 1800],
    [1200, Number.POSITIVE_INFINITY],
  ])('fallback về 1/1.414 khi thiếu hoặc sai kích thước (%s x %s)', (w, h) => {
    const frame = resolveCanvasPageFrame(w, h);
    expect(frame.aspectRatio).toBe('1 / 1.414');
    expect(frame.heightOverWidth).toBe(1.414);
    expect(frame.heightCss).toBe('min(calc(100cqh - 1rem), calc((100cqw - 1rem) * 1.414))');
  });
});

describe('resolveDefaultArtworkUploadMode', () => {
  it('trả "page" khi có ảnh cả trang cùng công đoạn mới hơn ảnh khung dù versionNumber thấp hơn', () => {
    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: true,
        hasPendingPanelUpload: false,
        stageArtworks: [
          { panelId: 'p1', createdAt: '2026-12-01T08:00:00Z' },
          { panelId: 'p2', createdAt: '2026-12-01T09:00:00Z' },
          { panelId: null, createdAt: '2026-12-01T10:00:00Z' },
        ],
      }),
    ).toBe('page');
  });

  it('trả "page" khi createdAt của ảnh cả trang bằng createdAt mới nhất của ảnh khung', () => {
    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: true,
        hasPendingPanelUpload: false,
        stageArtworks: [
          { panelId: 'p1', createdAt: '2026-12-01T10:00:00Z' },
          { panelId: null, createdAt: '2026-12-01T10:00:00Z' },
        ],
      }),
    ).toBe('page');
  });

  it('trả "panel" khi ảnh khung mới hơn ảnh cả trang, chưa có ảnh ở công đoạn này, hoặc có pendingUpload', () => {
    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: true,
        hasPendingPanelUpload: false,
        stageArtworks: [
          { panelId: null, createdAt: '2026-12-01T08:00:00Z' },
          { panelId: 'p1', createdAt: '2026-12-01T09:00:00Z' },
        ],
      }),
    ).toBe('panel');

    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: true,
        hasPendingPanelUpload: false,
        stageArtworks: [],
      }),
    ).toBe('panel');

    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: true,
        hasPendingPanelUpload: true,
        stageArtworks: [{ panelId: null, createdAt: '2026-12-01T12:00:00Z' }],
      }),
    ).toBe('panel');
  });

  it('trả "page" khi trang chưa lưu khung nào', () => {
    expect(
      resolveDefaultArtworkUploadMode({
        hasPersistedPanels: false,
        hasPendingPanelUpload: false,
        stageArtworks: [],
      }),
    ).toBe('page');
  });
});

describe('resolveVersionScope', () => {
  const panels = [
    { id: 'p1', panelNumber: 1 },
    { id: 'p2', panelNumber: 2 },
  ];
  const versions = [
    { id: 'p1v1', panelId: 'p1', versionNumber: 1 },
    { id: 'p2v1', panelId: 'p2', versionNumber: 1 },
    { id: 'pg1', panelId: null, versionNumber: 1 },
    { id: 'pg2', panelId: null, versionNumber: 2 },
  ];
  const ids = (over: { selectedPanelId?: string | null; pageIsCurrent?: boolean }) => {
    const r = resolveVersionScope({
      versions,
      panels,
      selectedPanelId: null,
      pageIsCurrent: true,
      ...over,
    });
    return [r.scoped.map((v) => v.id), r.replaced.map((v) => v.id)];
  };

  it('ảnh cả trang đang dùng: ảnh khung là ảnh cũ, chọn khung thì chỉ còn ảnh của khung đó', () => {
    expect(ids({})).toEqual([
      ['pg2', 'pg1'],
      ['p1v1', 'p2v1'],
    ]);
    expect(ids({ selectedPanelId: 'p2' })).toEqual([['pg2', 'pg1'], ['p2v1']]);
  });

  it('ảnh khung đang dùng thì không gọi là ảnh cũ', () => {
    expect(ids({ pageIsCurrent: false })).toEqual([['pg2', 'pg1'], []]);
    expect(ids({ pageIsCurrent: false, selectedPanelId: 'p1' })).toEqual([['p1v1'], []]);
  });
});

describe('isDeviationOnReplacedArtwork', () => {
  const panelV1 = { id: 'k1', panelId: 'p1', versionNumber: 1, createdAt: '2026-12-04T08:00:00Z' };
  const page = { id: 'pg', panelId: null, versionNumber: 1, createdAt: '2026-12-23T03:00:00Z' };
  const deviation = (assetReferenceId: string | null, detectedAt: string) => ({
    panelId: 'p1',
    assetReferenceId,
    detectedAt,
  });

  it('ảnh khung bị ảnh cả trang mới hơn thay thì cảnh báo là của ảnh cũ', () => {
    const d = deviation('k1', '2026-12-05T00:00:00Z');
    expect(isDeviationOnReplacedArtwork(d, [panelV1])).toBe(false);
    expect(isDeviationOnReplacedArtwork(d, [panelV1, page])).toBe(true);
  });

  it('cảnh báo của công đoạn khác chỉ là cũ khi ảnh hiện tại mới hơn lúc phát hiện', () => {
    expect(
      isDeviationOnReplacedArtwork(deviation('other', '2026-11-30T00:00:00Z'), [panelV1]),
    ).toBe(true);
    expect(
      isDeviationOnReplacedArtwork(deviation('other', '2026-12-10T00:00:00Z'), [panelV1]),
    ).toBe(false);
  });

  it('không đủ dữ liệu thì giữ cảnh báo', () => {
    expect(isDeviationOnReplacedArtwork(deviation(null, '2026-11-30T00:00:00Z'), [page])).toBe(
      false,
    );
    expect(isDeviationOnReplacedArtwork(deviation('k1', '2026-11-30T00:00:00Z'), [])).toBe(false);
  });
});
