import { describe, it, expect } from 'vitest';
import type { ProvenanceNode, ProvenanceReportResponse } from '@/services/aiAgents.service';
import {
  aiImageDraftsOf,
  canRestorePage,
  canViewProvenanceReport,
  detail,
  eventTone,
  isAiImageDraft,
  revisionEvidenceLevel,
  revisionOrigin,
  revisionsOf,
  shortHash,
  traceAiImageDraft,
  traceRevision,
} from './provenanceRules';

const node = (
  over: Partial<ProvenanceNode> & Pick<ProvenanceNode, 'nodeType' | 'id'>,
): ProvenanceNode => ({
  timestamp: '2026-10-17T03:00:00Z',
  summary: over.id,
  details: {},
  ...over,
});

/** Chuỗi BR-10: Run → Step → Suggestion → Decision → Revision v2 (AI) → Snapshot; v3 khôi phục từ v1 (người). */
const report: ProvenanceReportResponse = {
  chapterId: 'c1',
  generatedAtUtc: '2026-10-17T04:00:00Z',
  stats: {
    totalRuns: 1,
    totalSteps: 1,
    totalSuggestions: 1,
    acceptedSuggestions: 1,
    rejectedSuggestions: 0,
    pendingSuggestions: 0,
    modifiedByHumanDecisions: 0,
    totalRevisions: 3,
    aiOriginatedRevisions: 1,
    manualRevisions: 2,
    totalSnapshots: 1,
    totalPromptTokens: 100,
    totalCompletionTokens: 50,
  },
  nodes: [
    node({ nodeType: 'Run', id: 'run', details: { requestedBy: 'Brian Writer' } }),
    node({
      nodeType: 'Step',
      id: 'step',
      details: { agent: 'Writer', model: 'gemini-2.5', promptRef: 'Prompts/writer.md@v3' },
    }),
    node({ nodeType: 'Suggestion', id: 'sug' }),
    node({
      nodeType: 'Decision',
      id: 'dec',
      details: { decidedBy: 'Emma Editor', modificationLevel: 'None' },
    }),
    node({
      nodeType: 'Revision',
      id: 'v1',
      timestamp: '2026-10-17T01:00:00Z',
      details: { origin: 'Human' },
    }),
    node({
      nodeType: 'Revision',
      id: 'v2',
      timestamp: '2026-10-17T02:00:00Z',
      details: { origin: 'AI' },
    }),
    node({
      nodeType: 'Revision',
      id: 'v3',
      timestamp: '2026-10-17T03:30:00Z',
      details: { origin: 'Human' },
    }),
    node({ nodeType: 'Snapshot', id: 'snap', summary: 'Bản duyệt #1' }),
  ],
  edges: [
    { fromId: 'run', toId: 'step', relationship: 'produced' },
    { fromId: 'step', toId: 'sug', relationship: 'produced' },
    { fromId: 'sug', toId: 'dec', relationship: 'decided' },
    { fromId: 'dec', toId: 'v2', relationship: 'created' },
    { fromId: 'sug', toId: 'v2', relationship: 'originatedFrom' },
    { fromId: 'v1', toId: 'v2', relationship: 'previousVersion' },
    { fromId: 'v2', toId: 'snap', relationship: 'includedIn' },
    { fromId: 'v1', toId: 'v3', relationship: 'restoredFrom' },
  ],
  timeline: [],
};

describe('canViewProvenanceReport (UC-19)', () => {
  it('Producer, Editor, Writer và Publisher xem được, không phân biệt hoa thường (F-19, DS-04a bước 5)', () => {
    expect(canViewProvenanceReport('Producer')).toBe(true);
    expect(canViewProvenanceReport('EDITOR')).toBe(true);
    expect(canViewProvenanceReport('Writer')).toBe(true);
    expect(canViewProvenanceReport('Publisher')).toBe(true);
    expect(canViewProvenanceReport('PUBLISHER')).toBe(true);
  });

  it('role khác và chưa rõ role thì ẩn tab (BE trả 403)', () => {
    for (const role of ['ARTIST', 'Letterer', null, undefined])
      expect(canViewProvenanceReport(role)).toBe(false);
  });
});

