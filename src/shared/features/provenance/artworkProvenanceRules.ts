import type { ProvenanceNode, ProvenanceReportResponse } from '@/services/aiAgents.service';
import type { InputFreshness } from '@/types/pipeline';
import {
  detail,
  isAiImageDraft,
  revisionOrigin,
  traceAiImageDraft,
  traceRevision,
  type RevisionOrigin,
} from './provenanceRules';

export interface ArtworkProvenanceInputRef {
  id: string;
  label: string;
  title: string;
  stage: string | null;
  versionNumber: number | null;
  panelNumber: number | null;
}

export interface ArtworkProvenanceDecision {
  status: 'Approved' | 'Rejected';
  autoApproved: boolean;
  decidedBy: string | null;
  decidedAt: string | null;
}

export interface ArtworkProvenanceRow {
  revisionId: string;
  summary: string;
  pageNumber: number | null;
  panelNumber: number | null;
  patchPanelNumber: number | null;
  draftKind: 'Panel' | 'Page' | 'Patch' | null;
  stage: string | null;
  stageOrder: number | null;
  origin: RevisionOrigin;
  isAiCandidate: boolean;
  aiSource: string | null;
  model: string | null;
  inputs: ArtworkProvenanceInputRef[];
  inputFreshness: InputFreshness | null;
  decision: ArtworkProvenanceDecision | null;
  timestamp: string | null;
}

const DEFAULT_STAGE_RANKS: Record<string, number> = {
  pencil: 0,
  ink: 1,
  color: 2,
};

function readProp(obj: unknown, key: string): unknown {
  if (!obj || typeof obj !== 'object') return undefined;
  const rec = obj as Record<string, unknown>;
  if (key in rec) return rec[key];
  const alt =
    key[0] === key[0].toUpperCase()
      ? key[0].toLowerCase() + key.slice(1)
      : key[0].toUpperCase() + key.slice(1);
  return rec[alt];
}

