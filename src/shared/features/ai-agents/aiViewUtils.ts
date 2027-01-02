import {
  AiRunDto,
  AiRunStatus,
  AiStepDto,
  AiSuggestionKind,
  AiWorkflowType,
  ReadingDirection,
  ScriptDraft,
  WorkerAgentName,
} from '@/services/aiAgents.service';
import { translate } from '@/lib/i18n';

/** Chuẩn hoá hướng đọc của Series (chuỗi hoặc enum số RightToLeft=0, LeftToRight=1) sang giá trị hợp đồng AI workflow. */
export function toAiReadingDirection(
  direction: ReadingDirection | number | string | null | undefined,
): ReadingDirection {
  if (direction === 'RightToLeft' || direction === 0 || direction === '0') return 'RightToLeft';
  return 'LeftToRight';
}

/** Bảy agent chuyên môn, mỗi agent hỗ trợ một hoặc hai role; Supervisor (Gemini) điều phối chúng và KHÔNG phải ProducerAgent. */
export const AGENTS: WorkerAgentName[] = [
  'Writer',
  'Continuity',
  'Storyboard',
  'Artist',
  'Letterer',
  'Editor',
  'Producer',
];

/** Tập agent của từng nhiệm vụ — khớp WorkflowRules.AgentsOf của Backend (dùng để hiển thị run đã lưu, không để cấp quyền). */
export type BatchWorkflowType = Exclude<AiWorkflowType, 'Copilot' | 'Thumbnail'>;

export const WORKFLOW_AGENTS: Record<BatchWorkflowType, WorkerAgentName[]> = {
  FullScene: ['Writer', 'Continuity', 'Storyboard', 'Editor'],
  Script: ['Writer', 'Continuity'],
  Storyboard: ['Continuity', 'Storyboard', 'Editor'],
  Artist: ['Artist'],
  Letterer: ['Letterer'],
  Editor: ['Continuity', 'Editor'],
  Producer: ['Producer'],
};

const workflowMetaEntry = (
  key: AiWorkflowType,
  result: 'suggestion' | 'report',
): { title: string; short: string; result: 'suggestion' | 'report' } => ({
  get title() {
    return translate(`features.aiAgents.workflowMeta.${key}.title`);
  },
  get short() {
    return translate(`features.aiAgents.workflowMeta.${key}.short`);
  },
  result,
});

export const WORKFLOW_META: Record<
  AiWorkflowType,
  { title: string; short: string; result: 'suggestion' | 'report' }
> = {
  FullScene: workflowMetaEntry('FullScene', 'suggestion'),
  Script: workflowMetaEntry('Script', 'suggestion'),
  Storyboard: workflowMetaEntry('Storyboard', 'suggestion'),
  Artist: workflowMetaEntry('Artist', 'suggestion'),
  Letterer: workflowMetaEntry('Letterer', 'suggestion'),
  Editor: workflowMetaEntry('Editor', 'report'),
  Producer: workflowMetaEntry('Producer', 'report'),
  Copilot: workflowMetaEntry('Copilot', 'suggestion'),
  Thumbnail: workflowMetaEntry('Thumbnail', 'suggestion'),
};

/** Thứ tự hiển thị trong form chọn nhiệm vụ (khớp GET availability mặc định: Script, Storyboard, Artist, Editor). */
export const WORKFLOW_ORDER: AiWorkflowType[] = ['Script', 'Storyboard', 'Artist', 'Editor'];

/** Nhiệm vụ có Writer trong chuỗi: chỉ ở đây "ép Writer không sửa lỗi / Supervisor leo thang" (Mock) mới có nghĩa. */
export const hasWriterLoop = (t: AiWorkflowType) => t === 'FullScene' || t === 'Script';

const kindMetaEntry = (
  key: AiSuggestionKind,
): { title: string; applyLabel: string; applyNote: string } => ({
  get title() {
    return translate(`features.aiAgents.kindMeta.${key}.title`);
  },
  get applyLabel() {
    return translate(`features.aiAgents.kindMeta.${key}.applyLabel`);
  },
  get applyNote() {
    return translate(`features.aiAgents.kindMeta.${key}.applyNote`);
  },
});

export const KIND_META: Record<
  AiSuggestionKind,
  { title: string; applyLabel: string; applyNote: string }
> = {
  Script: kindMetaEntry('Script'),
  Layout: kindMetaEntry('Layout'),
  ImagePrompt: kindMetaEntry('ImagePrompt'),
  Lettering: kindMetaEntry('Lettering'),
  LineRewrite: kindMetaEntry('LineRewrite'),
  ScriptLineInsert: kindMetaEntry('ScriptLineInsert'),
  SeriesMetadata: kindMetaEntry('SeriesMetadata'),
  Thumbnail: kindMetaEntry('Thumbnail'),
  BibleStub: kindMetaEntry('BibleStub'),
  ChapterRecap: {
    get title() {
      return translate('features.story.summary.title');
    },
    get applyLabel() {
      return translate('features.story.summary.accept');
    },
    get applyNote() {
      return translate('features.story.summary.acceptNote');
    },
  },
  ImpactRipple: kindMetaEntry('ImpactRipple'),
};

