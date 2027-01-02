import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfirmProvider } from '@/shared/context/ConfirmContext';
import { downloadBlob } from '@/services/admin.service';
import { ArtistAiPageDrawer } from './ArtistAiPageDrawer';
import {
  AiImageApiError,
  aiImageDraftsService,
  type AiImageDraftDto,
  type AiPageEstimateDto,
} from '@/services/aiImageDrafts.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt, src }: { alt: string; src?: string }) => (
    <img src={src || 'blob:mock-draft-preview'} alt={alt} data-testid='mock-auth-img' />
  ),
  resolveImageUrl: vi.fn().mockResolvedValue('blob:mock-draft-preview'),
}));

vi.mock('@/services/admin.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/admin.service')>();
  return {
    ...actual,
    downloadBlob: vi.fn(),
  };
});

vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: {
      getDraftImagePath: (seriesId: string, draftId: string) =>
        `/api/series/${seriesId}/ai-image-drafts/${draftId}/image`,
      getPageEstimate: vi.fn(),
      getPatchEstimate: vi.fn(),
      createPageDraft: vi.fn(),
      createPatchDraft: vi.fn(),
      listPageDrafts: vi.fn(),
      regenerateDraft: vi.fn(),
      discardDraft: vi.fn(),
      useDraft: vi.fn(),
      downloadDraft: vi.fn(),
    },
  };
});

const panels: PanelDto[] = [
  {
    id: 'pan-1',
    pageId: 'page-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{}',
    createdAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'pan-2',
    pageId: 'page-1',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{}',
    createdAt: '2026-12-01T00:00:00Z',
  },
];

const makeEstimate = (over: Partial<AiPageEstimateDto> = {}): AiPageEstimateDto => ({
  estimatedTokens: 1200,
  reservedTokens: 1500,
  remainingTokens: 8000,
  triesUsed: 1,
  triesLimit: 5,
  reasons: [],
  canGenerate: true,
  ...over,
});

const makeDraft = (over: Partial<AiImageDraftDto> = {}): AiImageDraftDto => ({
  id: 'draft-1',
  seriesId: 'ser-1',
  chapterId: 'chap-1',
  pageId: 'page-1',
  panelId: null,
  pipelineStageId: 'st-pencil',
  kind: 'Page',
  tool: 'TextToImage',
  purpose: 'Draft',
  backgroundOnly: false,
  status: 'Ready',
  requestedByUserId: 'artist-1',
  instruction: 'Nét chì rõ nhân vật',
  prompt: '',
  promptTemplate: '',
  bibleRevisionIdsJson: '[]',
  referenceEntryIdsJson: '[]',
  provider: 'gemini',
  model: 'gemini-image',
  createdAt: '2026-12-01T10:00:00Z',
  editablePrompt: '',
  lockedConstraints: '',
  ...over,
});

function renderDrawer(over: Partial<React.ComponentProps<typeof ArtistAiPageDrawer>> = {}) {
  const props: React.ComponentProps<typeof ArtistAiPageDrawer> = {
    isOpen: true,
    onClose: vi.fn(),
    seriesId: 'ser-1',
    chapterId: 'chap-1',
    pageId: 'page-1',
    pageNumber: 1,
    pageWidthPx: 1200,
    pageHeightPx: 1800,
    stageId: 'st-pencil',
    stageLabel: 'Pencil',
    panels,
    pollIntervalMs: 1000,
    onSelectPanel: vi.fn(),
    onUploadManualPage: vi.fn(),
    onOpenLayoutEditor: vi.fn(),
    onPreviewImage: vi.fn(),
    onDraftUsed: vi.fn(),
    ...over,
  };
  return {
    ...render(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} />
      </ConfirmProvider>,
    ),
    props,
  };
}

const makeAssetRef = (over: Partial<AssetReferenceDto> = {}): AssetReferenceDto => ({
  id: 'asset-ref-1',
  assetId: 'asset-1',
  chapterId: 'chap-1',
  pageId: 'page-1',
  pipelineStageId: 'st-pencil',
  versionNumber: 2,
  fileName: 'ai-page-v2.png',
  contentType: 'image/png',
  sizeBytes: 4096,
  sha256: 'abc',
  reused: false,
  uploadedByUserId: 'artist-1',
  createdAt: '2026-12-01T10:30:00Z',
  panelId: null,
  sourceAiImageDraftId: 'draft-1',
  ...over,
});

