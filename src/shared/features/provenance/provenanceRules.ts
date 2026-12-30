import type {
  ProvenanceEdge,
  ProvenanceEvidenceLevel,
  ProvenanceEventType,
  ProvenanceNode,
  ProvenanceReportResponse,
} from '@/services/aiAgents.service';
import { normalizeRole } from '@/shared/features/collaboration/collaborationRules';
import { translate } from '@/lib/i18n';

/**
 * Hàm thuần cho màn Lịch sử & Provenance (CF4). Chỉ là UX: Backend vẫn kiểm quyền thật
 * (Provenance Report: Producer/Editor/Writer/Publisher; snapshot và lịch sử AI: mọi thành viên Workspace).
 */

/** UC-19 / F-19: Producer, Editor, Writer và Publisher xem Provenance Report (chỉ đọc). Role khác BE trả 403 nên ẩn tab. */
export const canViewProvenanceReport = (role?: string | null): boolean => {
  const r = normalizeRole(role);
  return r === 'PRODUCER' || r === 'EDITOR' || r === 'WRITER' || r === 'PUBLISHER';
};

export type ProvenanceTab = 'snapshots' | 'provenance' | 'runs' | 'pages';

/** Các tab người xem được mở; Provenance Report chỉ dành cho vai trò được phép (UC-19). */
export const provenanceTabsFor = (viewerRole?: string | null): ProvenanceTab[] =>
  canViewProvenanceReport(viewerRole)
    ? ['provenance', 'snapshots', 'runs', 'pages']
    : ['snapshots', 'runs', 'pages'];

/** CF4 4.3 / US-12: chỉ Producer/Artist khôi phục canvas trang về bản cũ; mọi thành viên xem lịch sử. */
export const canRestorePage = (role?: string | null): boolean => {
  const r = normalizeRole(role);
  return r === 'PRODUCER' || r === 'ARTIST';
};

export const EVENT_LABEL: Record<ProvenanceEventType, string> = {
  get RunStarted() {
    return translate('features.provenance.events.RunStarted');
  },
  get RunCompleted() {
    return translate('features.provenance.events.RunCompleted');
  },
  get RunFailed() {
    return translate('features.provenance.events.RunFailed');
  },
  get StepCompleted() {
    return translate('features.provenance.events.StepCompleted');
  },
  get SuggestionCreated() {
    return translate('features.provenance.events.SuggestionCreated');
  },
  get DecisionMade() {
    return translate('features.provenance.events.DecisionMade');
  },
  get RevisionCreated() {
    return translate('features.provenance.events.RevisionCreated');
  },
  get SnapshotCreated() {
    return translate('features.provenance.events.SnapshotCreated');
  },
  get ArtworkUploaded() {
    return translate('features.provenance.events.ArtworkUploaded');
  },
  get LetteringChanged() {
    return translate('features.provenance.events.LetteringChanged');
  },
  get WorkSubmitted() {
    return translate('features.provenance.events.WorkSubmitted');
  },
  get ReviewDecided() {
    return translate('features.provenance.events.ReviewDecided');
  },
};

/** Nhóm màu: AI (tím), người (xanh lá), lỗi (đỏ), duyệt (cam). */
export const eventTone = (type: ProvenanceEventType): 'ai' | 'human' | 'error' | 'approval' => {
  if (type === 'RunFailed') return 'error';
  if (
    type === 'DecisionMade' ||
    type === 'RevisionCreated' ||
    type === 'ArtworkUploaded' ||
    type === 'LetteringChanged' ||
    type === 'WorkSubmitted'
  )
    return 'human';
  if (type === 'SnapshotCreated' || type === 'ReviewDecided') return 'approval';
  return 'ai';
};

export type RevisionOrigin = 'AI' | 'AiCandidate' | 'Human' | 'NoAiDetected' | 'Unassessed';

const AI_ARTWORK_SOURCES = new Set(['AiDraft', 'AiThumbnail', 'AiDownload', 'AiBackground']);
const VALID_EVIDENCE_LEVELS = new Set<ProvenanceEvidenceLevel>([
  'System',
  'SelfDeclared',
  'EditorApproved',
]);