describe('traceRevision (BR-10)', () => {
  it('truy revision AI về agent, model, prompt, người chạy, người duyệt và bản duyệt chứa nó', () => {
    const t = traceRevision(report, 'v2')!;

    expect(t.origin).toBe('AI');
    expect(t.suggestion?.id).toBe('sug');
    expect(t.step?.id).toBe('step');
    expect(t.run?.id).toBe('run');
    expect(t.decision?.id).toBe('dec');
    expect(t.previousVersion?.id).toBe('v1');
    expect(detail(t.step, 'promptRef')).toBe('Prompts/writer.md@v3');
    expect(detail(t.decision, 'decidedBy')).toBe('Emma Editor');
    expect(t.snapshots.map((s) => s.summary)).toEqual(['Bản duyệt #1']);
  });

  it('revision khôi phục chỉ ra bản gốc, không có chuỗi AI', () => {
    const t = traceRevision(report, 'v3')!;

    expect(t.origin).toBe('Human');
    expect(t.restoredFrom?.id).toBe('v1');
    expect(t.suggestion).toBeUndefined();
    expect(t.snapshots).toEqual([]);
  });

  it('id không phải revision thì trả null', () => {
    expect(traceRevision(report, 'sug')).toBeNull();
    expect(traceRevision(report, 'missing')).toBeNull();
  });
});

describe('tiện ích hiển thị', () => {
  it('revisionsOf: chỉ revision, mới nhất trước', () => {
    expect(revisionsOf(report).map((r) => r.id)).toEqual(['v3', 'v2', 'v1']);
  });

  it('detail đọc được cả PascalCase lẫn camelCase', () => {
    const n = node({ nodeType: 'Step', id: 's', details: { PromptRef: 'P@v1', model: 'm' } });
    expect(detail(n, 'promptRef')).toBe('P@v1');
    expect(detail(n, 'Model')).toBe('m');
    expect(detail(undefined, 'x')).toBeUndefined();
  });

  it('revisionOrigin trả đủ AI | Human | NoAiDetected | Unassessed và fallback cho Artwork', () => {
    expect(
      revisionOrigin(
        node({ nodeType: 'Revision', id: 'r', details: { sourceSuggestionId: 'sug' } }),
      ),
    ).toBe('AI');
    expect(
      revisionOrigin(node({ nodeType: 'Revision', id: 'r', details: { origin: 'NoAiDetected' } })),
    ).toBe('NoAiDetected');
    expect(
      revisionOrigin(node({ nodeType: 'Revision', id: 'r', details: { origin: 'Unassessed' } })),
    ).toBe('Unassessed');
    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'r',
          details: { kind: 'Artwork', production: { aiSource: 'AiBackground' } },
        }),
      ),
    ).toBe('AI');
    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'r',
          details: { kind: 'Artwork', production: { aiSource: 'NoAiDetected' } },
        }),
      ),
    ).toBe('NoAiDetected');
    expect(
      revisionOrigin(node({ nodeType: 'Revision', id: 'r', details: { kind: 'Artwork' } })),
    ).toBe('Unassessed');
    expect(revisionOrigin(node({ nodeType: 'Revision', id: 'r', details: null }))).toBe('Human');
  });

  it('eventTone tách AI, người, lỗi, duyệt', () => {
    expect(eventTone('StepCompleted')).toBe('ai');
    expect(eventTone('DecisionMade')).toBe('human');
    expect(eventTone('ArtworkUploaded')).toBe('human');
    expect(eventTone('LetteringChanged')).toBe('human');
    expect(eventTone('WorkSubmitted')).toBe('human');
    expect(eventTone('ReviewDecided')).toBe('approval');
    expect(eventTone('RunFailed')).toBe('error');
    expect(eventTone('SnapshotCreated')).toBe('approval');
  });

  it('shortHash rút gọn chuỗi dài, giữ chuỗi ngắn', () => {
    expect(shortHash('abcdef0123456789', 6)).toBe('abcdef…');
    expect(shortHash('abc')).toBe('abc');
    expect(shortHash(null)).toBe('—');
  });
});