describe('ArtistAiPageDrawer (TASK-456.16)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValue(makeEstimate());
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows estimate summary including unlimited Studio tokens, and locks generate when canGenerate=false', async () => {
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValueOnce(
      makeEstimate({
        estimatedTokens: 2000,
        remainingTokens: null,
        triesUsed: 2,
        triesLimit: 5,
        canGenerate: false,
        reasons: [
          { code: 'PANEL_OVERLAP', panelIds: ['pan-1', 'pan-2'] },
          { code: 'AI_SHEET_MISSING', entryName: 'Hana', variantName: 'Mặc định' },
        ],
      }),
    );

    const { props } = renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('2.000');
    });
    expect(screen.getByTestId('ai-page-remaining-tokens')).toHaveTextContent('Không giới hạn');
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 3/5');
    expect(screen.getByTestId('ai-page-generate-btn')).toBeDisabled();

    // Renders ALL blocking reasons at once and allows selecting a panel or triggering CTAs
    expect(screen.getByTestId('ai-page-reason-item-0')).toHaveTextContent('#1, #2');
    expect(screen.getByTestId('ai-page-reason-item-1')).toHaveTextContent('Hana');

    fireEvent.click(screen.getByTestId('ai-page-reason-panel-pan-2'));
    expect(props.onSelectPanel).toHaveBeenCalledWith('pan-2');

    // Verify no "Dùng" or "Sắp có" UI exists in Part 1
    expect(screen.queryByText(/Sắp có/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Dùng$/i })).not.toBeInTheDocument();
  });

  it('adds the self-check cost, warns about the auto redraw and flags low Studio tokens', async () => {
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValueOnce(
      makeEstimate({
        estimatedTokens: 4841,
        selfCheckTokens: 3504,
        mayAutoRedraw: true,
        remainingTokens: 20_950,
      }),
    );
    renderDrawer();

    expect(await screen.findByTestId('ai-page-estimated-tokens')).toHaveTextContent('8.400');
    expect(screen.getByTestId('ai-page-selfcheck-cost')).toHaveTextContent('AI tự vẽ lại 1 lần');
    expect(screen.getByTestId('ai-page-remaining-tokens')).toHaveTextContent(
      'Studio sắp hết token, còn khoảng 20.000',
    );
  });

  it('hides the self-check note when the page has nothing to check', async () => {
    renderDrawer();

    expect(await screen.findByTestId('ai-page-estimated-tokens')).toHaveTextContent('1.200');
    expect(screen.queryByTestId('ai-page-selfcheck-cost')).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-page-remaining-tokens')).toHaveTextContent(
      'Studio còn khoảng 8.000 token',
    );
  });

  it('creates a page draft, prevents double submit, and updates queue + estimate', async () => {
    let resolveCreate!: (draft: AiImageDraftDto) => void;
    vi.mocked(aiImageDraftsService.createPageDraft).mockImplementation(
      () =>
        new Promise<AiImageDraftDto>((res) => {
          resolveCreate = res;
        }),
    );

    renderDrawer();
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-generate-btn')).not.toBeDisabled();
    });

    fireEvent.change(screen.getByTestId('ai-page-instruction-input'), {
      target: { value: 'Nhấn mạnh bóng đổ' },
    });

    const btn = screen.getByTestId('ai-page-generate-btn');
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(aiImageDraftsService.createPageDraft).toHaveBeenCalledTimes(1);
    expect(aiImageDraftsService.createPageDraft).toHaveBeenCalledWith('chap-1', 'page-1', {
      stageId: 'st-pencil',
      instruction: 'Nhấn mạnh bóng đổ',
    });

    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValueOnce(
      makeEstimate({ triesUsed: 2 }),
    );
    await act(async () => {
      resolveCreate(
        makeDraft({
          id: 'draft-new',
          status: 'Queued',
          queuePosition: 1,
          createdAt: '2026-12-01T11:00:00Z',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-draft-new')).toBeInTheDocument();
      expect(screen.getByTestId('ai-page-draft-queue-draft-new')).toHaveTextContent('Hàng đợi #1');
    });
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 3/5');
  });

  it('displays 4xx error reason and refreshes estimate when create fails', async () => {
    vi.mocked(aiImageDraftsService.createPageDraft).mockRejectedValueOnce(
      new AiImageApiError('Blocked terms', 'AI_BLOCKED_TERMS', 400, {
        terms: ['từ cấm'],
      }),
    );
    vi.mocked(aiImageDraftsService.getPageEstimate)
      .mockResolvedValueOnce(makeEstimate())
      .mockResolvedValueOnce(makeEstimate({ canGenerate: false }));

    renderDrawer();
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-generate-btn')).not.toBeDisabled();
    });

    fireEvent.click(screen.getByTestId('ai-page-generate-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-submit-error')).toHaveTextContent('từ cấm');
    });
    expect(aiImageDraftsService.getPageEstimate).toHaveBeenCalledTimes(2);
  });

  it('polls while Queued/Running, refreshes estimate on completion, and stops polling once terminal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([makeDraft({ id: 'd-run', status: 'Running' })])
      .mockResolvedValueOnce([makeDraft({ id: 'd-run', status: 'Running' })])
      .mockResolvedValueOnce([makeDraft({ id: 'd-run', status: 'Ready' })]);
    vi.mocked(aiImageDraftsService.getPageEstimate)
      .mockResolvedValueOnce(makeEstimate({ triesUsed: 1 }))
      .mockResolvedValueOnce(makeEstimate({ triesUsed: 2 }));

    renderDrawer({ pollIntervalMs: 500 });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-d-run')).toBeInTheDocument();
      expect(screen.getByTestId('ai-page-polling-indicator')).toBeInTheDocument();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(aiImageDraftsService.listPageDrafts).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-status-d-run')).toHaveTextContent('Sẵn sàng');
      expect(screen.queryByTestId('ai-page-polling-indicator')).not.toBeInTheDocument();
    });
    expect(aiImageDraftsService.getPageEstimate).toHaveBeenCalledTimes(2);

    // Advance additional time and verify no further poll requests occur
    const countAtTerminal = vi.mocked(aiImageDraftsService.listPageDrafts).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(aiImageDraftsService.listPageDrafts).toHaveBeenCalledTimes(countAtTerminal);
  });

  it('ignores stale late responses when switching page while requests are in flight', async () => {
    let resolvePage1Estimate!: (e: AiPageEstimateDto) => void;
    let resolvePage1Drafts!: (d: AiImageDraftDto[]) => void;

    vi.mocked(aiImageDraftsService.getPageEstimate).mockImplementation((_c, pageId) => {
      if (pageId === 'page-1') {
        return new Promise((res) => {
          resolvePage1Estimate = res;
        });
      }
      return Promise.resolve(makeEstimate({ estimatedTokens: 3400, triesUsed: 4 }));
    });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockImplementation((_c, pageId) => {
      if (pageId === 'page-1') {
        return new Promise((res) => {
          resolvePage1Drafts = res;
        });
      }
      return Promise.resolve([
        makeDraft({ id: 'draft-page-2', pageId: 'page-2', instruction: 'Trang 2 mới' }),
      ]);
    });

    const { rerender, props } = renderDrawer({ pageId: 'page-1', pageNumber: 1 });
    expect(screen.getByTestId('ai-page-loading')).toBeInTheDocument();

    // Switch immediately to page-2 before page-1 resolves
    rerender(<ArtistAiPageDrawer {...props} pageId='page-2' pageNumber={2} />);

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('3.400');
      expect(screen.getByTestId('ai-page-draft-card-draft-page-2')).toBeInTheDocument();
    });

    // Late page-1 responses resolve now — must NOT overwrite page-2 state
    await act(async () => {
      resolvePage1Estimate(makeEstimate({ estimatedTokens: 999, triesUsed: 0 }));
      resolvePage1Drafts([makeDraft({ id: 'stale-page-1-draft', pageId: 'page-1' })]);
    });

    expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('3.400');
    expect(screen.getByTestId('ai-page-draft-card-draft-page-2')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-page-draft-card-stale-page-1-draft')).not.toBeInTheDocument();
  });

  it('shows flags, checkResult panel links, regenerate cost notice without forbidden fields, and discard', async () => {
    const richDraft = makeDraft({
      id: 'd-rich',
      status: 'Ready',
      inputIsCurrent: false,
      inputStageName: 'Pencil',
      inputVersionNumber: 2,
      contentChanged: true,
      triesUsed: 2,
      triesLimit: 5,
      checkResult: {
        blockingErrors: [{ code: 'SLOT_EMPTY', panelId: 'pan-2' }],
        warnings: [{ code: 'SLOT_DIVIDER_LINE', panelId: 'pan-1' }],
      },
    });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([richDraft]);
    vi.mocked(aiImageDraftsService.regenerateDraft).mockResolvedValueOnce(
      makeDraft({ id: 'd-regen', status: 'Queued', createdAt: '2026-12-01T12:00:00Z' }),
    );
    vi.mocked(aiImageDraftsService.discardDraft).mockResolvedValueOnce({
      ...richDraft,
      status: 'Discarded',
    });

    const { props } = renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-d-rich')).toBeInTheDocument();
    });
    expect(screen.getByTestId('ai-page-draft-outdated-input-d-rich')).toHaveTextContent(
      'Đầu vào đã cũ (Pencil v2)',
    );
    expect(screen.getByTestId('ai-page-draft-content-changed-d-rich')).toHaveTextContent(
      'Nội dung đã đổi',
    );
    expect(screen.getByTestId('ai-page-draft-blocking-d-rich')).toHaveTextContent('Khung #2');
    expect(screen.getByTestId('ai-page-draft-warnings-d-rich')).toHaveTextContent('Khung #1');

    fireEvent.click(screen.getByTestId('ai-page-panel-link-pan-2'));
    expect(props.onSelectPanel).toHaveBeenCalledWith('pan-2');

    // Open regenerate form, check clear cost warning, submit without editedPrompt / useParentAsReference
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-toggle-d-rich'));
    expect(screen.getByTestId('ai-page-regen-cost-note')).toHaveTextContent('1 lượt AI');
    fireEvent.change(screen.getByTestId('ai-page-draft-regen-input-d-rich'), {
      target: { value: 'Nét đậm hơn' },
    });
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-submit-d-rich'));

    await waitFor(() => {
      expect(aiImageDraftsService.regenerateDraft).toHaveBeenCalledWith(
        'ser-1',
        'd-rich',
        'Nét đậm hơn',
        { allowEmptyInstruction: true },
      );
      expect(screen.getByTestId('ai-page-draft-card-d-regen')).toBeInTheDocument();
    });

    // Clearing instruction sends empty string + allowEmptyInstruction so BE clears previous note
    vi.mocked(aiImageDraftsService.regenerateDraft).mockResolvedValueOnce(
      makeDraft({ id: 'd-regen-empty', status: 'Queued', createdAt: '2026-12-01T13:00:00Z' }),
    );
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-toggle-d-rich'));
    fireEvent.change(screen.getByTestId('ai-page-draft-regen-input-d-rich'), {
      target: { value: '' },
    });
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-submit-d-rich'));
    await waitFor(() => {
      expect(aiImageDraftsService.regenerateDraft).toHaveBeenLastCalledWith('ser-1', 'd-rich', '', {
        allowEmptyInstruction: true,
      });
    });

    // Discard original draft
    fireEvent.click(screen.getByTestId('ai-page-draft-discard-d-rich'));
    await waitFor(() => {
      expect(aiImageDraftsService.discardDraft).toHaveBeenCalledWith('ser-1', 'd-rich');
      expect(screen.queryByTestId('ai-page-draft-card-d-rich')).not.toBeInTheDocument();
    });
  });
});

