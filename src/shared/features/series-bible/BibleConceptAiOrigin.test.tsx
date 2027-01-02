import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render as renderUi, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiImageDraftsService, type AiImageDraftDto } from '@/services/aiImageDrafts.service';
import { workspaceService, type WorkspaceMemberDto } from '@/services/workspace.service';
import { BibleConceptAiOrigin, type BibleConceptAiOriginProps } from './BibleConceptAiOrigin';

function makeDraft(overrides: Partial<AiImageDraftDto> = {}): AiImageDraftDto {
  return {
    id: 'draft-ai-1',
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
    instruction: 'Nhấn mạnh vết sẹo ở má trái',
    prompt: 'full prompt',
    promptTemplate: 'Character turnaround sheet: {editablePrompt}',
    bibleRevisionIdsJson: '["rev-1"]',
    referenceEntryIdsJson: '[]',
    parentDraftId: null,
    provider: 'Gemini',
    model: 'gemini-nano-banana-2.1',
    sha256: 'sha256-ai-concept-001',
    createdAt: '2026-12-30T08:10:00Z',
    completedAt: '2026-12-30T08:12:00Z',
    decidedByUserId: 'user-dec-1',
    decidedAt: '2026-12-30T08:15:00Z',
    editablePrompt: 'Nhân vật mặc áo choàng đen, tóc ngắn rối',
    lockedConstraints: 'Flat neutral background, no speech bubbles',
    kind: 'Bible',
    ...overrides,
  };
}

function makeMember(userId: string, fullName: string): WorkspaceMemberDto {
  return {
    userId,
    fullName,
    email: `${userId}@studio.test`,
    role: 'Artist',
    isOwner: false,
    joinedAt: '2026-01-01T00:00:00Z',
  };
}

