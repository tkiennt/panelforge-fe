import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ScriptTab } from './ScriptTab';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
    getScriptComments: vi.fn(async () => []),
    getChapterReadiness: vi.fn(async () => null),
    getScriptVersions: vi.fn(),
    getScriptVersion: vi.fn(),
  },
}));

vi.mock('@/services/chapterCast.service', () => ({
  chapterCastService: {
    getChapterCast: vi.fn(),
  },
}));

vi.mock('@/services/bible.service', () => ({
  bibleService: {
    getSeriesBible: vi.fn(),
  },
}));

describe('ScriptTab (P12)', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      entities: [],
    } as any);

    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-1',
      entries: [],
      rules: [],
    } as any);
  });

  const baseChapterInfo: ProducerChapterInfo = {
    chapter: {
      lastSubmittedVersionId: 'ver-1',
      id: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      title: 'Khởi đầu mới',
      status: 'PreProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      pagesCount: 16,
      targetReleaseDate: '2026-12-10T00:00:00Z',
      scriptStatus: 'InReview',
      isScriptFrozen: false,
    },
    phase: 'preProduction',
    locked: false,
    prog: [20, 0, 0],
    pageCount: 16,
    targetReleaseDate: '2026-12-10T00:00:00Z',
  };

  const renderComponent = (
    info: ProducerChapterInfo = baseChapterInfo,
    client: QueryClient = queryClient,
  ) => {
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ScriptTab
            chapterInfo={info}
            workspaceId='ws-1'
            seriesId='series-1'
            onNavigateTab={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('InReview hiện bản đã gửi chứ không phải bản đang sửa', async () => {
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-2',
        chapterId: 'chap-1',
        versionNumber: 2,
        submittedAt: null,
      } as any,
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        versionNumber: 1,
        submittedAt: '2026-11-28T10:00:00Z',
      } as any,
    ]);

    vi.mocked(chapterService.getScriptVersion).mockImplementation(async (chapId, verId) => {
      if (verId === 'ver-1') {
        return {
          version: {
            id: 'ver-1',
            chapterId: 'chap-1',
            versionNumber: 1,
            authorName: 'Ken Writer',
            submittedAt: '2026-11-28T10:00:00Z',
          },
          rows: [
            {
              key: 'line:r1',
              page: 1,
              panel: 1,
              type: 'Dialogue',
              label: 'Hero',
              text: 'Nội dung bản đã gửi cho Editor duyệt',
            },
          ],
        } as any;
      }
      return {
        version: {
          id: 'ver-2',
          chapterId: 'chap-1',
          versionNumber: 2,
          authorName: 'Ken Writer',
          submittedAt: null,
        },
        rows: [
          {
            key: 'r2',
            page: 1,
            panel: 1,
            type: 'Dialogue',
            label: 'Hero',
            text: 'Bản nháp đang sửa bí mật',
          },
        ],
      } as any;
    });

    renderComponent({
      ...baseChapterInfo,
      chapter: {
        ...baseChapterInfo.chapter,
        scriptStatus: 'Draft',
        isScriptFrozen: false,
      },
    });

    await waitFor(() => {
      expect(chapterService.getScriptVersion).toHaveBeenCalledWith('chap-1', 'ver-1');
    });

    expect(await screen.findByText('Nội dung bản đã gửi cho Editor duyệt')).toBeInTheDocument();
    expect(screen.getByText(/Đang hiển thị bản gửi gần nhất \(v1\)/)).toBeInTheDocument();
    expect(screen.queryByText('Bản nháp đang sửa bí mật')).not.toBeInTheDocument();
  });

  it('Draft không lộ bản nháp của Writer', async () => {
    const draftInfo: ProducerChapterInfo = {
      ...baseChapterInfo,
      chapter: {
        ...baseChapterInfo.chapter,
        scriptStatus: 'Draft',
        isScriptFrozen: false,
        lastSubmittedVersionId: null,
        createdBy: 'Ken Writer',
      },
      phase: 'preProduction',
    };

    renderComponent(draftInfo);

    expect(chapterService.getScriptVersions).not.toHaveBeenCalled();
    expect(chapterService.getScriptVersion).not.toHaveBeenCalled();

    expect(screen.getByText('Writer chưa gửi bản thảo đầu tiên')).toBeInTheDocument();
  });

  it('tải lỗi thì hiện thông báo lỗi kèm nút thử lại chứ không hiện trống', async () => {
    vi.mocked(chapterService.getScriptVersions).mockRejectedValue(
      new Error('Lỗi kết nối máy chủ kịch bản'),
    );

    renderComponent({
      ...baseChapterInfo,
      chapter: {
        ...baseChapterInfo.chapter,
        scriptStatus: 'InReview',
        lastSubmittedVersionId: 'ver-1',
      },
    });

    await waitFor(() => {
      expect(screen.getByText('Lỗi kết nối máy chủ kịch bản')).toBeInTheDocument();
    });

    expect(screen.getAllByRole('button', { name: /Thử lại/i }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Chưa có bản nộp kịch bản nào/i)).not.toBeInTheDocument();
  });

  it('không có nút sửa hoặc duyệt cho Producer', async () => {
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        submittedAt: '2026-11-28T10:00:00Z',
      } as any,
    ]);

    vi.mocked(chapterService.getScriptVersion).mockResolvedValue({
      version: { id: 'ver-1', chapterId: 'chap-1' },
      rows: [
        {
          key: 'line:r1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Hero',
          text: 'Xin chào',
        },
      ],
    } as any);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Xin chào')).toBeInTheDocument();
    });

    expect(
      screen.queryByRole('button', { name: /^Chỉnh sửa$|^Sửa$|^Edit$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Duyệt$|^Phê duyệt$|^Approve$/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận canon/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Nhận xét/ })).toBeInTheDocument();
  });

  it('lỗi tải cast hiện lỗi, không hiện "Thiếu Bible", kịch bản vẫn hiện', async () => {
    vi.mocked(chapterCastService.getChapterCast).mockRejectedValue(
      new Error('Lỗi kết nối máy chủ cast'),
    );

    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        submittedAt: '2026-11-28T10:00:00Z',
      } as any,
    ]);

    vi.mocked(chapterService.getScriptVersion).mockResolvedValue({
      version: { id: 'ver-1', chapterId: 'chap-1' },
      rows: [
        {
          key: 'line:r1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Hero',
          text: 'Nội dung kịch bản vẫn đọc được bình thường',
        },
      ],
    } as any);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Nội dung kịch bản vẫn đọc được bình thường')).toBeInTheDocument();
    });

    // Hiện thông báo lỗi của cast kèm nút thử lại
    expect(screen.getByText('Lỗi kết nối máy chủ cast')).toBeInTheDocument();
    // Tuyệt đối KHÔNG hiện chip "Thiếu Bible"
    expect(screen.queryByText('Thiếu Bible')).not.toBeInTheDocument();
  });

  it('lỗi tải Bible hiện lỗi, không hiện "Thiếu Bible", kịch bản vẫn hiện', async () => {
    vi.mocked(bibleService.getSeriesBible).mockRejectedValue(
      new Error('Lỗi kết nối máy chủ Bible'),
    );

    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        submittedAt: '2026-11-28T10:00:00Z',
      } as any,
    ]);

    vi.mocked(chapterService.getScriptVersion).mockResolvedValue({
      version: { id: 'ver-1', chapterId: 'chap-1' },
      rows: [
        {
          key: 'line:r1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Hero',
          text: 'Kịch bản trang 1 vẫn hiển thị rõ ràng',
        },
      ],
    } as any);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Kịch bản trang 1 vẫn hiển thị rõ ràng')).toBeInTheDocument();
    });

    // Hiện thông báo lỗi của Bible
    expect(screen.getByText('Lỗi kết nối máy chủ Bible')).toBeInTheDocument();
    // Tuyệt đối KHÔNG hiện chip "Thiếu Bible"
    expect(screen.queryByText('Thiếu Bible')).not.toBeInTheDocument();
  });

  it('đổi chương khi chương cũ tải chậm không hiện dữ liệu cũ', async () => {
    // Chương 1 tải xong
    vi.mocked(chapterService.getScriptVersions).mockImplementation(async (chapId) => {
      if (chapId === 'chap-1') {
        return [
          {
            id: 'ver-1',
            chapterId: 'chap-1',
            submittedAt: '2026-11-20T10:00:00Z',
          } as any,
        ];
      }
      // Chương 2 đang tải hoặc chưa xong (trả promise chờ)
      return new Promise(() => {});
    });

    vi.mocked(chapterService.getScriptVersion).mockResolvedValue({
      version: { id: 'ver-1', chapterId: 'chap-1' },
      rows: [
        {
          key: 'line:r1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Hero C1',
          text: 'Dữ liệu của chương 1',
        },
      ],
    } as any);

    const { rerender } = renderComponent(baseChapterInfo);

    await waitFor(() => {
      expect(screen.getByText('Dữ liệu của chương 1')).toBeInTheDocument();
    });

    // Chuyển sang chương 2 đang tải
    const chap2Info: ProducerChapterInfo = {
      ...baseChapterInfo,
      chapter: {
        ...baseChapterInfo.chapter,
        id: 'chap-2',
        chapterNumber: 2,
        lastSubmittedVersionId: null,
      },
    };

    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ScriptTab
            chapterInfo={chap2Info}
            workspaceId='ws-1'
            seriesId='series-1'
            onNavigateTab={vi.fn()}
          />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Không được giữ lại "Dữ liệu của chương 1"
    expect(screen.queryByText('Dữ liệu của chương 1')).not.toBeInTheDocument();
  });

  it('link Series Bible có đúng tab và entityId', async () => {
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        submittedAt: '2026-11-28T10:00:00Z',
      } as any,
    ]);

    vi.mocked(chapterService.getScriptVersion).mockResolvedValue({
      version: { id: 'ver-1', chapterId: 'chap-1' },
      rows: [
        {
          key: 'line:line-uuid-1',
          page: 1,
          panel: 1,
          type: 'Dialogue',
          label: 'Aoi',
          text: 'Xin chào',
        },
      ],
    } as any);

    vi.mocked(chapterCastService.getChapterCast).mockResolvedValue({
      chapterId: 'chap-1',
      chapterNumber: 1,
      entities: [
        {
          bibleEntryId: 'entry-aoi-999',
          code: 'AOI',
          name: 'Aoi',
          category: 'Character',
          isStub: false,
          isCrowd: false,
          source: 'Speaker',
          bibleStatus: 'Active',
          chosenByWriter: true,
          panelRevisions: [],
          availableRevisions: [],
          mentions: [
            {
              lineId: 'line-uuid-1',
              lineOrder: 1,
              surfaceText: 'Aoi',
              kind: 0,
              pageNumber: 1,
              panelNumber: 1,
            },
          ],
        },
      ],
    } as any);

    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'bible-1',
      seriesId: 'series-1',
      entries: [
        {
          id: 'entry-aoi-999',
          seriesBibleId: 'bible-1',
          category: 'Character',
          name: 'Aoi',
          code: 'AOI',
          description: 'Nữ hiệp',
          detailsJson: '{}',
          createdAt: '2026-01-01',
        },
      ],
      rules: [],
    } as any);

    renderComponent();

    await waitFor(() => {
      expect(screen.getAllByText('Aoi').length).toBeGreaterThan(0);
    });

    // Chuyển sang sub-tab Series Bible
    const bibleTabBtn = screen.getByRole('tab', { name: /Series Bible/i });
    fireEvent.click(bibleTabBtn);

    await waitFor(() => {
      expect(screen.getByText('Mở Series Bible')).toBeInTheDocument();
    });

    const bibleLink = screen.getByRole('link', { name: /Mở Series Bible/i });
    expect(bibleLink).toHaveAttribute(
      'href',
      '/workspaces/ws-1/series/series-1/bible?entry=entry-aoi-999',
    );
  });
});