describe('ArtistAiPageDrawer — Use & Download (TASK-456.21)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValue(makeEstimate());
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([]);
  });

  afterEach(() => {
    document.getElementById('shared-overlay-root')?.remove();
  });

  it('locks Use on blocking errors or inputIsCurrent=false with aria-describedby, and controls visibility by status', async () => {
    const readyBlocked = makeDraft({
      id: 'd-blocked',
      status: 'Ready',
      createdAt: '2026-12-01T15:00:00Z',
      checkResult: { blockingErrors: [{ code: 'SLOT_EMPTY', panelId: 'pan-1' }] },
    });
    const readyOutdated = makeDraft({
      id: 'd-outdated',
      status: 'Ready',
      inputIsCurrent: false,
      createdAt: '2026-12-01T14:00:00Z',
    });
    const usedOk = makeDraft({
      id: 'd-used',
      status: 'Used',
      createdAt: '2026-12-01T13:00:00Z',
    });
    const queued = makeDraft({
      id: 'd-queued',
      status: 'Queued',
      createdAt: '2026-12-01T12:00:00Z',
    });
    const running = makeDraft({
      id: 'd-running',
      status: 'Running',
      createdAt: '2026-12-01T11:00:00Z',
    });
    const failed = makeDraft({
      id: 'd-failed',
      status: 'Failed',
      createdAt: '2026-12-01T10:00:00Z',
    });
    const discarded = makeDraft({
      id: 'd-discarded',
      status: 'Discarded',
      createdAt: '2026-12-01T09:00:00Z',
    });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([
      readyBlocked,
      readyOutdated,
      usedOk,
      queued,
      running,
      failed,
      discarded,
    ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-use-d-blocked')).toBeInTheDocument();
    });

    // Blocking errors -> Use locked with aria-describedby; Download remains enabled
    const blockedUseBtn = screen.getByTestId('ai-page-draft-use-d-blocked');
    expect(blockedUseBtn).toBeDisabled();
    const blockedReason = screen.getByTestId('ai-page-draft-use-blocked-reason-d-blocked');
    expect(blockedUseBtn.getAttribute('aria-describedby')).toContain(blockedReason.id);
    expect(screen.getByTestId('ai-page-draft-download-d-blocked')).toBeEnabled();

    // inputIsCurrent=false -> both Use and Download locked with explanation
    const outdatedUseBtn = screen.getByTestId('ai-page-draft-use-d-outdated');
    const outdatedDownloadBtn = screen.getByTestId('ai-page-draft-download-d-outdated');
    const outdatedReason = screen.getByTestId('ai-page-draft-use-outdated-reason-d-outdated');
    expect(outdatedUseBtn).toBeDisabled();
    expect(outdatedDownloadBtn).toBeDisabled();
    expect(outdatedUseBtn.getAttribute('aria-describedby')).toContain(outdatedReason.id);
    expect(outdatedDownloadBtn.getAttribute('aria-describedby')).toContain(outdatedReason.id);

    // Used -> Use hidden, Download enabled
    expect(screen.queryByTestId('ai-page-draft-use-d-used')).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-page-draft-download-d-used')).toBeEnabled();

    // Queued, Running, Failed, Discarded -> neither Use nor Download
    for (const id of ['d-queued', 'd-running', 'd-failed', 'd-discarded']) {
      expect(screen.queryByTestId(`ai-page-draft-use-${id}`)).not.toBeInTheDocument();
      expect(screen.queryByTestId(`ai-page-draft-download-${id}`)).not.toBeInTheDocument();
    }
  });

  it('asks confirmation when contentChanged=true, sends acceptOutdatedContent=true only when confirmed, and handles cancel', async () => {
    const changedDraft = makeDraft({
      id: 'd-changed',
      status: 'Ready',
      contentChanged: true,
    });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([changedDraft])
      .mockResolvedValueOnce([{ ...changedDraft, status: 'Used' }]);
    vi.mocked(aiImageDraftsService.useDraft).mockResolvedValueOnce(
      makeAssetRef({ versionNumber: 5 }),
    );

    const { props } = renderDrawer();
    const useBtn = await screen.findByTestId('ai-page-draft-use-d-changed');
    useBtn.focus();
    fireEvent.click(useBtn);

    expect(await screen.findByText('Nội dung trang đã đổi')).toBeInTheDocument();
    expect(aiImageDraftsService.useDraft).not.toHaveBeenCalled();

    // Cancel -> no API request, focus restored
    fireEvent.click(screen.getByTestId('confirm-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByText('Nội dung trang đã đổi')).not.toBeInTheDocument();
    });
    expect(aiImageDraftsService.useDraft).not.toHaveBeenCalled();
    expect(useBtn).toHaveFocus();

    // Confirm -> sends acceptOutdatedContent: true
    fireEvent.click(useBtn);
    await screen.findByText('Nội dung trang đã đổi');
    fireEvent.click(screen.getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledWith('ser-1', 'd-changed', {
        acceptOutdatedContent: true,
      });
      expect(screen.getByTestId('ai-page-use-success')).toHaveTextContent(/v5.*Editor/i);
    });
    expect(props.onDraftUsed).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({ versionNumber: 5 }),
    );
  });

  it('handles 409 AI_DRAFT_OUTDATED by prompting and retrying once, while 409 CONFLICT never retries and maps check issues', async () => {
    const draft = makeDraft({ id: 'd-stale-server', status: 'Ready', contentChanged: false });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([draft])
      .mockResolvedValueOnce([{ ...draft, status: 'Used' }]);
    vi.mocked(aiImageDraftsService.useDraft).mockRejectedValueOnce(
      new AiImageApiError('Kịch bản trang vừa cập nhật.', 'AI_DRAFT_OUTDATED', 409),
    );

    const { props, unmount } = renderDrawer();
    const useBtn = await screen.findByTestId('ai-page-draft-use-d-stale-server');

    // First attempt -> 409 AI_DRAFT_OUTDATED -> user cancels retry -> stays Ready
    fireEvent.click(useBtn);
    expect(await screen.findByText('Kịch bản trang vừa cập nhật.')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByText('Kịch bản trang vừa cập nhật.')).not.toBeInTheDocument();
    });
    expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('ai-page-draft-status-d-stale-server')).toHaveTextContent('Sẵn sàng');

    // Second attempt -> 409 AI_DRAFT_OUTDATED -> user confirms -> retries ONCE -> Used
    vi.mocked(aiImageDraftsService.useDraft)
      .mockRejectedValueOnce(
        new AiImageApiError('Kịch bản trang vừa cập nhật.', 'AI_DRAFT_OUTDATED', 409),
      )
      .mockResolvedValueOnce(makeAssetRef({ id: 'ref-retried', versionNumber: 2 }));

    fireEvent.click(useBtn);
    await screen.findByText('Kịch bản trang vừa cập nhật.');
    fireEvent.click(screen.getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(3);
      expect(aiImageDraftsService.useDraft).toHaveBeenLastCalledWith('ser-1', 'd-stale-server', {
        acceptOutdatedContent: true,
      });
      expect(screen.getByTestId('ai-page-draft-status-d-stale-server')).toHaveTextContent(
        'Đã dùng',
      );
    });
    expect(props.onDraftUsed).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({ id: 'ref-retried' }),
    );
    unmount();

    // 409 CONFLICT with check-issue array -> no confirm, no retry, maps via mapDraftCheckIssue, reloads drafts
    const conflictDraft = makeDraft({
      id: 'd-conflict',
      status: 'Ready',
      triesUsed: 2,
      triesLimit: 5,
    });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([conflictDraft])
      .mockResolvedValueOnce([
        {
          ...conflictDraft,
          checkResult: { blockingErrors: [{ code: 'SLOT_EMPTY', panelId: 'pan-1' }] },
        },
      ]);
    vi.mocked(aiImageDraftsService.useDraft).mockRejectedValueOnce(
      new AiImageApiError('Draft blocked', 'CONFLICT', 409, [
        { code: 'SLOT_EMPTY', message: 'Panel 1 is blank', panelId: 'pan-1' },
      ]),
    );

    const secondRender = renderDrawer({ pageId: 'page-conflict' });
    const conflictUseBtn = await screen.findByTestId('ai-page-draft-use-d-conflict');
    fireEvent.click(conflictUseBtn);

    await waitFor(() => {
      const errorBox = screen.getByTestId('ai-page-submit-error');
      expect(errorBox).toHaveTextContent('Khung #1');
      expect(errorBox.textContent).not.toContain('{');
    });
    expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument();
    expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(4);
    expect(screen.getByTestId('ai-page-draft-use-d-conflict')).toBeDisabled();
    secondRender.unmount();
  });

  it('asks confirmation before replacing unsaved manual artwork and blocks request on cancel', async () => {
    const draft = makeDraft({ id: 'd-unsaved', status: 'Ready' });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([draft])
      .mockResolvedValueOnce([{ ...draft, status: 'Used' }]);
    vi.mocked(aiImageDraftsService.useDraft).mockResolvedValueOnce(makeAssetRef());

    renderDrawer({ hasUnsavedManualArtwork: true });
    const useBtn = await screen.findByTestId('ai-page-draft-use-d-unsaved');
    fireEvent.click(useBtn);

    expect(await screen.findByText('Thay ảnh tay chưa lưu?')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('confirm-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByText('Thay ảnh tay chưa lưu?')).not.toBeInTheDocument();
    });
    expect(aiImageDraftsService.useDraft).not.toHaveBeenCalled();

    fireEvent.click(useBtn);
    await screen.findByText('Thay ảnh tay chưa lưu?');
    fireEvent.click(screen.getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(1);
    });
  });

  it('prevents double-click on Use, locks sibling card buttons while busy, and ignores stale page state while notifying old pageId', async () => {
    let resolveUse!: (asset: AssetReferenceDto) => void;
    const draftPage1 = makeDraft({ id: 'd-p1', pageId: 'page-1', status: 'Ready' });
    const draftPage2 = makeDraft({ id: 'd-p2', pageId: 'page-2', status: 'Ready' });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockImplementation(async (_c, pageId) =>
      pageId === 'page-1' ? [draftPage1] : [draftPage2],
    );
    vi.mocked(aiImageDraftsService.useDraft).mockImplementation(
      () =>
        new Promise<AssetReferenceDto>((res) => {
          resolveUse = res;
        }),
    );

    const { rerender, props } = renderDrawer({ pageId: 'page-1', pageNumber: 1 });
    const useBtn = await screen.findByTestId('ai-page-draft-use-d-p1');

    fireEvent.click(useBtn);
    fireEvent.click(useBtn);
    expect(aiImageDraftsService.useDraft).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('ai-page-draft-download-d-p1')).toBeDisabled();
    expect(screen.getByTestId('ai-page-draft-regen-toggle-d-p1')).toBeDisabled();
    expect(screen.getByTestId('ai-page-draft-discard-d-p1')).toBeDisabled();

    // Switch to page-2 while page-1 useDraft is still in flight
    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} pageId='page-2' pageNumber={2} />
      </ConfirmProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-d-p2')).toBeInTheDocument();
    });

    const assetFromPage1 = makeAssetRef({ id: 'ref-p1', pageId: 'page-1' });
    await act(async () => {
      resolveUse(assetFromPage1);
    });

    // Old pageId still passed to onDraftUsed, and page-2 state stays untouched
    expect(props.onDraftUsed).toHaveBeenCalledWith('page-1', assetFromPage1);
    expect(screen.getByTestId('ai-page-draft-card-d-p2')).toBeInTheDocument();
    expect(screen.getByTestId('ai-page-draft-status-d-p2')).toHaveTextContent('Sẵn sàng');
    expect(screen.queryByTestId('ai-page-use-success')).not.toBeInTheDocument();
  });

  it('requires confirmation before Download original, skips API on cancel, and triggers downloadBlob on confirm', async () => {
    const draft = makeDraft({ id: 'd-dl', status: 'Ready' });
    const blob = new Blob(['raw-png'], { type: 'image/png' });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([draft]);
    vi.mocked(aiImageDraftsService.downloadDraft).mockResolvedValueOnce({
      blob,
      fileName: 'ai-trang-1-1.png',
    });

    renderDrawer({ pageNumber: 1 });
    const dlBtn = await screen.findByTestId('ai-page-draft-download-d-dl');

    // Cancel -> neither downloadDraft nor downloadBlob called
    fireEvent.click(dlBtn);
    const modal = await screen.findByTestId('confirm-modal');
    expect(modal).toHaveTextContent(/ghi lại.*nguồn AI.*Editor duyệt/i);
    fireEvent.click(screen.getByTestId('confirm-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument();
    });
    expect(aiImageDraftsService.downloadDraft).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();

    // Confirm -> called once + downloadBlob called
    fireEvent.click(dlBtn);
    await screen.findByTestId('confirm-modal');
    fireEvent.click(screen.getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(aiImageDraftsService.downloadDraft).toHaveBeenCalledTimes(1);
      expect(aiImageDraftsService.downloadDraft).toHaveBeenCalledWith('ser-1', 'd-dl', {
        pageNumber: 1,
        draftNumber: 1,
      });
      expect(downloadBlob).toHaveBeenCalledWith(blob, 'ai-trang-1-1.png');
    });
  });

  it('renders ConfirmDialog above Drawer and Escape closes only the ConfirmDialog while restoring focus', async () => {
    const draft = makeDraft({ id: 'd-esc', status: 'Ready', contentChanged: true });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([draft]);

    const { props } = renderDrawer();
    const useBtn = await screen.findByTestId('ai-page-draft-use-d-esc');
    useBtn.focus();
    fireEvent.click(useBtn);

    const confirmModal = await screen.findByTestId('confirm-modal');
    expect(confirmModal.className).toContain('z-[calc(var(--studio-z-modal)+1)]');

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    expect(screen.queryByTestId('confirm-modal')).not.toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
    expect(useBtn).toHaveFocus();
  });

  it('still calls downloadBlob once when page changes while downloadDraft is in flight, without touching new page state', async () => {
    let resolveDownload!: (res: { blob: Blob; fileName: string }) => void;
    const draftPage1 = makeDraft({ id: 'd-dl-p1', pageId: 'page-1', status: 'Ready' });
    const draftPage2 = makeDraft({ id: 'd-dl-p2', pageId: 'page-2', status: 'Ready' });
    const blob = new Blob(['raw-png'], { type: 'image/png' });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockImplementation(async (_c, pageId) =>
      pageId === 'page-1' ? [draftPage1] : [draftPage2],
    );
    vi.mocked(aiImageDraftsService.downloadDraft).mockImplementation(
      () =>
        new Promise<{ blob: Blob; fileName: string }>((res) => {
          resolveDownload = res;
        }),
    );

    const { rerender, props } = renderDrawer({ pageId: 'page-1', pageNumber: 1 });
    const dlBtn = await screen.findByTestId('ai-page-draft-download-d-dl-p1');
    fireEvent.click(dlBtn);

    await screen.findByTestId('confirm-modal');
    fireEvent.click(screen.getByTestId('confirm-accept-btn'));

    await waitFor(() => {
      expect(aiImageDraftsService.downloadDraft).toHaveBeenCalledTimes(1);
    });

    // Switch to page-2 while page-1 download is still in flight
    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} pageId='page-2' pageNumber={2} />
      </ConfirmProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-d-dl-p2')).toBeInTheDocument();
    });

    await act(async () => {
      resolveDownload({ blob, fileName: 'ai-trang-1-1.png' });
    });

    expect(downloadBlob).toHaveBeenCalledTimes(1);
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'ai-trang-1-1.png');
    expect(screen.getByTestId('ai-page-draft-card-d-dl-p2')).toBeInTheDocument();
    expect(screen.getByTestId('ai-page-draft-download-d-dl-p2')).toBeEnabled();
    expect(screen.queryByTestId('ai-page-submit-error')).not.toBeInTheDocument();
  });
});

