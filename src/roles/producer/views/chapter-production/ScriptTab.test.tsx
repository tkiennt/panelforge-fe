import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ScriptTab } from './ScriptTab';
import { chapterService } from '@/services/chapter.service';
import { chapterCastService } from '@/services/chapterCast.service';
import { bibleService } from '@/services/bible.service';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

vi.mock('@/services/chapter.service', () => ({
  chapterService: {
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
      id: 'chap-1',
      seriesId: 'series-1',
      chapterNumber: 1,
      title: 'Khởi đầu mới',
      status: 'PreProduction',
      versionVector: 1,
      createdAt: '2026-11-20T00:00:00Z',
      scenesCount: 2,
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

  const renderComponent = (info: ProducerChapterInfo = baseChapterInfo) => {
    return render(
      <QueryClientProvider client={queryClient}>
        <ScriptTab
          chapterInfo={info}
          workspaceId='ws-1'
          seriesId='series-1'
          onNavigateTab={vi.fn()}
        />
      </QueryClientProvider>,
    );
  };

  it('InReview hiện bản đã gửi chứ không phải bản đang sửa', async () => {
    // Có version v2 (working draft, chưa submitted) và version v1 (đã submitted)
    vi.mocked(chapterService.getScriptVersions).mockResolvedValue([
      {
        id: 'ver-2',
        chapterId: 'chap-1',
        versionNumber: 2,
        submittedAt: null, // Writer đang sửa, chưa gửi
      } as any,
      {
        id: 'ver-1',
        chapterId: 'chap-1',
        versionNumber: 1,
        submittedAt: '2026-11-28T10:00:00Z', // Bản đã gửi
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
              key: 'r1',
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
        scriptStatus: 'InReview',
        isScriptFrozen: false,
      },
    });

    await waitFor(() => {
      // Phải gọi getScriptVersion với ver-1 (bản đã gửi)
      expect(chapterService.getScriptVersion).toHaveBeenCalledWith('chap-1', 'ver-1');
    });

    expect(screen.getByText('Nội dung bản đã gửi cho Editor duyệt')).toBeInTheDocument();
    expect(screen.queryByText('Bản nháp đang sửa bí mật')).not.toBeInTheDocument();
  });

  it('Draft không lộ bản nháp của Writer', async () => {
    const draftInfo: ProducerChapterInfo = {
      ...baseChapterInfo,
      chapter: {
        ...baseChapterInfo.chapter,
        scriptStatus: 'Draft',
        isScriptFrozen: false,
        createdBy: 'Ken Writer',
      },
      phase: 'preProduction',
    };

    renderComponent(draftInfo);

    // Không được gọi getScriptVersions hay getScriptVersion
    expect(chapterService.getScriptVersions).not.toHaveBeenCalled();
    expect(chapterService.getScriptVersion).not.toHaveBeenCalled();

    // Hiển thị thông báo Writer đang viết, không có bản nộp để xem
    expect(
      screen.getByText(/Writer Ken Writer đang viết kịch bản Ch\.1 — chưa có bản nộp để xem\./i),
    ).toBeInTheDocument();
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
        lastSubmittedVersionId: null,
      },
    });

    await waitFor(() => {
      expect(screen.getByText('Lỗi kết nối máy chủ kịch bản')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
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
          key: 'r1',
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

    // Chỉ xem, không có nút sửa / duyệt / phê duyệt / chốt canon
    expect(
      screen.queryByRole('button', { name: /^Chỉnh sửa$|^Sửa$|^Edit$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^Duyệt$|^Phê duyệt$|^Approve$/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận canon/i })).not.toBeInTheDocument();
    // Producer chỉ thấy thông báo chỉ xem
    expect(screen.getAllByText(/chỉ xem/i).length).toBeGreaterThan(0);
  });
});