function asString(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asFiniteNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function asDraftKind(v: unknown): 'Panel' | 'Page' | 'Patch' | null {
  return v === 'Panel' || v === 'Page' || v === 'Patch' ? v : null;
}

function asInputFreshness(v: unknown): InputFreshness | null {
  return v === 'Current' || v === 'Outdated' || v === 'Unknown' ? v : null;
}

function asReviewStatus(v: unknown): 'Approved' | 'Rejected' | null {
  const s = asString(v)?.toLowerCase();
  if (s === 'approved') return 'Approved';
  if (s === 'rejected') return 'Rejected';
  return null;
}

function timeValue(iso: string | null): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function pickLatestReview(nodes: ProvenanceNode[]): {
  node: ProvenanceNode;
  status: 'Approved' | 'Rejected';
  decidedAt: string | null;
} | null {
  let best: {
    node: ProvenanceNode;
    status: 'Approved' | 'Rejected';
    decidedAt: string | null;
    sortMs: number;
    sortIso: string;
  } | null = null;

  for (const node of nodes) {
    const prod = detail(node, 'production');
    const status = asReviewStatus(readProp(prod, 'status'));
    if (!status) continue;
    const decidedAt = asString(readProp(prod, 'decidedAt'));
    const sortIso = decidedAt ?? asString(node.timestamp) ?? '';
    const sortMs = timeValue(sortIso || null);

    if (
      !best ||
      sortMs > best.sortMs ||
      (sortMs === best.sortMs && sortIso.localeCompare(best.sortIso) > 0)
    ) {
      best = { node, status, decidedAt, sortMs, sortIso };
    }
  }

  return best ? { node: best.node, status: best.status, decidedAt: best.decidedAt } : null;
}

function stageFallbackRank(stage: string | null): number {
  if (!stage) return 4;
  const rank = DEFAULT_STAGE_RANKS[stage.toLowerCase()];
  return rank !== undefined ? rank : 3;
}

function compareRows(a: ArtworkProvenanceRow, b: ArtworkProvenanceRow): number {
  const pageA = a.pageNumber ?? Number.POSITIVE_INFINITY;
  const pageB = b.pageNumber ?? Number.POSITIVE_INFINITY;
  if (pageA !== pageB) return pageA - pageB;

  if (a.stageOrder !== null && b.stageOrder !== null) {
    if (a.stageOrder !== b.stageOrder) return a.stageOrder - b.stageOrder;
  } else if (a.stageOrder !== null || b.stageOrder !== null) {
    return a.stageOrder !== null ? -1 : 1;
  } else {
    const rankA = stageFallbackRank(a.stage);
    const rankB = stageFallbackRank(b.stage);
    if (rankA !== rankB) return rankA - rankB;
    if (rankA === 3 && a.stage && b.stage) {
      const stageCmp = a.stage.toLowerCase().localeCompare(b.stage.toLowerCase());
      if (stageCmp !== 0) return stageCmp;
    }
  }

  const slotA =
    a.panelNumber === null && a.patchPanelNumber === null
      ? -1
      : (a.panelNumber ?? a.patchPanelNumber ?? Number.POSITIVE_INFINITY);
  const slotB =
    b.panelNumber === null && b.patchPanelNumber === null
      ? -1
      : (b.panelNumber ?? b.patchPanelNumber ?? Number.POSITIVE_INFINITY);
  if (slotA !== slotB) return slotA - slotB;

  return a.revisionId.localeCompare(b.revisionId);
}

function buildInputRef(inp: ProvenanceNode): ArtworkProvenanceInputRef {
  const inpProd = detail(inp, 'production');
  const stage = asString(readProp(inpProd, 'stage')) ?? asString(detail(inp, 'stage'));
  const rawVersion =
    asFiniteNumber(detail(inp, 'versionNumber')) ??
    asFiniteNumber(readProp(inpProd, 'versionNumber'));
  const versionNumber = rawVersion !== null && rawVersion > 0 ? rawVersion : null;
  const panelNumber =
    asFiniteNumber(readProp(inpProd, 'panelNumber')) ?? asFiniteNumber(detail(inp, 'panelNumber'));
  const summary = asString(inp.summary) ?? inp.id;
  const label = stage && versionNumber !== null ? `${stage} v${versionNumber}` : summary;
  return { id: inp.id, label, title: summary, stage, versionNumber, panelNumber };
}

/**
 * Dựng bảng trang × công đoạn chỉ từ các Revision Artwork đang được chọn (details.production.isSelected === true).
 * Người quyết định chỉ lấy từ node Review khớp artworkReferenceIds, không lấy node Decision hay Suggestion.decidedBy.
 */
export function buildArtworkProvenanceRows(
  report: ProvenanceReportResponse,
): ArtworkProvenanceRow[] {
  const reviewsByArtworkId = new Map<string, ProvenanceNode[]>();
  for (const node of report.nodes) {
    if (node.nodeType !== 'Revision' || String(detail(node, 'kind') ?? '') !== 'Review') continue;
    const prod = detail(node, 'production');
    if (!asReviewStatus(readProp(prod, 'status'))) continue;
    const rawIds = readProp(prod, 'artworkReferenceIds');
    if (!Array.isArray(rawIds)) continue;
    for (const rawId of rawIds) {
      const artId = asString(rawId);
      if (!artId) continue;
      const list = reviewsByArtworkId.get(artId);
      if (list) list.push(node);
      else reviewsByArtworkId.set(artId, [node]);
    }
  }

  const rows: ArtworkProvenanceRow[] = [];
  for (const rev of report.nodes) {
    if (rev.nodeType !== 'Revision' || String(detail(rev, 'kind') ?? '') !== 'Artwork') continue;
    const prod = detail(rev, 'production');
    if (readProp(prod, 'isSelected') !== true) continue;

    const trace = traceRevision(report, rev.id);
    const sourceDraftId = asString(readProp(prod, 'sourceAiImageDraftId'));

    let draft: ProvenanceNode | undefined;
    let draftTrace = null;
    if (trace?.suggestion && isAiImageDraft(trace.suggestion)) {
      draft = trace.suggestion;
      draftTrace = traceAiImageDraft(report, draft.id);
    } else if (sourceDraftId) {
      draftTrace = traceAiImageDraft(report, sourceDraftId);
      draft = draftTrace?.draft;
    } else if (trace && trace.aiDownloadedDrafts.length > 0) {
      draft = trace.aiDownloadedDrafts[0];
      draftTrace = traceAiImageDraft(report, draft.id);
    }

    const origin = trace?.origin ?? revisionOrigin(rev);
    const isAiCandidate = origin === 'AiCandidate' || readProp(prod, 'isAiCandidate') === true;
    const modelSource =
      !isAiCandidate && origin === 'AI'
        ? (draft ?? trace?.run ?? trace?.step ?? trace?.suggestion)
        : undefined;
    const modelParts = [
      asString(detail(modelSource, 'provider')),
      asString(detail(modelSource, 'model')),
    ].filter((v): v is string => Boolean(v));
    const model =
      !isAiCandidate && origin === 'AI' && modelParts.length > 0 ? modelParts.join(' • ') : null;

    const seenInputIds = new Set<string>();
    const inputs: ArtworkProvenanceInputRef[] = [];
    for (const inp of draftTrace?.draftInputs ?? trace?.draftInputs ?? []) {
      if (seenInputIds.has(inp.id)) continue;
      seenInputIds.add(inp.id);
      inputs.push(buildInputRef(inp));
    }

    const matchedReviews = reviewsByArtworkId.get(rev.id) ?? [];
    const latestReview = pickLatestReview(matchedReviews);
    let decision: ArtworkProvenanceDecision | null = null;
    let timestamp: string | null = asString(rev.timestamp);

    if (latestReview) {
      const rProd = detail(latestReview.node, 'production');
      const decidedByUserId = asString(readProp(rProd, 'decidedByUserId'));
      const submittedByUserId = asString(readProp(rProd, 'submittedByUserId'));
      const autoApproved = Boolean(
        decidedByUserId &&
        submittedByUserId &&
        decidedByUserId.toLowerCase() === submittedByUserId.toLowerCase(),
      );
      decision = {
        status: latestReview.status,
        autoApproved,
        decidedBy: autoApproved ? null : asString(detail(latestReview.node, 'createdBy')),
        decidedAt: latestReview.decidedAt,
      };
      timestamp = latestReview.decidedAt ?? timestamp;
    }

    rows.push({
      revisionId: rev.id,
      summary: rev.summary,
      pageNumber: asFiniteNumber(readProp(prod, 'pageNumber')),
      panelNumber: asFiniteNumber(readProp(prod, 'panelNumber')),
      patchPanelNumber:
        asFiniteNumber(readProp(prod, 'patchPanelNumber')) ??
        asFiniteNumber(detail(draft, 'patchPanelNumber')),
      draftKind: asDraftKind(detail(draft, 'draftKind')),
      stage: asString(readProp(prod, 'stage')),
      stageOrder: asFiniteNumber(readProp(prod, 'stageOrder')),
      origin,
      isAiCandidate,
      aiSource: asString(readProp(prod, 'aiSource')),
      model,
      inputs,
      inputFreshness: asInputFreshness(readProp(prod, 'inputFreshness')),
      decision,
      timestamp,
    });
  }

  return rows.sort(compareRows);
}
