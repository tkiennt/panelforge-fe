import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ScriptBibleSubTab } from './ScriptBibleSubTab';
import type { ChapterCastDto, ChapterCastItemDto } from '@/services/chapterCast.service';
import {
  bibleService,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
  type SeriesBibleDto,
} from '@/services/bible.service';
import { makeChapter, renderWithProviders } from '@/roles/editor/test-utils';

vi.mock('@/services/bible.service', () => ({
  bibleService: { confirmRevision: vi.fn(), requestReworkRevision: vi.fn() },
}));

const castItem = (
  overrides: Partial<ChapterCastItemDto> & { bibleEntryId: string; name: string },
): ChapterCastItemDto => ({
  code: overrides.bibleEntryId.toUpperCase(),
  category: 'Character',
  isStub: false,
  isCrowd: false,
  source: 'Speaker',
  bibleStatus: 'Draft',
  chosenByWriter: false,
  panelRevisions: [],
  availableRevisions: [],
  mentions: [],
  ...overrides,
});

const revision = (
  overrides: Partial<BibleEntryRevisionDto> & { id: string; bibleEntryId: string },
): BibleEntryRevisionDto => ({
  versionNumber: 2,
  summary: '',
  snapshotJson: '{}',
  contentHash: 'h',
  isInitialVersion: false,
  createdAt: '2026-11-20T00:00:00Z',
  ...overrides,
});

const entry = (
  overrides: Partial<BibleEntryDto> & { id: string; name: string },
): BibleEntryDto => ({
  seriesBibleId: 'bible-1',
  category: 'Character',
  code: overrides.id.toUpperCase(),
  description: '',
  detailsJson: '{}',
  createdAt: '2026-11-01T00:00:00Z',
  ...overrides,
});

const minh = castItem({
  bibleEntryId: 'minh',
  name: 'Minh Anh',
  isCanonLocked: true,
  boundRevision: {
    revisionId: 'rev-minh-1',
    versionNumber: 1,
    status: 'CanonLocked',
    isCanonLocked: true,
  },
  mentions: [
    { lineId: 'l-1', lineOrder: 1, pageNumber: 1, panelNumber: 2, surfaceText: 'Minh', kind: 0 },
  ],
});
const kai = castItem({
  bibleEntryId: 'kai',
  name: 'Kai',
  boundRevision: {
    revisionId: 'rev-kai-2',
    versionNumber: 2,
    variantLabel: 'Sau bão',
    status: 'ConceptSubmitted',
    isCanonLocked: false,
  },
  mentions: [
    { lineId: 'l-2', lineOrder: 2, pageNumber: 1, panelNumber: 3, surfaceText: 'Kai', kind: 0 },
    { lineId: 'l-3', lineOrder: 3, pageNumber: 2, panelNumber: 1, surfaceText: 'Kai', kind: 0 },
  ],
});
const stranger = castItem({ bibleEntryId: 'stranger', name: 'Người lạ', isStub: true });
const harbor = castItem({
  bibleEntryId: 'harbor',
  name: 'Bến cảng',
  category: 'Location',
  isCanonLocked: true,
});

const cast: ChapterCastDto = {
  chapterId: 'ch-13',
  chapterNumber: 13,
  chapterTitle: 'Người lạ',
  entities: [minh, kai, stranger, harbor],
  submitGate: { canSubmit: true, blockers: [] },
  gate: { canStart: false, blockers: [] },
};

const bible: SeriesBibleDto = {
  id: 'bible-1',
  seriesId: 'ser-ksg',
  workspaceId: 'ws-1',
  name: 'Bible',
  version: 1,
  entries: [
    entry({
      id: 'minh',
      name: 'Minh Anh',
      effectiveRevision: revision({
        id: 'rev-minh-1',
        bibleEntryId: 'minh',
        reviewStatus: 'CanonLocked',
        isLocked: true,
      }),
    }),
    entry({
      id: 'kai',
      name: 'Kai',
      pendingReviewRevision: revision({
        id: 'rev-kai-2',
        bibleEntryId: 'kai',
        reviewStatus: 'ConceptSubmitted',
        artistUserId: 'artist-1',
      }),
    }),
    entry({ id: 'harbor', name: 'Bến cảng', category: 'Location' }),
  ],
};

