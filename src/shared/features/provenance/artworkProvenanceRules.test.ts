import { describe, expect, it } from 'vitest';
import type { ProvenanceNode, ProvenanceReportResponse } from '@/services/aiAgents.service';
import { buildArtworkProvenanceRows } from './artworkProvenanceRules';

const node = (
  over: Partial<ProvenanceNode> & Pick<ProvenanceNode, 'nodeType' | 'id'>,
): ProvenanceNode => ({
  timestamp: '2026-12-10T08:00:00Z',
  summary: over.id,
  details: {},
  ...over,
});

const baseStats = {
  totalRuns: 0,
  totalSteps: 0,
  totalSuggestions: 0,
  acceptedSuggestions: 0,
  rejectedSuggestions: 0,
  pendingSuggestions: 0,
  modifiedByHumanDecisions: 0,
  totalRevisions: 0,
  aiOriginatedRevisions: 0,
  manualRevisions: 0,
  totalSnapshots: 0,
  totalPromptTokens: 0,
  totalCompletionTokens: 0,
};

describe('buildArtworkProvenanceRows', () => {
  it('chỉ lấy Artwork isSelected=true, sắp theo trang rồi stageOrder (fallback Pencil -> Ink -> Color -> alphabet)', () => {
    const report: ProvenanceReportResponse = {
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T12:00:00Z',
      stats: baseStats,
      nodes: [
        node({
          nodeType: 'Revision',
          id: 'ignored-unselected',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            production: { pageNumber: 1, stage: 'Pencil', isSelected: false },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'ignored-script',
          details: {
            kind: 'Script',
            origin: 'Human',
            production: { pageNumber: 1, stage: 'Script', isSelected: true },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p2-color',
          details: {
            kind: 'Artwork',
            origin: 'NoAiDetected',
            production: {
              pageNumber: 2,
              stage: 'Color',
              aiSource: 'NoAiDetected',
              isSelected: true,
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p1-color',
          details: {
            kind: 'Artwork',
            origin: 'AI',
            production: {
              pageNumber: 1,
              stage: 'Color',
              stageOrder: 30,
              aiSource: 'AiDraft',
              isSelected: true,
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p1-ink',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            production: {
              pageNumber: 1,
              stage: 'Ink',
              stageOrder: 20,
              aiSource: 'Unassessed',
              isSelected: true,
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p1-pencil',
          details: {
            kind: 'Artwork',
            origin: 'AI',
            production: {
              pageNumber: 1,
              stage: 'Pencil',
              stageOrder: 10,
              aiSource: 'AiBackground',
              isSelected: true,
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p2-zeta',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            production: { pageNumber: 2, stage: 'Zeta', isSelected: true },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p2-alpha',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            production: { pageNumber: 2, stage: 'Alpha', isSelected: true },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p2-ink',
          details: {
            kind: 'Artwork',
            origin: 'NoAiDetected',
            production: { pageNumber: 2, stage: 'Ink', isSelected: true },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'p2-pencil',
          details: {
            kind: 'Artwork',
            origin: 'NoAiDetected',
            production: { pageNumber: 2, stage: 'Pencil', isSelected: true },
          },
        }),
      ],
      edges: [],
      timeline: [],
    };

    const rows = buildArtworkProvenanceRows(report);
    expect(rows.map((r) => r.revisionId)).toEqual([
      'p1-pencil',
      'p1-ink',
      'p1-color',
      'p2-pencil',
      'p2-ink',
      'p2-color',
      'p2-alpha',
      'p2-zeta',
    ]);
  });

  it('lấy model & đầu vào qua traceRevision/traceAiImageDraft, và ghép người quyết định từ node Review mới nhất', () => {
    const report: ProvenanceReportResponse = {
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T12:00:00Z',
      stats: baseStats,
      nodes: [
        node({
          nodeType: 'Revision',
          id: 'base-page',
          summary: 'Pencil v1 (Trang 1)',
          details: { kind: 'Artwork', origin: 'NoAiDetected', production: { isSelected: false } },
        }),
        node({
          nodeType: 'Suggestion',
          id: 'draft-patch',
          summary: 'Nháp vá khung #3',
          details: {
            kind: 'AiImage',
            draftKind: 'Patch',
            patchPanelNumber: 3,
            provider: 'Gemini',
            model: 'imagen-3',
            decidedBy: 'Artist Used Draft',
          },
        }),
        node({
          nodeType: 'Decision',
          id: 'script-decision',
          details: { decidedBy: 'Wrong Decision Node' },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-patch',
          timestamp: '2026-12-10T09:00:00Z',
          details: {
            kind: 'Artwork',
            origin: 'AI',
            production: {
              stage: 'Color',
              pageNumber: 1,
              panelNumber: 3,
              patchPanelNumber: 3,
              isSelected: true,
              aiSource: 'AiDraft',
              sourceAiImageDraftId: 'draft-patch',
              inputFreshness: 'Outdated',
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-auto',
          timestamp: '2026-12-10T08:30:00Z',
          details: {
            kind: 'Artwork',
            origin: 'NoAiDetected',
            production: {
              stage: 'Ink',
              pageNumber: 1,
              panelNumber: null,
              isSelected: true,
              aiSource: 'NoAiDetected',
              inputFreshness: 'Current',
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-nodec',
          timestamp: '2026-12-10T07:00:00Z',
          details: {
            kind: 'Artwork',
            origin: 'Unassessed',
            production: {
              stage: 'Pencil',
              pageNumber: 1,
              panelNumber: null,
              isSelected: true,
              aiSource: 'Unassessed',
              inputFreshness: null,
            },
          },
        }),
        // Review cũ bị trả về
        node({
          nodeType: 'Revision',
          id: 'rev-old',
          details: {
            kind: 'Review',
            createdBy: 'Old Editor',
            production: {
              status: 'Rejected',
              decidedAt: '2026-12-10T10:00:00Z',
              decidedByUserId: 'ed-1',
              submittedByUserId: 'artist-1',
              artworkReferenceIds: ['art-patch'],
            },
          },
        }),
        // Review mới nhất được duyệt
        node({
          nodeType: 'Revision',
          id: 'rev-latest',
          details: {
            kind: 'Review',
            createdBy: 'Emma Editor',
            production: {
              status: 'Approved',
              decidedAt: '2026-12-10T11:00:00Z',
              decidedByUserId: 'ed-2',
              submittedByUserId: 'artist-1',
              artworkReferenceIds: ['art-patch'],
            },
          },
        }),
        // Review tự duyệt (decidedByUserId === submittedByUserId)
        node({
          nodeType: 'Revision',
          id: 'rev-auto',
          details: {
            kind: 'Review',
            createdBy: 'Artist Self',
            production: {
              status: 'Approved',
              decidedAt: '2026-12-10T08:45:00Z',
              decidedByUserId: 'artist-1',
              submittedByUserId: 'ARTIST-1',
              artworkReferenceIds: ['art-auto'],
            },
          },
        }),
        // Review chưa quyết định (status không phải Approved/Rejected) -> bị bỏ qua
        node({
          nodeType: 'Revision',
          id: 'rev-pending',
          details: {
            kind: 'Review',
            createdBy: 'Pending Reviewer',
            production: {
              status: 'Pending',
              decidedAt: '2026-12-10T12:00:00Z',
              artworkReferenceIds: ['art-nodec'],
            },
          },
        }),
      ],
      edges: [
        { fromId: 'script-decision', toId: 'art-nodec', relationship: 'created' },
        { fromId: 'base-page', toId: 'draft-patch', relationship: 'basedOn' },
        { fromId: 'draft-patch', toId: 'art-patch', relationship: 'originatedFrom' },
      ],
      timeline: [],
    };

    const rows = buildArtworkProvenanceRows(report);
    const byId = new Map(rows.map((r) => [r.revisionId, r]));

    // Thiếu Review hợp lệ -> decision = null (bỏ qua Decision node), dùng timestamp của Artwork
    const nodec = byId.get('art-nodec')!;
    expect(nodec.model).toBeNull();
    expect(nodec.inputs).toEqual([]);
    expect(nodec.decision).toBeNull();
    expect(nodec.timestamp).toBe('2026-12-10T07:00:00Z');
    expect(nodec.origin).toBe('Unassessed');

    // Tự động duyệt -> autoApproved = true, không lấy tên người nộp
    const auto = byId.get('art-auto')!;
    expect(auto.decision).toEqual({
      status: 'Approved',
      autoApproved: true,
      decidedBy: null,
      decidedAt: '2026-12-10T08:45:00Z',
    });
    expect(auto.timestamp).toBe('2026-12-10T08:45:00Z');

    // Nháp vá -> lấy model, inputs, patchPanelNumber, draftKind, inputFreshness, và Review mới nhất
    const patch = byId.get('art-patch')!;
    expect(patch.draftKind).toBe('Patch');
    expect(patch.patchPanelNumber).toBe(3);
    expect(patch.model).toBe('Gemini • imagen-3');
    expect(patch.inputs).toEqual([
      {
        id: 'base-page',
        label: 'Pencil v1 (Trang 1)',
        title: 'Pencil v1 (Trang 1)',
        stage: null,
        versionNumber: null,
        panelNumber: null,
      },
    ]);
    expect(patch.inputFreshness).toBe('Outdated');
    expect(patch.decision).toEqual({
      status: 'Approved',
      autoApproved: false,
      decidedBy: 'Emma Editor',
      decidedAt: '2026-12-10T11:00:00Z',
    });
    expect(patch.timestamp).toBe('2026-12-10T11:00:00Z');
  });

  it('nhận diện nháp cả trang (draftKind=Page) và nguồn AiBackground', () => {
    const report: ProvenanceReportResponse = {
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T12:00:00Z',
      stats: baseStats,
      nodes: [
        node({
          nodeType: 'Suggestion',
          id: 'draft-page',
          details: { kind: 'AiImage', draftKind: 'Page', provider: 'OpenAI', model: 'gpt-image-1' },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-page',
          details: {
            kind: 'Artwork',
            origin: 'AI',
            production: {
              pageNumber: 3,
              panelNumber: null,
              stage: 'Color',
              isSelected: true,
              aiSource: 'AiBackground',
              sourceAiImageDraftId: 'draft-page',
            },
          },
        }),
      ],
      edges: [{ fromId: 'draft-page', toId: 'art-page', relationship: 'originatedFrom' }],
      timeline: [],
    };

    const [row] = buildArtworkProvenanceRows(report);
    expect(row.draftKind).toBe('Page');
    expect(row.aiSource).toBe('AiBackground');
    expect(row.origin).toBe('AI');
    expect(row.model).toBe('OpenAI • gpt-image-1');
  });

  it('TASK-456.26 LỖI 5: nhãn đầu vào ngắn gọn kèm title đầy đủ, và ẩn model khi origin không phải AI', () => {
    const fullSummary =
      'v1 [Artwork] Artwork Pencil — Trang 1: ai-draft-707cd5cf4c97... (dùng nguyên nháp ảnh AI)';
    const panelSummary = 'v2 [Artwork] Artwork Pencil — Trang 1 Khung 3: panel3.png';
    const fallbackSummary = 'Nguồn tự do không có stage/version';

    const report: ProvenanceReportResponse = {
      chapterId: 'c1',
      generatedAtUtc: '2026-12-10T12:00:00Z',
      stats: baseStats,
      nodes: [
        node({
          nodeType: 'Revision',
          id: 'inp-page',
          summary: fullSummary,
          details: {
            kind: 'Artwork',
            versionNumber: 1,
            production: { stage: 'Pencil', pageNumber: 1, panelNumber: null, isSelected: false },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'inp-panel',
          summary: panelSummary,
          details: {
            kind: 'Artwork',
            versionNumber: 2,
            production: { stage: 'Pencil', pageNumber: 1, panelNumber: 3, isSelected: false },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'inp-fallback',
          summary: fallbackSummary,
          details: { kind: 'Artwork', production: { isSelected: false } },
        }),
        node({
          nodeType: 'Suggestion',
          id: 'draft-ai',
          details: { kind: 'AiImage', draftKind: 'Page', provider: 'Gemini', model: 'imagen-3' },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-ai',
          details: {
            kind: 'Artwork',
            origin: 'AI',
            production: {
              pageNumber: 1,
              stage: 'Ink',
              isSelected: true,
              aiSource: 'AiDraft',
              sourceAiImageDraftId: 'draft-ai',
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-noai-download',
          details: {
            kind: 'Artwork',
            origin: 'NoAiDetected',
            production: {
              pageNumber: 2,
              stage: 'Ink',
              isSelected: true,
              aiSource: 'NoAiDetected',
            },
          },
        }),
      ],
      edges: [
        { fromId: 'inp-page', toId: 'draft-ai', relationship: 'basedOn' },
        { fromId: 'inp-panel', toId: 'draft-ai', relationship: 'basedOn' },
        { fromId: 'inp-fallback', toId: 'draft-ai', relationship: 'basedOn' },
        { fromId: 'draft-ai', toId: 'art-ai', relationship: 'originatedFrom' },
        { fromId: 'draft-ai', toId: 'art-noai-download', relationship: 'aiDownload' },
      ],
      timeline: [],
    };

    const byId = new Map(buildArtworkProvenanceRows(report).map((r) => [r.revisionId, r]));
    const aiRow = byId.get('art-ai')!;
    expect(aiRow.model).toBe('Gemini • imagen-3');
    expect(aiRow.inputs).toEqual([
      {
        id: 'inp-page',
        label: 'Pencil v1',
        title: fullSummary,
        stage: 'Pencil',
        versionNumber: 1,
        panelNumber: null,
      },
      {
        id: 'inp-panel',
        label: 'Pencil v2',
        title: panelSummary,
        stage: 'Pencil',
        versionNumber: 2,
        panelNumber: 3,
      },
      {
        id: 'inp-fallback',
        label: fallbackSummary,
        title: fallbackSummary,
        stage: null,
        versionNumber: null,
        panelNumber: null,
      },
    ]);

    const noAiRow = byId.get('art-noai-download')!;
    expect(noAiRow.origin).toBe('NoAiDetected');
    expect(noAiRow.model).toBeNull();
  });

  it('TASK-522: AiCandidate đánh dấu isAiCandidate=true, không lấy model từ nháp tải và giữ tương thích ngược cho dòng cũ', () => {
    const report: ProvenanceReportResponse = {
      chapterId: 'c1',
      generatedAtUtc: '2026-12-30T10:00:00Z',
      stats: baseStats,
      nodes: [
        node({
          nodeType: 'Suggestion',
          id: 'draft-dl',
          details: { kind: 'AiImage', provider: 'Gemini', model: 'imagen-3' },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-cand',
          details: {
            kind: 'Artwork',
            origin: 'AiCandidate',
            evidenceLevel: 'System',
            production: {
              pageNumber: 1,
              stage: 'Ink',
              isSelected: true,
              aiSource: 'AiDownload',
              isAiCandidate: true,
            },
          },
        }),
        node({
          nodeType: 'Revision',
          id: 'art-legacy-dl',
          details: {
            kind: 'Artwork',
            production: {
              pageNumber: 2,
              stage: 'Ink',
              isSelected: true,
              aiSource: 'AiDownload',
            },
          },
        }),
      ],
      edges: [{ fromId: 'draft-dl', toId: 'art-cand', relationship: 'aiDownload' }],
      timeline: [],
    };

    const byId = new Map(buildArtworkProvenanceRows(report).map((r) => [r.revisionId, r]));
    const candRow = byId.get('art-cand')!;
    expect(candRow.origin).toBe('AiCandidate');
    expect(candRow.isAiCandidate).toBe(true);
    expect(candRow.aiSource).toBe('AiDownload');
    expect(candRow.model).toBeNull();

    const legacyRow = byId.get('art-legacy-dl')!;
    expect(legacyRow.origin).toBe('AI');
    expect(legacyRow.isAiCandidate).toBe(false);
    expect(legacyRow.aiSource).toBe('AiDownload');
  });
});