describe('ArtistAiPageDrawer — Patch mode (TASK-456.22)', () => {
  const patchTarget = {
    changeRequestId: 'cr-1',
    pageId: 'page-1',
    panelId: 'pan-2',
    panelNumber: 2,
    editorFeedback: 'Sửa lại ánh mắt nhân vật ở khung này cho sắc bén hơn',
    secondaryDescription: 'Khung 2 cảnh đối đầu',
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValue(makeEstimate());
    vi.mocked(aiImageDraftsService.getPatchEstimate).mockResolvedValue(
      makeEstimate({ triesUsed: 5, triesLimit: 7, canGenerate: true }),
    );
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([]);
  });

  afterEach(() => {
    document.getElementById('shared-overlay-root')?.remove();
  });

  it('opens in Patch mode with panel/page title, read-only feedback, scope note, no initial instruction box, and allows patch even when page tries would be exhausted', async () => {
    const onSwitchToPageMode = vi.fn();
    renderDrawer({
      pageNumber: 3,
      patchTarget,
      onSwitchToPageMode,
    });

    await waitFor(() => {
      expect(aiImageDraftsService.getPatchEstimate).toHaveBeenCalledWith('chap-1', 'page-1', {
        panelId: 'pan-2',
        changeRequestId: 'cr-1',
      });
    });
    expect(aiImageDraftsService.getPageEstimate).not.toHaveBeenCalled();

    expect(screen.getByRole('heading', { name: 'AI sửa khung #2, trang 3' })).toBeInTheDocument();
    const feedbackBox = screen.getByTestId('ai-patch-editor-feedback');
    expect(feedbackBox).toHaveTextContent('Sửa lại ánh mắt nhân vật ở khung này cho sắc bén hơn');
    expect(feedbackBox).toHaveTextContent('Khung 2 cảnh đối đầu');
    expect(screen.queryByTestId('ai-page-instruction-input')).not.toBeInTheDocument();
    expect(await screen.findByTestId('ai-patch-scope-note')).toHaveTextContent(
      'AI chỉ sửa bên trong khung này, phần còn lại của trang giữ nguyên.',
    );
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 2/7');

    const patchBtn = screen.getByTestId('ai-patch-generate-btn');
    expect(patchBtn).toHaveTextContent('Sửa khung bằng AI');
    expect(patchBtn).toBeEnabled();

    fireEvent.click(screen.getByTestId('ai-patch-switch-to-page-btn'));
    expect(onSwitchToPageMode).toHaveBeenCalledTimes(1);
  });

  it('prevents double-click on patch generate and locks when a Queued/Running patch draft exists', async () => {
    let resolveCreate!: (draft: AiImageDraftDto) => void;
    vi.mocked(aiImageDraftsService.createPatchDraft).mockImplementation(
      () =>
        new Promise<AiImageDraftDto>((res) => {
          resolveCreate = res;
        }),
    );

    renderDrawer({ patchTarget });
    const patchBtn = await screen.findByTestId('ai-patch-generate-btn');
    fireEvent.click(patchBtn);
    fireEvent.click(patchBtn);
    expect(aiImageDraftsService.createPatchDraft).toHaveBeenCalledTimes(1);
    expect(aiImageDraftsService.createPatchDraft).toHaveBeenCalledWith('chap-1', 'page-1', {
      changeRequestId: 'cr-1',
      panelId: 'pan-2',
    });

    await act(async () => {
      resolveCreate(
        makeDraft({
          id: 'patch-queued-1',
          kind: 'Patch',
          status: 'Queued',
          queuePosition: 1,
          patchPanelId: 'pan-2',
          changeRequestId: 'cr-1',
          createdAt: '2026-12-01T12:00:00Z',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-patch-active-lock')).toHaveTextContent('nháp vá #1');
      expect(screen.getByTestId('ai-patch-active-lock')).toHaveTextContent('Khung #2');
      expect(screen.getByTestId('ai-patch-generate-btn')).toBeDisabled();
    });
  });

  it('also locks full-page generate when a Queued/Running patch draft exists on the page × stage', async () => {
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([
      makeDraft({
        id: 'patch-running',
        kind: 'Patch',
        status: 'Running',
        patchPanelId: 'pan-1',
        changeRequestId: 'cr-other',
        createdAt: '2026-12-01T12:00:00Z',
      }),
    ]);

    renderDrawer({ patchTarget: null });
    await waitFor(() => {
      expect(screen.getByTestId('ai-patch-active-lock')).toHaveTextContent('nháp vá #1');
      expect(screen.getByTestId('ai-patch-active-lock')).toHaveTextContent('Khung #1');
      expect(screen.getByTestId('ai-page-generate-btn')).toBeDisabled();
    });
  });

  it('filters patch drafts by changeRequestId in Patch mode, shows text label in Page mode, regenerates without forbidden fields, and reminds next step after Use', async () => {
    const patchForCr1 = makeDraft({
      id: 'patch-cr1',
      kind: 'Patch',
      status: 'Ready',
      patchPanelId: 'pan-2',
      changeRequestId: 'cr-1',
      baseReferenceId: 'base-ref-1',
      createdAt: '2026-12-01T12:00:00Z',
    });
    const patchForCr2 = makeDraft({
      id: 'patch-cr2',
      kind: 'Patch',
      status: 'Ready',
      patchPanelId: 'pan-1',
      changeRequestId: 'cr-2',
      createdAt: '2026-12-01T11:30:00Z',
    });
    const fullPageDraft = makeDraft({
      id: 'page-d1',
      kind: 'Page',
      status: 'Ready',
      createdAt: '2026-12-01T11:00:00Z',
    });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([
      patchForCr1,
      patchForCr2,
      fullPageDraft,
    ]);
    vi.mocked(aiImageDraftsService.regenerateDraft).mockResolvedValueOnce(
      makeDraft({
        id: 'patch-cr1-regen',
        kind: 'Patch',
        status: 'Queued',
        patchPanelId: 'pan-2',
        changeRequestId: 'cr-1',
        createdAt: '2026-12-01T13:00:00Z',
      }),
    );
    vi.mocked(aiImageDraftsService.useDraft).mockResolvedValueOnce(
      makeAssetRef({ id: 'asset-patched', versionNumber: 6 }),
    );

    const { rerender, props } = renderDrawer({ patchTarget });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-patch-cr1')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('ai-page-draft-card-patch-cr2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ai-page-draft-card-page-d1')).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-page-draft-kind-patch-patch-cr1')).toHaveTextContent(
      'Vá khung #2',
    );

    // Regenerate patch draft -> keeps Patch kind, sends only { instruction }
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-toggle-patch-cr1'));
    expect(screen.getByTestId('ai-page-regen-cost-note')).toHaveTextContent('lượt vá AI');
    fireEvent.change(screen.getByTestId('ai-page-draft-regen-input-patch-cr1'), {
      target: { value: 'Giữ nét mảnh hơn' },
    });
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-submit-patch-cr1'));
    await waitFor(() => {
      expect(aiImageDraftsService.regenerateDraft).toHaveBeenCalledWith(
        'ser-1',
        'patch-cr1',
        'Giữ nét mảnh hơn',
        { allowEmptyInstruction: true },
      );
      expect(screen.getByTestId('ai-page-draft-card-patch-cr1-regen')).toBeInTheDocument();
    });

    // Use patch draft -> updates page artwork via onDraftUsed and prompts next steps ("Báo đã sửa")
    fireEvent.click(screen.getByTestId('ai-page-draft-use-patch-cr1'));
    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledWith('ser-1', 'patch-cr1', undefined);
      expect(screen.getByTestId('ai-page-use-success')).toHaveTextContent(
        /v6.*Báo đã sửa.*nộp trang/i,
      );
    });
    expect(props.onDraftUsed).toHaveBeenCalledWith(
      'page-1',
      expect.objectContaining({ id: 'asset-patched', versionNumber: 6 }),
    );

    // Switch back to full-page mode -> patch draft displays text badge "Vá khung #2" and keeps Patch kind on regenerate
    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} patchTarget={null} />
      </ConfirmProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-patch-cr1')).toBeInTheDocument();
      expect(screen.getByTestId('ai-page-draft-card-page-d1')).toBeInTheDocument();
    });
    expect(screen.getByTestId('ai-page-draft-kind-patch-patch-cr1')).toHaveTextContent(
      'Vá khung #2',
    );
    expect(screen.queryByTestId('ai-page-draft-kind-patch-page-d1')).not.toBeInTheDocument();

    vi.mocked(aiImageDraftsService.regenerateDraft).mockResolvedValueOnce(
      makeDraft({
        id: 'patch-cr1-page-regen',
        kind: 'Patch',
        status: 'Queued',
        patchPanelId: 'pan-2',
        changeRequestId: 'cr-1',
        createdAt: '2026-12-01T14:00:00Z',
      }),
    );
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-toggle-patch-cr1'));
    fireEvent.change(screen.getByTestId('ai-page-draft-regen-input-patch-cr1'), {
      target: { value: 'Tăng độ nét' },
    });
    fireEvent.click(screen.getByTestId('ai-page-draft-regen-submit-patch-cr1'));
    await waitFor(() => {
      expect(aiImageDraftsService.regenerateDraft).toHaveBeenLastCalledWith(
        'ser-1',
        'patch-cr1',
        'Tăng độ nét',
        { allowEmptyInstruction: true },
      );
      expect(screen.getByTestId('ai-page-draft-kind-patch-patch-cr1-page-regen')).toHaveTextContent(
        'Vá khung #2',
      );
    });
  });

  it('ignores stale estimate and draft responses when switching changeRequestId while requests are in flight', async () => {
    let resolveCr1Est!: (e: AiPageEstimateDto) => void;
    let resolveCr1Drafts!: (d: AiImageDraftDto[]) => void;

    vi.mocked(aiImageDraftsService.getPatchEstimate).mockImplementation((_c, _p, params) => {
      if (params.changeRequestId === 'cr-1') {
        return new Promise((res) => {
          resolveCr1Est = res;
        });
      }
      return Promise.resolve(makeEstimate({ estimatedTokens: 2100, triesUsed: 2, triesLimit: 7 }));
    });

    let listCall = 0;
    vi.mocked(aiImageDraftsService.listPageDrafts).mockImplementation(() => {
      listCall += 1;
      if (listCall === 1) {
        return new Promise((res) => {
          resolveCr1Drafts = res;
        });
      }
      return Promise.resolve([
        makeDraft({
          id: 'patch-for-cr2',
          kind: 'Patch',
          patchPanelId: 'pan-1',
          changeRequestId: 'cr-2',
        }),
      ]);
    });

    const { rerender, props } = renderDrawer({ patchTarget });
    expect(screen.getByTestId('ai-page-loading')).toBeInTheDocument();

    const patchTarget2 = {
      changeRequestId: 'cr-2',
      pageId: 'page-1',
      panelId: 'pan-1',
      panelNumber: 1,
      editorFeedback: 'Sửa khung 1',
    };

    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} patchTarget={patchTarget2} />
      </ConfirmProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('2.100');
      expect(screen.getByTestId('ai-page-draft-card-patch-for-cr2')).toBeInTheDocument();
    });

    await act(async () => {
      resolveCr1Est(makeEstimate({ estimatedTokens: 999, triesUsed: 0, triesLimit: 7 }));
      resolveCr1Drafts([
        makeDraft({
          id: 'stale-cr1-draft',
          kind: 'Patch',
          patchPanelId: 'pan-2',
          changeRequestId: 'cr-1',
        }),
      ]);
    });

    expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('2.100');
    expect(screen.getByTestId('ai-page-draft-card-patch-for-cr2')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-page-draft-card-stale-cr1-draft')).not.toBeInTheDocument();
  });

  it('ignores stale estimate response from before closing when drawer is closed and reopened', async () => {
    let resolveBeforeCloseEst!: (e: AiPageEstimateDto) => void;
    let estCall = 0;

    vi.mocked(aiImageDraftsService.getPatchEstimate).mockImplementation(() => {
      estCall += 1;
      if (estCall === 1) {
        return new Promise((res) => {
          resolveBeforeCloseEst = res;
        });
      }
      return Promise.resolve(makeEstimate({ estimatedTokens: 4500, triesUsed: 3, triesLimit: 7 }));
    });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([]);

    const { rerender, props } = renderDrawer({ isOpen: true, patchTarget });
    expect(screen.getByTestId('ai-page-loading')).toBeInTheDocument();

    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} isOpen={false} patchTarget={patchTarget} />
      </ConfirmProvider>,
    );
    rerender(
      <ConfirmProvider>
        <ArtistAiPageDrawer {...props} isOpen={true} patchTarget={patchTarget} />
      </ConfirmProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('4.500');
    });

    await act(async () => {
      resolveBeforeCloseEst(makeEstimate({ estimatedTokens: 777, triesUsed: 0, triesLimit: 7 }));
    });

    expect(screen.getByTestId('ai-page-estimated-tokens')).toHaveTextContent('4.500');
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 4/7');
  });

  it('TASK-456.26 LỖI 6: khoá nút xác nhận trong form Vẽ lại kèm lý do khi hết lượt hoặc đang có nháp vá chạy', async () => {
    const readyDraft = makeDraft({ id: 'd-regen-lock', status: 'Ready' });
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValueOnce(
      makeEstimate({
        triesUsed: 5,
        triesLimit: 5,
        canGenerate: false,
        reasons: [{ code: 'AI_TRIES_EXHAUSTED' }],
      }),
    );
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([readyDraft]);

    const first = renderDrawer({ patchTarget: null });
    fireEvent.click(await screen.findByTestId('ai-page-draft-regen-toggle-d-regen-lock'));

    const submitBtn = screen.getByTestId('ai-page-draft-regen-submit-d-regen-lock');
    const reasonEl = screen.getByTestId('ai-page-draft-regen-blocked-reason-d-regen-lock');
    expect(submitBtn).toBeDisabled();
    expect(reasonEl).toHaveTextContent('5/5');
    expect(submitBtn).toHaveAttribute('aria-describedby', reasonEl.id);

    fireEvent.submit(screen.getByTestId('ai-page-draft-regen-form-d-regen-lock'));
    expect(aiImageDraftsService.regenerateDraft).not.toHaveBeenCalled();
    first.unmount();

    const activePatch = makeDraft({
      id: 'patch-running',
      kind: 'Patch',
      status: 'Running',
      patchPanelId: 'pan-2',
      changeRequestId: 'cr-1',
    });
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValueOnce(
      makeEstimate({ canGenerate: true }),
    );
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([readyDraft, activePatch]);

    renderDrawer({ patchTarget: null });
    fireEvent.click(await screen.findByTestId('ai-page-draft-regen-toggle-d-regen-lock'));

    const submitBtn2 = screen.getByTestId('ai-page-draft-regen-submit-d-regen-lock');
    const reasonEl2 = screen.getByTestId('ai-page-draft-regen-blocked-reason-d-regen-lock');
    expect(submitBtn2).toBeDisabled();
    expect(reasonEl2).toHaveTextContent(/Đang chờ nháp vá/i);
    expect(submitBtn2).toHaveAttribute('aria-describedby', reasonEl2.id);

    fireEvent.submit(screen.getByTestId('ai-page-draft-regen-form-d-regen-lock'));
    expect(aiImageDraftsService.regenerateDraft).not.toHaveBeenCalled();
  });
});