const readRecordField = (obj: unknown, key: string): unknown => {
  if (!obj || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  if (key in rec) return rec[key];
  const alt =
    key[0] === key[0].toUpperCase()
      ? key[0].toLowerCase() + key.slice(1)
      : key[0].toUpperCase() + key.slice(1);
  return rec[alt];
};

/** Nguồn gốc revision: AI | AiCandidate | Human | NoAiDetected | Unassessed (không gộp ứng viên / chưa đối chiếu vào AI hay Human). */
export const revisionOrigin = (node: ProvenanceNode): RevisionOrigin => {
  const origin = detail(node, 'origin');
  if (
    origin === 'AI' ||
    origin === 'AiCandidate' ||
    origin === 'Human' ||
    origin === 'NoAiDetected' ||
    origin === 'Unassessed'
  ) {
    return origin;
  }
  if (detail(node, 'sourceSuggestionId')) return 'AI';
  if (String(detail(node, 'kind') ?? '') === 'Artwork') {
    const prod = detail(node, 'production');
    if (readRecordField(prod, 'isAiCandidate') === true) return 'AiCandidate';
    const aiSource = readRecordField(prod, 'aiSource');
    if (typeof aiSource === 'string') {
      if (AI_ARTWORK_SOURCES.has(aiSource)) return 'AI';
      if (aiSource === 'NoAiDetected' || aiSource === 'Unassessed') return aiSource;
    }
    return 'Unassessed';
  }
  return 'Human';
};

/** Đọc mức bằng chứng hợp lệ (System | SelfDeclared | EditorApproved) từ Revision; thiếu hoặc lạ thì trả null để ẩn gọn. */
export const revisionEvidenceLevel = (node?: ProvenanceNode): ProvenanceEvidenceLevel | null => {
  const top = detail(node, 'evidenceLevel');
  const raw =
    top !== undefined && top !== null
      ? top
      : readRecordField(detail(node, 'production'), 'evidenceLevel');
  return typeof raw === 'string' && VALID_EVIDENCE_LEVELS.has(raw as ProvenanceEvidenceLevel)
    ? (raw as ProvenanceEvidenceLevel)
    : null;
};

/** Đọc một trường trong details không phân biệt PascalCase/camelCase (BE trả object ẩn danh). */
export const detail = (node: ProvenanceNode | undefined, key: string): unknown => {
  const d = node?.details;
  if (!d) return undefined;
  if (key in d) return d[key];
  const alt =
    key[0] === key[0].toUpperCase()
      ? key[0].toLowerCase() + key.slice(1)
      : key[0].toUpperCase() + key.slice(1);
  return d[alt];
};

export interface RevisionTrace {
  revision: ProvenanceNode;
  origin: RevisionOrigin;
  suggestion?: ProvenanceNode;
  decision?: ProvenanceNode;
  step?: ProvenanceNode;
  run?: ProvenanceNode;
  previousVersion?: ProvenanceNode;
  /** Revision gốc nếu đây là bản khôi phục. */
  restoredFrom?: ProvenanceNode;
  /** Các bản duyệt chương có chứa revision này. */
  snapshots: ProvenanceNode[];
  /** TASK-431/432: nháp ảnh AI đã Tải PNG gốc dẫn tới artwork này (cạnh aiDownload). */
  aiDownloadedDrafts: ProvenanceNode[];
  /** TASK-431/432: chuỗi nháp ảnh AI cha qua cạnh dependsOn (sinh lại nhiều lần). */
  parentDrafts: ProvenanceNode[];
  /** TASK-431/432: artwork đầu vào / khung trước làm nền cho nháp ảnh AI (cạnh basedOn). */
  draftInputs: ProvenanceNode[];
}

export interface AiImageDraftTrace {
  draft: ProvenanceNode;
  parentDrafts: ProvenanceNode[];
  draftInputs: ProvenanceNode[];
  usedByRevisions: ProvenanceNode[];
  downloadedByRevisions: ProvenanceNode[];
}

/** Kiểm tra node có phải nháp ảnh AI (Suggestion với details.kind = 'AiImage') hay không. */
export const isAiImageDraft = (node?: ProvenanceNode): boolean =>
  node?.nodeType === 'Suggestion' && String(detail(node, 'kind') ?? '') === 'AiImage';

const incoming = (edges: ProvenanceEdge[], toId: string, rel: string) =>
  edges.filter((e) => e.toId === toId && e.relationship === rel).map((e) => e.fromId);
const outgoing = (edges: ProvenanceEdge[], fromId: string, rel: string) =>
  edges.filter((e) => e.fromId === fromId && e.relationship === rel).map((e) => e.toId);

const collectParentDrafts = (
  edges: ProvenanceEdge[],
  byId: Map<string, ProvenanceNode>,
  draftId: string,
): ProvenanceNode[] => {
  const chain: ProvenanceNode[] = [];
  const visited = new Set<string>([draftId]);
  let cur: string | undefined = draftId;
  while (cur) {
    const parentId = incoming(edges, cur, 'dependsOn')[0];
    if (!parentId || visited.has(parentId)) break;
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent || parent.nodeType !== 'Suggestion') break;
    chain.push(parent);
    cur = parentId;
  }
  return chain;
};

