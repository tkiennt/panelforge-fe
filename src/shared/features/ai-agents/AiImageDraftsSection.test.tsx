import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  aiImageDraftsService,
  AiImageApiError,
  clearAllPendingAiDownloads,
  getPendingAiDownloads,
  type AiImageDraftDto,
} from '@/services/aiImageDrafts.service';
import type { AssetReferenceDto, PanelDto } from '@/types/pipeline';
import { AiImageDraftsSection } from './AiImageDraftsSection';

vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ src, alt }: { src: string; alt: string }) => (
    <img src={src} alt={alt} data-testid='mock-auth-img' />
  ),
}));

vi.mock('./AiVersionGraphModal', () => ({
  AiVersionGraphModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid='mock-ai-version-graph-modal' /> : null,
}));

const makeDraft = (over: Partial<AiImageDraftDto> = {}): AiImageDraftDto => ({
  id: 'draft-1',
  seriesId: 'ser-1',
  panelId: 'pan-1',
  pageId: 'pg-1',
  chapterId: 'ch-1',
  pipelineStageId: 'stg-pencil',
  purpose: 'Draft',
  tool: 'TextToImage',
  backgroundOnly: false,
  status: 'Ready',
  provider: 'Gemini',
  model: 'gemini-2.5-flash-image',
  sha256: 'abc1234567890',
  requestedByUserId: 'u-1',
  prompt: 'test prompt',
  promptTemplate: 'default',
  bibleRevisionIdsJson: '[]',
  referenceEntryIdsJson: '[]',
  editablePrompt: 'test prompt',
  lockedConstraints: '',
  createdAt: '2026-12-03T10:00:00Z',
  ...over,
});

const makeManualVersion = (over: Partial<AssetReferenceDto> = {}): AssetReferenceDto => ({
  id: 'art-1',
  assetId: 'asset-1',
  chapterId: 'ch-1',
  pageId: 'pg-1',
  panelId: 'pan-1',
  pipelineStageId: 'stg-pencil',
  fileName: 'panel1-v1.png',
  contentType: 'image/png',
  sizeBytes: 12000,
  sha256: 'sha-manual-1',
  reused: false,
  versionNumber: 1,
  uploadedByUserId: 'u-1',
  createdAt: '2026-12-03T09:00:00Z',
  ...over,
});

const makePanels = (): PanelDto[] => [
  {
    id: 'pan-1',
    pageId: 'pg-1',
    panelNumber: 1,
    readingOrder: 1,
    boundingBox: '{"x":0,"y":0,"w":1,"h":0.3}',
    createdAt: '',
  },
  {
    id: 'pan-2',
    pageId: 'pg-1',
    panelNumber: 2,
    readingOrder: 2,
    boundingBox: '{"x":0,"y":0.3,"w":1,"h":0.3}',
    createdAt: '',
  },
  {
    id: 'pan-3',
    pageId: 'pg-1',
    panelNumber: 3,
    readingOrder: 3,
    boundingBox: '{"x":0,"y":0.6,"w":1,"h":0.3}',
    createdAt: '',
  },
];