describe('BibleConceptAiOrigin', () => {
  let activeClient: QueryClient | null = null;
  let originalClipboardDescriptor: PropertyDescriptor | undefined;

  const createClient = () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    activeClient = client;
    return client;
  };

  const renderWithQuery = (ui: React.ReactElement) => {
    const client = createClient();
    const result = renderUi(ui, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    return {
      ...result,
      rerenderWithQuery: (nextUi: React.ReactElement) => result.rerender(nextUi),
    };
  };

  const defaultProps: BibleConceptAiOriginProps = {
    seriesId: 'ser-1',
    entryId: 'ent-1',
    revisionId: 'rev-1',
    conceptEvent: {
      assetSha256: 'sha256-ai-concept-001',
      imageUrl: '/api/series/ser-1/bible/assets/sha256-ai-concept-001',
    },
    workspaceId: 'ws-1',
    isPreviewingLocalFile: false,
  };

  beforeEach(() => {
    originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    vi.spyOn(workspaceService, 'getMembers').mockResolvedValue([]);
    vi.spyOn(aiImageDraftsService, 'listBibleDrafts').mockResolvedValue([]);
  });

  afterEach(() => {
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor);
    } else {
      Reflect.deleteProperty(navigator, 'clipboard');
    }
    activeClient?.clear();
    activeClient = null;
    vi.restoreAllMocks();
  });

  it('hiển thị tóm tắt nguồn gốc AI (provider/model, thành viên, "Không rõ" cho GUID lạ, các mốc giờ)', async () => {
    const unknownGuid = '99999999-aaaa-bbbb-cccc-111111111111';
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        requestedByUserId: 'user-req-1',
        decidedByUserId: unknownGuid,
      }),
    ]);
    vi.mocked(workspaceService.getMembers).mockResolvedValue([
      makeMember('user-req-1', 'Lan Artist'),
    ]);

    renderWithQuery(<BibleConceptAiOrigin {...defaultProps} />);

    const section = await screen.findByTestId('bible-ai-origin');
    expect(within(section).getByRole('heading', { name: 'Nguồn gốc ảnh AI' })).toBeInTheDocument();

    const summary = await within(section).findByTestId('bible-ai-origin-summary');
    await waitFor(() => {
      expect(within(summary).getByText('Lan Artist')).toBeInTheDocument();
    });

    const valueForLabel = (label: string) => within(summary).getByText(label).nextElementSibling;

    expect(valueForLabel('Nhà cung cấp và mô hình')).toHaveTextContent(
      'Gemini / gemini-nano-banana-2.1',
    );
    expect(valueForLabel('Người yêu cầu')).toHaveTextContent('Lan Artist');
    expect(valueForLabel('Người đưa vào dùng')).toHaveTextContent('Không rõ');
    expect(screen.queryByText(new RegExp(unknownGuid, 'i'))).not.toBeInTheDocument();

    expect(valueForLabel('Giờ yêu cầu')?.textContent).toMatch(/\d{1,2}:\d{2}/);
    expect(valueForLabel('Hoàn thành')?.textContent).toMatch(/\d{1,2}:\d{2}/);
    expect(valueForLabel('Đưa vào dùng')?.textContent).toMatch(/\d{1,2}:\d{2}/);
    expect(screen.queryByTestId('bible-ai-origin-details')).not.toBeInTheDocument();
  });

  it('mở rộng / thu gọn "Xem chi tiết", hiển thị đầy đủ prompt/ID/SHA-256 và không tiêm HTML/script', async () => {
    const xssPayload = '<script>alert(1)</script><b>hi</b>';
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        id: 'draft-xss-1',
        editablePrompt: xssPayload,
        lockedConstraints: 'Strict turn-around proportions',
        promptTemplate: 'ModelSheet({editablePrompt})',
        instruction: 'Không vẽ thêm phụ kiện',
        sha256: 'deadbeefcafe1234',
      }),
    ]);

    renderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        conceptEvent={{ assetSha256: 'deadbeefcafe1234', imageUrl: null }}
      />,
    );

    const toggleBtn = await screen.findByTestId('bible-ai-origin-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(toggleBtn).toHaveTextContent('Xem chi tiết');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(toggleBtn).toHaveTextContent('Ẩn chi tiết');

    const details = screen.getByTestId('bible-ai-origin-details');
    const editablePromptBlock = within(details).getByTestId('bible-ai-origin-editable-prompt');
    expect(within(editablePromptBlock).getByText(xssPayload)).toBeInTheDocument();
    expect(details.querySelector('script')).toBeNull();
    expect(details.querySelector('b')).toBeNull();

    expect(within(details).getByTestId('bible-ai-origin-locked-constraints')).toHaveTextContent(
      'Strict turn-around proportions',
    );
    expect(within(details).getByTestId('bible-ai-origin-prompt-template')).toHaveTextContent(
      'ModelSheet({editablePrompt})',
    );
    expect(within(details).getByTestId('bible-ai-origin-instruction')).toHaveTextContent(
      'Không vẽ thêm phụ kiện',
    );
    expect(within(details).getByTestId('bible-ai-origin-draft-id')).toHaveTextContent(
      'draft-xss-1',
    );
    expect(within(details).getByTestId('bible-ai-origin-sha')).toHaveTextContent(
      'deadbeefcafe1234',
    );

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('bible-ai-origin-details')).not.toBeInTheDocument();
  });

  it('nút sao chép SHA-256 có aria-label, gọi clipboard.writeText và đổi thành "Đã sao chép"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({ sha256: 'sha256-copy-target' }),
    ]);

    renderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        conceptEvent={{ assetSha256: 'sha256-copy-target', imageUrl: null }}
      />,
    );

    fireEvent.click(await screen.findByTestId('bible-ai-origin-toggle'));
    const copyBtn = screen.getByTestId('bible-ai-origin-copy-sha');
    expect(copyBtn).toHaveAttribute('aria-label', 'Sao chép mã SHA-256');
    expect(copyBtn).toHaveTextContent('Sao chép');

    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('sha256-copy-target');
      expect(copyBtn).toHaveTextContent('Đã sao chép');
    });
    expect(copyBtn).toHaveAttribute('aria-label', 'Đã sao chép');
  });

  it('hiển thị parentDraftId và referenceEntryIdsJson khi hợp lệ; ẩn khi trống hoặc JSON lỗi mà không crash', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        id: 'draft-with-refs',
        parentDraftId: 'draft-parent-01',
        referenceEntryIdsJson: '["ent-ref-1", "ent-ref-2", "ent-ref-1"]',
      }),
    ]);

    const { rerenderWithQuery } = renderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        entries={[
          { id: 'ent-ref-1', name: 'Thanh Kiếm Cổ' },
          { id: 'ent-other', name: 'Mục khác' },
        ]}
      />,
    );

    fireEvent.click(await screen.findByTestId('bible-ai-origin-toggle'));
    expect(screen.getByTestId('bible-ai-origin-parent-draft')).toHaveTextContent('draft-parent-01');
    const refsRow = screen.getByTestId('bible-ai-origin-references');
    const items = within(refsRow).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Thanh Kiếm Cổ');
    expect(items[1]).toHaveTextContent('ent-ref-2');

    // Khi parentDraftId rỗng và referenceEntryIdsJson là JSON hỏng: không crash và ẩn cả hai dòng
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        id: 'draft-broken-refs',
        usedBibleRevisionId: 'rev-broken',
        parentDraftId: null,
        referenceEntryIdsJson: '{broken json',
      }),
    ]);

    rerenderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        entryId='ent-2'
        revisionId='rev-broken'
        entries={[{ id: 'ent-ref-1', name: 'Thanh Kiếm Cổ' }]}
      />,
    );

    fireEvent.click(await screen.findByTestId('bible-ai-origin-toggle'));
    expect(screen.getByTestId('bible-ai-origin-details')).toBeInTheDocument();
    expect(screen.queryByTestId('bible-ai-origin-parent-draft')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bible-ai-origin-references')).not.toBeInTheDocument();
  });

  it('ẩn hoàn toàn khu vực khi không khớp (Ready/Discarded, sai revision, SHA vẽ tay, xem ảnh cục bộ) và không hiện chữ vẽ tay', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({ id: 'd-ready', status: 'Ready' }),
      makeDraft({ id: 'd-discarded', status: 'Discarded' }),
      makeDraft({ id: 'd-other-rev', status: 'Used', usedBibleRevisionId: 'rev-other' }),
    ]);

    const { container, rerenderWithQuery } = renderWithQuery(
      <BibleConceptAiOrigin {...defaultProps} />,
    );

    await waitFor(() => {
      expect(aiImageDraftsService.listBibleDrafts).toHaveBeenCalledWith('ser-1', 'ent-1');
      expect(screen.queryByTestId('bible-ai-origin')).toBeNull();
    });
    expect(container.textContent).not.toMatch(/vẽ tay|không dùng AI/i);

    // Ảnh vẽ tay thay thế cùng revision (SHA khác)
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([makeDraft()]);
    rerenderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        entryId='ent-manual'
        conceptEvent={{ assetSha256: 'sha-manual-upload', imageUrl: null }}
      />,
    );
    await waitFor(() => {
      expect(aiImageDraftsService.listBibleDrafts).toHaveBeenCalledWith('ser-1', 'ent-manual');
      expect(screen.queryByTestId('bible-ai-origin')).toBeNull();
    });
    expect(container.textContent).not.toMatch(/vẽ tay|không dùng AI/i);

    // Đang xem ảnh cục bộ chưa nộp: ẩn ngay không cần gọi API
    const callsBeforeLocal = vi.mocked(aiImageDraftsService.listBibleDrafts).mock.calls.length;
    rerenderWithQuery(<BibleConceptAiOrigin {...defaultProps} isPreviewingLocalFile={true} />);
    expect(screen.queryByTestId('bible-ai-origin')).toBeNull();
    expect(aiImageDraftsService.listBibleDrafts).toHaveBeenCalledTimes(callsBeforeLocal);
    expect(container.textContent).not.toMatch(/vẽ tay|không dùng AI/i);
  });

  it('tách SHA từ URL /bible/assets/{sha} khi thiếu assetSha256 và chọn nháp có decidedAt mới nhất', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        id: 'draft-old',
        provider: 'OldProvider',
        model: 'old-model',
        sha256: 'sha-url-fallback',
        decidedAt: '2026-12-29T08:00:00Z',
      }),
      makeDraft({
        id: 'draft-latest',
        provider: 'Gemini',
        model: 'gemini-latest',
        sha256: 'SHA-URL-FALLBACK',
        decidedAt: '2026-12-30T11:00:00Z',
      }),
    ]);

    renderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        conceptEvent={{
          assetSha256: null,
          imageUrl: '/api/series/ser-1/bible/assets/sha-url-fallback?size=full#top',
        }}
      />,
    );

    const summary = await screen.findByTestId('bible-ai-origin-summary');
    expect(within(summary).getByText('Gemini / gemini-latest')).toBeInTheDocument();
    expect(within(summary).queryByText('OldProvider / old-model')).not.toBeInTheDocument();
  });

  it('cập nhật nguồn gốc và thu gọn chi tiết khi đổi revision/biến thể, và ẩn khi chuyển sang biến thể không dùng AI', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      makeDraft({
        id: 'draft-v1',
        usedBibleRevisionId: 'rev-1',
        provider: 'Gemini',
        model: 'gemini-v1',
        sha256: 'sha-v1',
      }),
      makeDraft({
        id: 'draft-v2',
        usedBibleRevisionId: 'rev-2',
        provider: 'OpenAI',
        model: 'gpt-image-1',
        sha256: 'sha-v2',
      }),
    ]);

    const { rerenderWithQuery } = renderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        revisionId='rev-1'
        conceptEvent={{ assetSha256: 'sha-v1', imageUrl: null }}
      />,
    );

    expect(await screen.findByText('Gemini / gemini-v1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('bible-ai-origin-toggle'));
    expect(screen.getByTestId('bible-ai-origin-details')).toBeInTheDocument();

    // Chuyển sang revision AI khác: đổi provider/model và tự thu gọn chi tiết
    rerenderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        revisionId='rev-2'
        conceptEvent={{ assetSha256: 'sha-v2', imageUrl: null }}
      />,
    );
    expect(await screen.findByText('OpenAI / gpt-image-1')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByTestId('bible-ai-origin-details')).not.toBeInTheDocument();
    });

    // Chuyển sang biến thể không dùng AI: ẩn toàn bộ section
    rerenderWithQuery(
      <BibleConceptAiOrigin
        {...defaultProps}
        revisionId='rev-non-ai'
        conceptEvent={{ assetSha256: 'sha-manual', imageUrl: null }}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByTestId('bible-ai-origin')).toBeNull();
    });
  });

  it('hiển thị trạng thái đang tải khi truy vấn chưa hoàn tất', () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockImplementation(
      () => new Promise<AiImageDraftDto[]>(() => {}),
    );

    renderWithQuery(<BibleConceptAiOrigin {...defaultProps} />);

    const section = screen.getByTestId('bible-ai-origin');
    expect(within(section).getByRole('status')).toHaveTextContent(
      'Đang tải thông tin nguồn gốc ảnh AI...',
    );
  });

  it('hiển thị thông báo lỗi kèm nút "Thử lại" khi tải thất bại và hiển thị dữ liệu khi thử lại thành công', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce([makeDraft()]);

    renderWithQuery(<BibleConceptAiOrigin {...defaultProps} />);

    const section = await screen.findByTestId('bible-ai-origin');
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      'Không tải được thông tin nguồn gốc ảnh AI của bản vẽ này.',
    );

    const retryBtn = within(section).getByTestId('bible-ai-origin-retry');
    expect(retryBtn).toHaveTextContent('Thử lại');
    fireEvent.click(retryBtn);

    const summary = await screen.findByTestId('bible-ai-origin-summary');
    expect(within(summary).getByText('Gemini / gemini-nano-banana-2.1')).toBeInTheDocument();
    expect(aiImageDraftsService.listBibleDrafts).toHaveBeenCalledTimes(2);
  });
});