const collectDraftInputs = (
  edges: ProvenanceEdge[],
  byId: Map<string, ProvenanceNode>,
  draftId: string,
): ProvenanceNode[] =>
  incoming(edges, draftId, 'basedOn')
    .map((id) => byId.get(id))
    .filter((n): n is ProvenanceNode => n?.nodeType === 'Revision');

/**
 * BR-10: truy ngược một revision → đề xuất AI → bước agent → run, cùng quyết định của người và bản duyệt chứa nó.
 * Trả lời "agent nào, từ revision nào, tạo ra nội dung này và ai đã duyệt".
 */
export function traceRevision(
  report: ProvenanceReportResponse,
  revisionId: string,
): RevisionTrace | null {
  const byId = new Map(report.nodes.map((n) => [n.id, n]));
  const revision = byId.get(revisionId);
  if (!revision || revision.nodeType !== 'Revision') return null;

  const pick = (ids: string[], type: ProvenanceNode['nodeType']) =>
    ids.map((id) => byId.get(id)).find((n) => n?.nodeType === type);

  const suggestion = pick(incoming(report.edges, revisionId, 'originatedFrom'), 'Suggestion');
  const decision =
    pick(incoming(report.edges, revisionId, 'created'), 'Decision') ??
    (suggestion ? pick(outgoing(report.edges, suggestion.id, 'decided'), 'Decision') : undefined);
  const step = suggestion
    ? pick(incoming(report.edges, suggestion.id, 'produced'), 'Step')
    : undefined;
  const run = step ? pick(incoming(report.edges, step.id, 'produced'), 'Run') : undefined;
  const previousVersion = pick(incoming(report.edges, revisionId, 'previousVersion'), 'Revision');
  const restoredFrom = pick(incoming(report.edges, revisionId, 'restoredFrom'), 'Revision');
  const snapshots = outgoing(report.edges, revisionId, 'includedIn')
    .map((id) => byId.get(id))
    .filter((n): n is ProvenanceNode => n?.nodeType === 'Snapshot');
  const aiDownloadedDrafts = incoming(report.edges, revisionId, 'aiDownload')
    .map((id) => byId.get(id))
    .filter((n): n is ProvenanceNode => n?.nodeType === 'Suggestion');
  const parentDrafts =
    suggestion && isAiImageDraft(suggestion)
      ? collectParentDrafts(report.edges, byId, suggestion.id)
      : [];
  const draftInputs =
    suggestion && isAiImageDraft(suggestion)
      ? collectDraftInputs(report.edges, byId, suggestion.id)
      : [];

  return {
    revision,
    origin: revisionOrigin(revision),
    suggestion,
    decision,
    step,
    run,
    previousVersion,
    restoredFrom,
    snapshots,
    aiDownloadedDrafts,
    parentDrafts,
    draftInputs,
  };
}

/** TASK-432: truy vết trực tiếp một node nháp ảnh AI (Suggestion kind=AiImage). */
export function traceAiImageDraft(
  report: ProvenanceReportResponse,
  draftId: string,
): AiImageDraftTrace | null {
  const byId = new Map(report.nodes.map((n) => [n.id, n]));
  const draft = byId.get(draftId);
  if (!draft || !isAiImageDraft(draft)) return null;

  const usedByRevisions = outgoing(report.edges, draftId, 'originatedFrom')
    .map((id) => byId.get(id))
    .filter((n): n is ProvenanceNode => n?.nodeType === 'Revision');
  const downloadedByRevisions = outgoing(report.edges, draftId, 'aiDownload')
    .map((id) => byId.get(id))
    .filter((n): n is ProvenanceNode => n?.nodeType === 'Revision');

  return {
    draft,
    parentDrafts: collectParentDrafts(report.edges, byId, draftId),
    draftInputs: collectDraftInputs(report.edges, byId, draftId),
    usedByRevisions,
    downloadedByRevisions,
  };
}

/** Revision mới nhất trước, để chọn truy vết. */
export const revisionsOf = (report: ProvenanceReportResponse): ProvenanceNode[] =>
  report.nodes
    .filter((n) => n.nodeType === 'Revision')
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

/** Nháp ảnh AI (Suggestion kind=AiImage) mới nhất trước. */
export const aiImageDraftsOf = (report: ProvenanceReportResponse): ProvenanceNode[] =>
  report.nodes.filter(isAiImageDraft).sort((a, b) => b.timestamp.localeCompare(a.timestamp));

/** Rút gọn hash/id dài để hiển thị (đủ để đối chiếu bằng mắt). */
export const shortHash = (value?: string | null, size = 10): string =>
  !value ? '—' : value.length <= size ? value : `${value.slice(0, size)}…`;

export const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
};