describe('ArtistAiPageDrawer — Self-check & Auto-fix (TASK-521)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(aiImageDraftsService.getPageEstimate).mockResolvedValue(makeEstimate());
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.getElementById('shared-overlay-root')?.remove();
  });

  it('shows "AI đang tự kiểm", continues polling, and keeps Dùng/Bỏ enabled for Ready drafts with Pending or Checking selfCheckStatus', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const pendingDraft = makeDraft({
      id: 'd-sc-pending',
      status: 'Ready',
      selfCheckStatus: 'Pending',
      createdAt: '2026-12-01T12:00:00Z',
    });
    const checkingDraft = makeDraft({
      id: 'd-sc-checking',
      status: 'Ready',
      selfCheckStatus: 'Checking',
      createdAt: '2026-12-01T11:00:00Z',
    });
    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValue([pendingDraft, checkingDraft]);
    vi.mocked(aiImageDraftsService.useDraft).mockResolvedValueOnce(
      makeAssetRef({ id: 'ref-sc', versionNumber: 3 }),
    );

    renderDrawer({ pollIntervalMs: 500 });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-sc-pending')).toHaveTextContent(
        'AI đang tự kiểm',
      );
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-sc-checking')).toHaveTextContent(
        'AI đang tự kiểm',
      );
    });

    expect(screen.getByTestId('ai-page-polling-indicator')).toBeInTheDocument();
    const usePendingBtn = screen.getByTestId('ai-page-draft-use-d-sc-pending');
    const discardPendingBtn = screen.getByTestId('ai-page-draft-discard-d-sc-pending');
    const useCheckingBtn = screen.getByTestId('ai-page-draft-use-d-sc-checking');
    const discardCheckingBtn = screen.getByTestId('ai-page-draft-discard-d-sc-checking');

    expect(usePendingBtn).toBeEnabled();
    expect(discardPendingBtn).toBeEnabled();
    expect(useCheckingBtn).toBeEnabled();
    expect(discardCheckingBtn).toBeEnabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(aiImageDraftsService.listPageDrafts).toHaveBeenCalledTimes(2);

    // Dùng remains actionable while self-check is still Pending
    fireEvent.click(usePendingBtn);
    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledWith(
        'ser-1',
        'd-sc-pending',
        undefined,
      );
    });
  });

  it('renders VISION_MISMATCH warnings for Failed selfCheckStatus without mis-attributing other warnings and never blocks Dùng', async () => {
    const failedSelfCheckDraft = makeDraft({
      id: 'd-sc-failed',
      status: 'Ready',
      selfCheckStatus: 'Failed',
      checkResult: {
        warnings: [
          {
            code: 'VISION_MISMATCH',
            message: 'Hana lệch thiết kế (0.42): màu tóc chưa khớp',
            panelId: null,
          },
          {
            code: 'SLOT_DIVIDER_LINE',
            panelId: 'pan-1',
          },
        ],
      },
    });
    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([failedSelfCheckDraft])
      .mockResolvedValueOnce([{ ...failedSelfCheckDraft, status: 'Used' }]);
    vi.mocked(aiImageDraftsService.useDraft).mockResolvedValueOnce(
      makeAssetRef({ id: 'ref-mismatch', versionNumber: 4 }),
    );

    const { props } = renderDrawer();

    const badge = await screen.findByTestId('ai-page-draft-selfcheck-d-sc-failed');
    expect(badge).toHaveTextContent('Lệch thiết kế');

    const mismatchBox = screen.getByTestId('ai-page-draft-selfcheck-warnings-d-sc-failed');
    expect(mismatchBox).toHaveTextContent('Cảnh báo lệch thiết kế');
    expect(mismatchBox).toHaveTextContent('Hana lệch thiết kế (0.42): màu tóc chưa khớp');
    expect(mismatchBox).not.toHaveTextContent('Khung #1');

    // Non-VISION_MISMATCH warning remains in the regular draft warnings block without duplicating VISION_MISMATCH
    const cardWarningsBox = screen.getByTestId('ai-page-draft-warnings-d-sc-failed');
    expect(cardWarningsBox).toHaveTextContent('Khung #1');
    expect(cardWarningsBox).not.toHaveTextContent('Hana lệch thiết kế');

    const useBtn = screen.getByTestId('ai-page-draft-use-d-sc-failed');
    expect(useBtn).toBeEnabled();
    fireEvent.click(useBtn);

    await waitFor(() => {
      expect(aiImageDraftsService.useDraft).toHaveBeenCalledWith('ser-1', 'd-sc-failed', undefined);
      expect(props.onDraftUsed).toHaveBeenCalledWith(
        'page-1',
        expect.objectContaining({ id: 'ref-mismatch', versionNumber: 4 }),
      );
    });
  });

  it('reloads drafts list and remaining quota/turns once when self-check transitions from Pending/Checking to completed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const checkingParent = makeDraft({
      id: 'd-parent',
      status: 'Ready',
      selfCheckStatus: 'Checking',
      createdAt: '2026-12-01T10:00:00Z',
    });
    const failedParent: AiImageDraftDto = {
      ...checkingParent,
      selfCheckStatus: 'Failed',
      checkResult: {
        warnings: [
          {
            code: 'VISION_MISMATCH',
            message: 'Hana lệch thiết kế (0.35): sai trang phục',
            panelId: null,
          },
        ],
      },
    };
    const autoFixChild = makeDraft({
      id: 'd-autofix-child',
      status: 'Ready',
      selfCheckStatus: 'Passed',
      isAutoFix: true,
      parentDraftId: 'd-parent',
      createdAt: '2026-12-01T10:01:00Z',
    });

    vi.mocked(aiImageDraftsService.getPageEstimate)
      .mockResolvedValueOnce(makeEstimate({ triesUsed: 1, triesLimit: 5, remainingTokens: 8000 }))
      .mockResolvedValueOnce(makeEstimate({ triesUsed: 2, triesLimit: 5, remainingTokens: 6500 }));

    vi.mocked(aiImageDraftsService.listPageDrafts)
      .mockResolvedValueOnce([checkingParent])
      .mockResolvedValueOnce([failedParent])
      .mockResolvedValueOnce([autoFixChild, failedParent]);

    renderDrawer({ pollIntervalMs: 500 });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-parent')).toHaveTextContent(
        'AI đang tự kiểm',
      );
      expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 4/5');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-card-d-autofix-child')).toBeInTheDocument();
      expect(screen.getByTestId('ai-page-draft-autofix-d-autofix-child')).toHaveTextContent(
        'AI tự sửa',
      );
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-autofix-child')).toHaveTextContent(
        'Khớp thiết kế',
      );
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-parent')).toHaveTextContent(
        'Lệch thiết kế',
      );
      expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('Còn 3/5');
      expect(screen.getByTestId('ai-page-remaining-tokens')).toHaveTextContent('6.500');
    });

    expect(screen.queryByTestId('ai-page-polling-indicator')).not.toBeInTheDocument();
    expect(aiImageDraftsService.listPageDrafts).toHaveBeenCalledTimes(3);
    expect(aiImageDraftsService.getPageEstimate).toHaveBeenCalledTimes(2);

    // Ensure no infinite reload loop after reaching terminal self-check states
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(aiImageDraftsService.listPageDrafts).toHaveBeenCalledTimes(3);
    expect(aiImageDraftsService.getPageEstimate).toHaveBeenCalledTimes(2);
  });

  it('renders "AI tự sửa" badge, allows side-by-side comparison with parentDraftId, and handles missing parent gracefully', async () => {
    const parentDraft = makeDraft({
      id: 'd-orig',
      status: 'Ready',
      selfCheckStatus: 'Failed',
      createdAt: '2026-12-01T10:00:00Z',
    });
    const childDraft = makeDraft({
      id: 'd-fix',
      status: 'Ready',
      selfCheckStatus: 'Passed',
      isAutoFix: true,
      parentDraftId: 'd-orig',
      createdAt: '2026-12-01T11:00:00Z',
    });
    const orphanAutoFix = makeDraft({
      id: 'd-fix-orphan',
      status: 'Ready',
      selfCheckStatus: 'Passed',
      isAutoFix: true,
      parentDraftId: 'd-deleted-parent',
      createdAt: '2026-12-01T09:00:00Z',
    });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([
      childDraft,
      parentDraft,
      orphanAutoFix,
    ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-autofix-d-fix')).toHaveTextContent('AI tự sửa');
      expect(screen.getByTestId('ai-page-draft-autofix-d-fix-orphan')).toHaveTextContent(
        'AI tự sửa',
      );
    });

    // Missing parent shows inline notice instead of compare button
    expect(screen.queryByTestId('ai-page-draft-compare-d-fix-orphan')).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-page-draft-compare-missing-d-fix-orphan')).toHaveTextContent(
      'Không tìm thấy bản gốc trong danh sách nháp hiện tại.',
    );

    // Existing parent opens side-by-side comparison modal
    const compareBtn = screen.getByTestId('ai-page-draft-compare-d-fix');
    expect(compareBtn).toHaveTextContent('So với bản gốc');
    fireEvent.click(compareBtn);

    const modal = await screen.findByTestId('ai-page-compare-modal');
    expect(modal).toHaveTextContent('So sánh với bản gốc');

    const originalCol = within(modal).getByTestId('ai-page-compare-original');
    expect(originalCol).toHaveTextContent('Bản gốc (#2)');
    expect(within(originalCol).getByAltText('Bản gốc (#2)')).toHaveAttribute(
      'src',
      '/api/series/ser-1/ai-image-drafts/d-orig/image',
    );

    const autoFixCol = within(modal).getByTestId('ai-page-compare-autofix');
    expect(autoFixCol).toHaveTextContent('AI tự sửa (#3)');
    expect(within(autoFixCol).getByAltText('AI tự sửa (#3)')).toHaveAttribute(
      'src',
      '/api/series/ser-1/ai-image-drafts/d-fix/image',
    );

    fireEvent.click(within(modal).getByTestId('ai-page-compare-close-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('ai-page-compare-modal')).not.toBeInTheDocument();
    });
  });

  it('renders Unavailable and Passed self-check labels and renders nothing for Skipped or null', async () => {
    const unavailableDraft = makeDraft({
      id: 'd-sc-unavail',
      status: 'Ready',
      selfCheckStatus: 'Unavailable',
      createdAt: '2026-12-01T13:00:00Z',
    });
    const passedDraft = makeDraft({
      id: 'd-sc-passed',
      status: 'Ready',
      selfCheckStatus: 'Passed',
      createdAt: '2026-12-01T12:00:00Z',
    });
    const skippedDraft = makeDraft({
      id: 'd-sc-skipped',
      status: 'Ready',
      selfCheckStatus: 'Skipped',
      createdAt: '2026-12-01T11:00:00Z',
    });
    const nullDraft = makeDraft({
      id: 'd-sc-null',
      status: 'Ready',
      selfCheckStatus: null,
      createdAt: '2026-12-01T10:00:00Z',
    });

    vi.mocked(aiImageDraftsService.listPageDrafts).mockResolvedValueOnce([
      unavailableDraft,
      passedDraft,
      skippedDraft,
      nullDraft,
    ]);

    renderDrawer();

    await waitFor(() => {
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-sc-unavail')).toHaveTextContent(
        'Chưa tự kiểm được',
      );
      expect(screen.getByTestId('ai-page-draft-selfcheck-d-sc-passed')).toHaveTextContent(
        'Khớp thiết kế',
      );
    });

    expect(screen.queryByTestId('ai-page-draft-selfcheck-d-sc-skipped')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ai-page-draft-selfcheck-d-sc-null')).not.toBeInTheDocument();
    expect(screen.queryByText(/Skipped/i)).not.toBeInTheDocument();
  });
});