describe('AiImageDraftsSection (TASK-425.10 + TASK-425.20)', () => {
  const onReload = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
    onReload.mockReset();
    clearAllPendingAiDownloads();
  });

  it('hides completely when Series aiImageLevel is Off', () => {
    const listSpy = vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([]);
    const { container } = render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        aiImageLevel='Off'
        manualVersions={[]}
        onReload={onReload}
      />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(listSpy).not.toHaveBeenCalled();
  });

  it('in SuggestOnly mode: hides step draft button, hides Dùng and Tải PNG on reference cards (BR-02)', async () => {
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([
      makeDraft({ id: 'ref-1', purpose: 'Reference', status: 'Ready' }),
    ]);

    render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        aiImageLevel='SuggestOnly'
        currentStageTool='TextToImage'
        manualVersions={[makeManualVersion()]}
        onReload={onReload}
      />,
    );

    expect(await screen.findByTestId('ai-draft-card-ref-1')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-generate-draft-btn')).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-generate-ref-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('draft-use-ref-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('draft-download-ref-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('draft-discard-ref-1')).toBeInTheDocument();
  });

  it('in DraftPerStep mode: renders two-column view, runs Use / Discard / Regenerate / Download PNG', async () => {
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([
      makeDraft({ id: 'd-ready', purpose: 'Draft', status: 'Ready' }),
      makeDraft({ id: 'd-discard', purpose: 'Draft', status: 'Ready' }),
    ]);
    const useSpy = vi
      .spyOn(aiImageDraftsService, 'useDraft')
      .mockResolvedValue(
        makeManualVersion({ id: 'art-2', versionNumber: 2, sourceAiImageDraftId: 'd-ready' }),
      );
    const downloadSpy = vi
      .spyOn(aiImageDraftsService, 'downloadDraftImage')
      .mockResolvedValue(undefined);
    const regenSpy = vi
      .spyOn(aiImageDraftsService, 'regenerateDraft')
      .mockResolvedValue(makeDraft({ id: 'd-regen', status: 'Queued', queuePosition: 2 }));
    const discardSpy = vi
      .spyOn(aiImageDraftsService, 'discardDraft')
      .mockResolvedValue(makeDraft({ id: 'd-discard', status: 'Discarded' }));

    render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        aiImageLevel='DraftPerStep'
        currentStageTool='LineArt'
        manualVersions={[
          makeManualVersion({ id: 'art-ai', versionNumber: 2, sourceAiImageDraftId: 'd-old' }),
          makeManualVersion({ id: 'art-1', versionNumber: 1 }),
        ]}
        onReload={onReload}
      />,
    );

    expect(await screen.findByTestId('ai-two-column-view')).toBeInTheDocument();
    expect(screen.getByTestId('manual-versions-column')).toBeInTheDocument();
    expect(screen.getByTestId('ai-drafts-column')).toBeInTheDocument();
    expect(screen.getByTestId('manual-col-ai-badge-art-ai')).toBeInTheDocument();

    // Tải PNG
    fireEvent.click(screen.getByTestId('draft-download-d-ready'));
    await waitFor(() => expect(downloadSpy).toHaveBeenCalledWith('ser-1', 'd-ready'));

    // Sinh lại kèm yêu cầu
    fireEvent.click(screen.getByTestId('draft-regen-toggle-d-ready'));
    fireEvent.change(screen.getByTestId('draft-regen-input-d-ready'), {
      target: { value: 'nét mảnh hơn' },
    });
    fireEvent.click(screen.getByTestId('draft-regen-submit-d-ready'));
    await waitFor(() => expect(regenSpy).toHaveBeenCalledWith('ser-1', 'd-ready', 'nét mảnh hơn'));

    // Dùng ảnh này (BR-02) -> sau khi dùng không còn nút Bỏ trên d-ready
    fireEvent.click(screen.getByTestId('draft-use-d-ready'));
    await waitFor(() => expect(useSpy).toHaveBeenCalledWith('ser-1', 'd-ready'));
    expect(onReload).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('draft-discard-d-ready')).not.toBeInTheDocument();

    // Bỏ nháp Ready còn lại
    fireEvent.click(screen.getByTestId('draft-discard-d-discard'));
    await waitFor(() => expect(discardSpy).toHaveBeenCalledWith('ser-1', 'd-discard'));
  });

  it('supports Prompt Preview/Edit (locked constraints read-only), usePreviousPanel, and Batch 1–6 panels', async () => {
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([]);
    const previewSpy = vi.spyOn(aiImageDraftsService, 'previewPrompt').mockResolvedValue(
      makeDraft({
        id: '00000000-0000-0000-0000-000000000000',
        editablePrompt: 'Scene: rainy alley',
        lockedConstraints: 'NO TEXT, KEEP BIBLE DESIGN',
      }),
    );
    const createSpy = vi
      .spyOn(aiImageDraftsService, 'createDraft')
      .mockResolvedValue(makeDraft({ id: 'd-edited', status: 'Queued', queuePosition: 1 }));
    const batchSpy = vi.spyOn(aiImageDraftsService, 'createBatch').mockResolvedValue([
      { panelId: 'pan-1', draft: makeDraft({ id: 'd-b1', status: 'Queued', queuePosition: 1 }) },
      { panelId: 'pan-2', error: 'Panel chưa có bản vẽ bước trước', errorCode: 'MISSING_INPUT' },
    ]);

    render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        aiImageLevel='DraftPerStep'
        currentStageTool='TextToImage'
        manualVersions={[]}
        pagePanels={makePanels()}
        onReload={onReload}
      />,
    );

    // Bật tham chiếu khung liền trước + Xem/sửa prompt
    fireEvent.click(screen.getByTestId('ai-draft-use-previous-panel'));
    fireEvent.click(screen.getByTestId('ai-preview-prompt-btn'));

    expect(await screen.findByTestId('ai-prompt-editor')).toBeInTheDocument();
    expect(previewSpy).toHaveBeenCalledWith(
      'ser-1',
      'pan-1',
      expect.objectContaining({ purpose: 'Draft', usePreviousPanel: true }),
    );
    expect(screen.getByTestId('ai-locked-constraints-box')).toHaveTextContent(
      'NO TEXT, KEEP BIBLE DESIGN',
    );

    fireEvent.change(screen.getByTestId('ai-editable-prompt-textarea'), {
      target: { value: 'Scene: sunlit rooftop' },
    });
    fireEvent.click(screen.getByTestId('ai-submit-edited-prompt-btn'));
    await waitFor(() =>
      expect(createSpy).toHaveBeenCalledWith(
        'ser-1',
        'pan-1',
        expect.objectContaining({
          editedPrompt: 'Scene: sunlit rooftop',
          usePreviousPanel: true,
        }),
      ),
    );

    // Sinh nhiều khung một lượt
    fireEvent.click(screen.getByTestId('ai-batch-toggle-btn'));
    expect(screen.getByTestId('ai-batch-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ai-batch-submit-btn'));

    await waitFor(() =>
      expect(batchSpy).toHaveBeenCalledWith(
        'ser-1',
        expect.objectContaining({ panelIds: ['pan-1', 'pan-2', 'pan-3'] }),
      ),
    );
    expect(await screen.findByTestId('ai-batch-results')).toHaveTextContent(
      'Panel chưa có bản vẽ bước trước',
    );
  });

  it('displays server 429 quota error cleanly without crashing', async () => {
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([]);
    vi.spyOn(aiImageDraftsService, 'createDraft').mockRejectedValue(
      new AiImageApiError('Hết hạn mức ảnh ngày của Studio.', 'QUOTA_EXCEEDED', 429),
    );

    render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        aiImageLevel='DraftPerStep'
        currentStageTool='TextToImage'
        manualVersions={[]}
        onReload={onReload}
      />,
    );

    fireEvent.click(screen.getByTestId('ai-generate-draft-btn'));
    expect(await screen.findByTestId('ai-drafts-error')).toHaveTextContent(
      'Hết hạn mức ảnh ngày của Studio.',
    );
  });

  it('records pending download on Tải PNG gốc, shows 409 error, and renders Dựa trên AI / từng tải AI badges (TASK-425.39)', async () => {
    vi.spyOn(aiImageDraftsService, 'listPanelDrafts').mockResolvedValue([
      makeDraft({
        id: 'd-1',
        purpose: 'Draft',
        status: 'Ready',
        createdAt: '2026-12-03T10:00:00Z',
      }),
      makeDraft({
        id: 'd-2',
        purpose: 'Draft',
        status: 'Ready',
        createdAt: '2026-12-03T10:05:00Z',
      }),
    ]);
    vi.spyOn(aiImageDraftsService, 'downloadDraftImage')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new AiImageApiError(
          'Bản đã duyệt của bước trước đã đổi sau khi sinh nháp. Sinh lại từ bản mới.',
          'CONFLICT',
          409,
        ),
      );

    render(
      <AiImageDraftsSection
        seriesId='ser-1'
        chapterId='ch-1'
        panelId='pan-1'
        currentStageId='stg-pencil'
        aiImageLevel='DraftPerStep'
        currentStageTool='LineArt'
        manualVersions={[
          makeManualVersion({
            id: 'art-based',
            versionNumber: 3,
            aiDownloadDraftIds: ['d-1'],
            aiDownloadDeclined: false,
            hasAiLineage: true,
          }),
          makeManualVersion({
            id: 'art-declined',
            versionNumber: 2,
            aiDownloadDraftIds: ['d-2'],
            aiDownloadDeclined: true,
            hasAiLineage: false,
          }),
        ]}
        onReload={onReload}
      />,
    );

    expect(await screen.findByTestId('ai-draft-card-d-1')).toBeInTheDocument();
    expect(screen.getByTestId('manual-col-ai-badge-art-based')).toHaveTextContent('Dựa trên AI #1');
    expect(screen.getByTestId('manual-col-ai-declined-badge-art-declined')).toHaveTextContent(
      'từng tải AI #2',
    );

    // Tải PNG gốc thành công -> lưu pending download
    fireEvent.click(screen.getByTestId('draft-download-d-1'));
    await waitFor(() =>
      expect(
        getPendingAiDownloads({ pageId: 'pg-1', stageId: 'stg-pencil', panelId: 'pan-1' }),
      ).toHaveLength(1),
    );

    // Tải PNG gốc trả 409 -> hiện thông báo lỗi
    fireEvent.click(screen.getByTestId('draft-download-d-2'));
    expect(await screen.findByTestId('ai-drafts-error')).toHaveTextContent(
      'Bản đã duyệt của bước trước đã đổi',
    );
  });
});