describe('canRestorePage (CF4 4.3, US-12)', () => {
  it('chỉ Producer và Artist khôi phục canvas trang', () => {
    expect(canRestorePage('Producer')).toBe(true);
    expect(canRestorePage('ARTIST')).toBe(true);
    expect(canRestorePage('Writer')).toBe(false);
    expect(canRestorePage('Editor')).toBe(false);
    expect(canRestorePage('Publisher')).toBe(false);
    expect(canRestorePage(null)).toBe(false);
  });
});

describe('AI image drafts & artwork provenance (TASK-432 / TASK-431)', () => {
  const aiImageReport: ProvenanceReportResponse = {
    ...report,
    stats: {
      ...report.stats,
      aiImageDrafts: 2,
      usedAiImageDrafts: 1,
      aiArtworkVersions: 2,
    },
    nodes: [
      node({
        nodeType: 'Revision',
        id: 'art-base',
        timestamp: '2026-10-17T01:00:00Z',
        summary: 'v1 [Artwork] Pencil — Trang 1',
        details: { kind: 'Artwork', origin: 'Human', versionNumber: 1 },
      }),
      node({
        nodeType: 'Suggestion',
        id: 'draft-1',
        timestamp: '2026-10-17T02:00:00Z',
        summary: 'Nháp ảnh AI #1 (TextToImage)',
        details: {
          kind: 'AiImage',
          tool: 'TextToImage',
          provider: 'Gemini',
          model: 'imagen-3',
          seed: 101,
          prompt: 'Neo Tokyo alley in rain',
          requestedBy: 'Artist Minh',
          status: 'Discarded',
        },
      }),
      node({
        nodeType: 'Suggestion',
        id: 'draft-2',
        timestamp: '2026-10-17T02:30:00Z',
        summary: 'Nháp ảnh AI #2 (FlatColor)',
        details: {
          kind: 'AiImage',
          tool: 'FlatColor',
          provider: 'Gemini',
          model: 'imagen-3',
          seed: 202,
          prompt: 'Neo Tokyo alley neon flat color',
          requestedBy: 'Artist Minh',
          decidedBy: 'Artist Minh',
          status: 'Used',
        },
      }),
      node({
        nodeType: 'Revision',
        id: 'art-ai',
        timestamp: '2026-10-17T03:00:00Z',
        summary: 'v2 [Artwork] FlatColor — Trang 1',
        details: {
          kind: 'Artwork',
          origin: 'AI',
          versionNumber: 2,
          production: { aiSource: 'AiDraft', sourceAiImageDraftId: 'draft-2' },
        },
      }),
      node({
        nodeType: 'Revision',
        id: 'art-dl',
        timestamp: '2026-10-17T03:30:00Z',
        summary: 'v3 [Artwork] Ink — Trang 1',
        details: {
          kind: 'Artwork',
          origin: 'Human',
          versionNumber: 3,
          production: {
            aiSource: 'AiDownload',
            aiMarkClearedBy: 'Emma Editor',
            aiMarkClearedAt: '2026-10-17T04:00:00Z',
            aiBackgroundKept: true,
          },
        },
      }),
    ],
    edges: [
      { fromId: 'draft-1', toId: 'draft-2', relationship: 'dependsOn' },
      { fromId: 'art-base', toId: 'draft-2', relationship: 'basedOn' },
      { fromId: 'draft-2', toId: 'art-ai', relationship: 'originatedFrom' },
      { fromId: 'draft-1', toId: 'art-dl', relationship: 'aiDownload' },
    ],
  };

  it('nhận diện nháp ảnh AI (details.kind=AiImage) và sắp xếp mới nhất trước', () => {
    expect(aiImageDraftsOf(aiImageReport).map((n) => n.id)).toEqual(['draft-2', 'draft-1']);
    expect(isAiImageDraft(aiImageReport.nodes[1])).toBe(true);
    expect(isAiImageDraft(aiImageReport.nodes[0])).toBe(false);
  });

  it('traceRevision trả nháp nguồn, chuỗi dependsOn và artwork đầu vào basedOn', () => {
    const tr = traceRevision(aiImageReport, 'art-ai')!;
    expect(tr.origin).toBe('AI');
    expect(tr.suggestion?.id).toBe('draft-2');
    expect(tr.parentDrafts.map((d) => d.id)).toEqual(['draft-1']);
    expect(tr.draftInputs.map((n) => n.id)).toEqual(['art-base']);
    expect(tr.aiDownloadedDrafts).toEqual([]);
  });

  it('traceRevision trả cạnh aiDownload cho artwork tải lên sau Tải PNG gốc', () => {
    const tr = traceRevision(aiImageReport, 'art-dl')!;
    expect(tr.origin).toBe('Human');
    expect(tr.suggestion).toBeUndefined();
    expect(tr.aiDownloadedDrafts.map((d) => d.id)).toEqual(['draft-1']);
  });

  it('traceAiImageDraft truy ngược parentDrafts, draftInputs và artwork liên kết', () => {
    const dt = traceAiImageDraft(aiImageReport, 'draft-2')!;
    expect(dt.parentDrafts.map((d) => d.id)).toEqual(['draft-1']);
    expect(dt.draftInputs.map((n) => n.id)).toEqual(['art-base']);
    expect(dt.usedByRevisions.map((r) => r.id)).toEqual(['art-ai']);
    expect(traceAiImageDraft(aiImageReport, 'art-ai')).toBeNull();
  });
});

