import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ArtistAiPageDrawer } from './ArtistAiPageDrawer';
import {
  AiImageApiError,
  aiImageDraftsService,
  type AiImageDraftDto,
  type AiPageEstimateDto,
} from '@/services/aiImageDrafts.service';
import type { PanelDto } from '@/types/pipeline';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt }: { alt: string }) => <img alt={alt} data-testid='mock-auth-img' />,
  resolveImageUrl: vi.fn().mockResolvedValue('blob:mock-draft-preview'),
}));

vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: {
      getDraftImagePath: (seriesId: string, draftId: string) =>
        `/api/series/${seriesId}/ai-image-drafts/${draftId}/image`,
      getPageEstimate: vi.fn(),
      createPageDraft: vi.fn(),
      listPageDrafts: vi.fn(),
      regenerateDraft: vi.fn(),
      discardDraft: vi.fn(),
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
    ...over,
  };
  return { ...render(<ArtistAiPageDrawer {...props} />), props };
}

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
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('2/5');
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
    expect(screen.getByTestId('ai-page-tries-usage')).toHaveTextContent('2/5');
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