const renderSub = (props: Partial<React.ComponentProps<typeof ScriptBibleSubTab>> = {}) =>
  renderWithProviders(
    <ScriptBibleSubTab
      chapter={makeChapter({ id: 'ch-13', seriesId: 'ser-ksg', chapterNumber: 13 })}
      workspaceId='ws-1'
      seriesId='ser-ksg'
      currentUserId='editor-1'
      isEditor
      cast={cast}
      isCastLoading={false}
      castError={null}
      onRetryCast={vi.fn()}
      bible={bible}
      isBibleLoading={false}
      bibleError={null}
      onRetryBible={vi.fn()}
      {...props}
    />,
    {
      path: '/workspaces/:workspaceId/series/:seriesId/production',
      url: '/workspaces/ws-1/series/ser-ksg/production?chapter=ch-13&tab=script&sub=bible',
    },
  );

describe('E08 · ScriptBibleSubTab (Series Bible theo chương)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(bibleService.confirmRevision).mockResolvedValue(
      revision({ id: 'rev-kai-2', bibleEntryId: 'kai', reviewStatus: 'CanonLocked' }),
    );
  });

  it('tab loại đếm mục trong chương và chip số mục chưa canon', () => {
    renderSub();
    const tabs = within(screen.getByRole('tablist', { name: 'Loại mục Bible' })).getAllByRole(
      'tab',
    );
    // Nhân vật: 3 mục (Minh Anh canon, Kai chờ, Người lạ stub) → 2 chưa canon
    expect(tabs[0]).toHaveTextContent('3');
    expect(tabs[0]).toHaveTextContent('2');
    // Bối cảnh: 1 mục, đã canon → không có chip
    expect(tabs[1]).toHaveTextContent('1');
  });

  it('mặc định chọn nhân vật chưa canon đầu tiên và hiện số lời thoại', () => {
    renderSub();
    const kaiBtn = screen.getByRole('button', { name: /Kai/ });
    expect(kaiBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(kaiBtn).getByText('2 lời thoại')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kai' })).toBeInTheDocument();
  });

  it('mục đang ConceptSubmitted: hiện câu đang chặn chương và xác nhận gọi confirmRevision', async () => {
    renderSub();
    expect(screen.getByText('Mục này đang chặn Ch.13 bắt đầu sản xuất.')).toBeInTheDocument();
    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const lock = screen.getByRole('button', { name: 'Khoá Canon' });
    fireEvent.click(lock);
    await waitFor(() => expect(ask).toHaveBeenCalledWith(expect.stringContaining('Kai')));
    expect(bibleService.confirmRevision).not.toHaveBeenCalled();
    fireEvent.click(lock);
    await waitFor(() =>
      expect(bibleService.confirmRevision).toHaveBeenCalledWith('ser-ksg', 'kai', 'rev-kai-2', {
        conceptEventId: undefined,
      }),
    );
  });

  it('nhân vật chưa có trong Bible (stub): khối rose, không có nút quyết định', () => {
    renderSub();
    fireEvent.click(screen.getByRole('button', { name: /Người lạ/ }));
    expect(screen.getByText('Chưa có trong Series Bible')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Khoá Canon' })).not.toBeInTheDocument();
  });

  it('focusEntryId (bấm tên nhân vật trong kịch bản) chọn đúng mục', () => {
    renderSub({ focusEntryId: 'minh' });
    expect(screen.getByRole('button', { name: /Minh Anh/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('Canon đã khoá')).toBeInTheDocument();
  });

  it('“Mở Series Bible” trỏ tới đúng mục trên E05 (?cat=char&entry=)', () => {
    renderSub();
    const link = screen.getByRole('link', { name: 'Mở Series Bible' });
    const href = link.getAttribute('href') ?? '';
    expect(href).toContain('/workspaces/ws-1/series/ser-ksg/bible');
    expect(href).toContain('cat=char');
    expect(href).toContain('entry=kai');
  });

  it('nhân vật có Bible nhưng không có era cho chương: khối rose “Không có era nào áp dụng”', () => {
    const noEra = castItem({ bibleEntryId: 'minh', name: 'Minh Anh', boundRevision: null });
    renderSub({ cast: { ...cast, entities: [noEra] } });
    expect(screen.getByText(/Không có thời kỳ nào áp dụng cho Ch\.13/)).toBeInTheDocument();
  });
});