export const RUN_STATUS_LABEL: Record<AiRunStatus, string> = {
  get Queued() {
    return translate('features.aiAgents.runStatus.Queued');
  },
  get Running() {
    return translate('features.aiAgents.runStatus.Running');
  },
  get WaitingForHuman() {
    return translate('features.aiAgents.runStatus.WaitingForHuman');
  },
  get Completed() {
    return translate('features.aiAgents.runStatus.Completed');
  },
  get Failed() {
    return translate('features.aiAgents.runStatus.Failed');
  },
  get Interrupted() {
    return translate('features.aiAgents.runStatus.Interrupted');
  },
};

export interface LineInfo {
  order: number;
  text: string;
  speaker?: string | null;
}

/** Tra cứu dòng script theo lineId từ mọi lượt Writer (lượt cũ vẫn còn trong step để đối chiếu). */
export function collectLines(
  steps: AiStepDto[],
  nameById: Record<string, string>,
): Record<string, LineInfo> {
  const map: Record<string, LineInfo> = {};
  for (const s of steps) {
    if (s.agent !== 'Writer' || !s.output) continue;
    for (const l of (s.output as ScriptDraft).lines ?? []) {
      map[l.lineId] = {
        order: l.order,
        text: l.dialogue || l.stageDirection || '',
        speaker: l.speakerId ? nameById[l.speakerId] : null,
      };
    }
  }
  // Lượt chỉ phân khung / đối chiếu (script có sẵn, không có bước Writer): thứ tự dòng lấy từ input của step
  // (scriptLineIds: [{ key: "L3", lineId }]) để khung xem trước ghi "Dòng 3" thay vì "dòng ?".
  for (const s of steps) {
    const ids = (s.input as { scriptLineIds?: unknown } | null | undefined)?.scriptLineIds;
    if (!Array.isArray(ids)) continue;
    for (const entry of ids as { key?: string; lineId?: string }[]) {
      const order = Number(String(entry?.key ?? '').replace(/^L/i, ''));
      if (entry?.lineId && Number.isInteger(order) && order > 0 && !map[entry.lineId]) {
        map[entry.lineId] = { order, text: '' };
      }
    }
  }
  return map;
}

export const formatMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`);

export const SEVERITY_STYLE: Record<string, string> = {
  Blocking: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
  Warning: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
  Info: 'bg-studio-info-soft text-studio-info border-studio-info-line',
};

export interface DiffSegment {
  text: string;
  kind: 'same' | 'removed';
}

/**
 * So sánh thoại gốc với bản rút gọn theo từ (LCS): từ chỉ có ở bản gốc đánh dấu 'removed'.
 * Chỉ để người duyệt nhìn nhanh phần bị lược; không thay thế việc đọc cả hai bản.
 */
export function wordDiff(original: string, suggested: string): DiffSegment[] {
  const strip = (w: string) => w.replace(/[….,!?;:"“”]/g, '').toLowerCase();
  const a = original.split(/\s+/).filter(Boolean);
  const b = suggested.split(/\s+/).filter(Boolean);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] =
        strip(a[i]) === strip(b[j]) && strip(a[i]) !== ''
          ? dp[i + 1][j + 1] + 1
          : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const out: DiffSegment[] = [];
  const push = (text: string, kind: DiffSegment['kind']) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += ` ${text}`;
    else out.push({ text, kind });
  };
  let i = 0;
  let j = 0;
  while (i < a.length) {
    if (j < b.length && strip(a[i]) === strip(b[j]) && strip(a[i]) !== '') {
      push(a[i], 'same');
      i++;
      j++;
    } else if (j < b.length && dp[i][j + 1] >= dp[i + 1][j]) {
      j++; // từ chỉ có ở bản đề xuất (vd dấu "…"): không đánh dấu ở bản gốc
    } else {
      push(a[i], 'removed');
      i++;
    }
  }
  return out;
}

/** Step báo cáo (Editor/Producer) cuối cùng thành công: để hiện báo cáo tham khảo nổi bật. */
export function lastReportStep(
  run: AiRunDto | null,
  agent: 'Editor' | 'Producer',
): AiStepDto | undefined {
  return [...(run?.steps ?? [])]
    .filter((s) => s.agent === agent && s.status === 'Succeeded' && s.output)
    .pop();
}
