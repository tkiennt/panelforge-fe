import type { ProvenanceNode, ProvenanceTimelineEntry } from '@/services/aiAgents.service';

export type HistoryFilterKind = 'all' | 'submit' | 'approve' | 'cr' | 'ai' | 'phase';

export function classifyTimelineEntry(
  entry: ProvenanceTimelineEntry,
  node?: ProvenanceNode,
): HistoryFilterKind | null {
  const t = entry.eventType;
  if (t === 'WorkSubmitted') {
    return 'submit';
  }
  if (t === 'ReviewDecided') {
    const details = (node?.details || {}) as Record<string, unknown>;
    const prod = (details.production || {}) as Record<string, unknown>;
    const status = String(prod.status || '');
    if (status === 'Approved') return 'approve';
    if (status === 'Rejected') return 'cr';
    return null;
  }
  if (
    t === 'DecisionMade' ||
    t.startsWith('Run') ||
    t === 'StepCompleted' ||
    t === 'SuggestionCreated'
  ) {
    return 'ai';
  }
  if (t === 'SnapshotCreated') {
    return 'phase';
  }
  return null;
}

export function getActorName(node?: ProvenanceNode): string | undefined {
  if (!node || !node.details) return undefined;
  const details = node.details as Record<string, unknown>;
  let actor: string | undefined;
  if (node.nodeType === 'Run' && typeof details.requestedBy === 'string') {
    actor = details.requestedBy;
  } else if (node.nodeType === 'Decision' && typeof details.decidedBy === 'string') {
    actor = details.decidedBy;
  } else if (node.nodeType === 'Revision') {
    if (typeof details.createdBy === 'string') {
      actor = details.createdBy;
    } else if (typeof details.CreatedBy === 'string') {
      actor = details.CreatedBy;
    }
  } else if (node.nodeType === 'Snapshot' && typeof details.approvedBy === 'string') {
    actor = details.approvedBy;
  }
  return actor?.trim() || undefined;
}