describe('TASK-522: AiCandidate, tương thích ngược AiDownload và evidenceLevel', () => {
  it('revisionOrigin trả về AiCandidate khi origin="AiCandidate" hoặc production.isAiCandidate=true', () => {
    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'cand-1',
          details: {
            kind: 'Artwork',
            origin: 'AiCandidate',
            production: { aiSource: 'AiDownload', isAiCandidate: true },
          },
        }),
      ),
    ).toBe('AiCandidate');

    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'cand-2',
          details: {
            kind: 'Artwork',
            origin: 'AiCandidate',
            sourceSuggestionId: 'sug-unexpected',
          },
        }),
      ),
    ).toBe('AiCandidate');

    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'cand-3',
          details: {
            kind: 'Artwork',
            production: { aiSource: 'AiDownload', isAiCandidate: true },
          },
        }),
      ),
    ).toBe('AiCandidate');
  });

  it('tương thích ngược: dữ liệu cũ không có origin nhưng có aiSource="AiDownload" vẫn giữ suy diễn AI', () => {
    expect(
      revisionOrigin(
        node({
          nodeType: 'Revision',
          id: 'legacy-dl',
          details: {
            kind: 'Artwork',
            production: { aiSource: 'AiDownload' },
          },
        }),
      ),
    ).toBe('AI');
  });

  it('revisionEvidenceLevel đọc System | SelfDeclared | EditorApproved và trả null khi thiếu hoặc không hợp lệ', () => {
    expect(
      revisionEvidenceLevel(
        node({ nodeType: 'Revision', id: 'r1', details: { evidenceLevel: 'System' } }),
      ),
    ).toBe('System');
    expect(
      revisionEvidenceLevel(
        node({ nodeType: 'Revision', id: 'r2', details: { EvidenceLevel: 'SelfDeclared' } }),
      ),
    ).toBe('SelfDeclared');
    expect(
      revisionEvidenceLevel(
        node({
          nodeType: 'Revision',
          id: 'r3',
          details: { production: { evidenceLevel: 'EditorApproved' } },
        }),
      ),
    ).toBe('EditorApproved');
    expect(revisionEvidenceLevel(node({ nodeType: 'Revision', id: 'r4', details: {} }))).toBeNull();
    expect(
      revisionEvidenceLevel(
        node({ nodeType: 'Revision', id: 'r5', details: { evidenceLevel: 'UnknownValue' } }),
      ),
    ).toBeNull();
    expect(revisionEvidenceLevel(undefined)).toBeNull();
  });

  it('traceRevision giữ nguyên origin AiCandidate và nối danh sách nháp aiDownload', () => {
    const candidateReport: ProvenanceReportResponse = {
      ...report,
      stats: { ...report.stats, aiCandidateArtworkVersions: 1 },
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
            production: { aiSource: 'AiDownload', isAiCandidate: true },
          },
        }),
      ],
      edges: [{ fromId: 'draft-dl', toId: 'art-cand', relationship: 'aiDownload' }],
    };

    const tr = traceRevision(candidateReport, 'art-cand')!;
    expect(tr.origin).toBe('AiCandidate');
    expect(tr.aiDownloadedDrafts.map((d) => d.id)).toEqual(['draft-dl']);
  });
});
