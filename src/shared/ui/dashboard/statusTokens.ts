import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';
import type { SurfaceTone } from '../Surface';

export type TaskStatus = 'todo' | 'doing' | 'review' | 'fix' | 'done';

export interface TaskStatusToken {
  key: TaskStatus;
  labelKey: string;
  defaultLabel: string;
  dot: string;
  chip: string;
  text: string;
  fill: string;
  stroke: string;
}

export const taskStatusTokens: Record<TaskStatus, TaskStatusToken> = {
  done: {
    key: 'done',
    labelKey: 'dashboard.status.done',
    defaultLabel: 'Xong',
    dot: 'bg-studio-success',
    chip: 'bg-studio-mint-soft text-studio-success border-studio-success/30',
    text: 'text-studio-success',
    fill: 'fill-studio-success',
    stroke: 'stroke-studio-success',
  },
  review: {
    key: 'review',
    labelKey: 'dashboard.status.review',
    defaultLabel: 'Chờ duyệt',
    dot: 'bg-studio-warning',
    chip: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
    text: 'text-studio-warning',
    fill: 'fill-studio-warning',
    stroke: 'stroke-studio-warning',
  },
  doing: {
    key: 'doing',
    labelKey: 'dashboard.status.doing',
    defaultLabel: 'Đang làm',
    dot: 'bg-studio-info',
    chip: 'bg-studio-info/10 text-studio-info border-studio-info/30',
    text: 'text-studio-info',
    fill: 'fill-studio-info',
    stroke: 'stroke-studio-info',
  },
  fix: {
    key: 'fix',
    labelKey: 'dashboard.status.fix',
    defaultLabel: 'Cần sửa',
    dot: 'bg-studio-danger',
    chip: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
    text: 'text-studio-danger',
    fill: 'fill-studio-danger',
    stroke: 'stroke-studio-danger',
  },
  todo: {
    key: 'todo',
    labelKey: 'dashboard.status.todo',
    defaultLabel: 'Chưa làm',
    dot: 'bg-studio-line-card',
    chip: 'bg-studio-hover text-studio-ink-muted border-studio-line',
    text: 'text-studio-ink-muted',
    fill: 'fill-studio-line-card',
    stroke: 'stroke-studio-line-card',
  },
};

export type ProductionPhaseKey = ChapterProductionPhase;

export interface PhaseToken {
  key: ProductionPhaseKey;
  fullLabelKey: string;
  shortLabelKey: string;
  lowerLabelKey: string;
  defaultFullLabel: string;
  defaultShortLabel: string;
  defaultLowerLabel: string;
  dot: string;
  chip: string;
  text: string;
  fill: string;
  stroke: string;
}

export const phaseTokens: Record<ProductionPhaseKey, PhaseToken> = {
  preProduction: {
    key: 'preProduction',
    fullLabelKey: 'dashboard.phase.preProduction',
    shortLabelKey: 'dashboard.phaseShort.preProduction',
    lowerLabelKey: 'dashboard.phaseLower.preProduction',
    defaultFullLabel: 'Tiền sản xuất',
    defaultShortLabel: 'Tiền SX',
    defaultLowerLabel: 'tiền SX',
    dot: 'bg-studio-ink-muted',
    chip: 'bg-studio-track text-studio-ink border-studio-line',
    text: 'text-studio-ink-muted',
    fill: 'fill-studio-ink-muted',
    stroke: 'stroke-studio-ink-muted',
  },
  production: {
    key: 'production',
    fullLabelKey: 'dashboard.phase.production',
    shortLabelKey: 'dashboard.phaseShort.production',
    lowerLabelKey: 'dashboard.phaseLower.production',
    defaultFullLabel: 'Sản xuất',
    defaultShortLabel: 'Sản xuất',
    defaultLowerLabel: 'sản xuất',
    dot: 'bg-studio-info',
    chip: 'bg-studio-info/10 text-studio-info border-studio-info/30',
    text: 'text-studio-info',
    fill: 'fill-studio-info',
    stroke: 'stroke-studio-info',
  },
  postProduction: {
    key: 'postProduction',
    fullLabelKey: 'dashboard.phase.postProduction',
    shortLabelKey: 'dashboard.phaseShort.postProduction',
    lowerLabelKey: 'dashboard.phaseLower.postProduction',
    defaultFullLabel: 'Hậu kỳ',
    defaultShortLabel: 'Hậu kỳ',
    defaultLowerLabel: 'hậu kỳ',
    dot: 'bg-studio-success',
    chip: 'bg-studio-mint-soft text-studio-success border-studio-success/30',
    text: 'text-studio-success',
    fill: 'fill-studio-success',
    stroke: 'stroke-studio-success',
  },
  published: {
    key: 'published',
    fullLabelKey: 'dashboard.phase.published',
    shortLabelKey: 'dashboard.phaseShort.published',
    lowerLabelKey: 'dashboard.phaseLower.published',
    defaultFullLabel: 'Đã phát hành',
    defaultShortLabel: 'Đã phát hành',
    defaultLowerLabel: 'đã phát hành',
    dot: 'bg-studio-published',
    chip: 'bg-studio-published-soft text-studio-published border-studio-published-line',
    text: 'text-studio-published',
    fill: 'fill-studio-published',
    stroke: 'stroke-studio-published',
  },
};

export { chapterStatusToPhase };

/**
 * Màu cho `Badge`/`StatusBadge` theo `SurfaceTone`. Mọi pill trạng thái (Badge, StatusBadge,
 * StatusPill, PhasePill) lấy màu từ file này; token `studio-*` có giá trị riêng ở bộ v2 (độc giả) và v3 (Studio).
 */
export interface SurfaceToneToken {
  soft: string;
  solid: string;
  dot: string;
}

export const surfaceToneTokens: Record<SurfaceTone, SurfaceToneToken> = {
  brand: {
    soft: 'border-studio-accent-border bg-studio-accent-soft text-studio-accent-text',
    solid: 'border-transparent bg-studio-accent-text text-studio-paper-pure',
    dot: 'bg-studio-accent',
  },
  ai: {
    soft: 'border-studio-ai-line bg-studio-ai-soft text-studio-ai',
    solid: 'border-transparent bg-studio-ai text-studio-paper-pure',
    dot: 'bg-studio-ai',
  },
  success: {
    soft: 'border-studio-success/30 bg-studio-mint-soft text-studio-success',
    solid: 'border-transparent bg-studio-success text-studio-paper-pure',
    dot: 'bg-studio-success',
  },
  warning: {
    soft: 'border-studio-warning-line bg-studio-warning-soft text-studio-warning',
    solid: 'border-transparent bg-studio-warning text-studio-paper-pure',
    dot: 'bg-studio-warning',
  },
  danger: {
    soft: 'border-studio-danger/30 bg-studio-danger-soft text-studio-danger',
    solid: 'border-transparent bg-studio-danger text-studio-paper-pure',
    dot: 'bg-studio-danger',
  },
  info: {
    soft: 'border-studio-info-line bg-studio-info-soft text-studio-info',
    solid: 'border-transparent bg-studio-info text-studio-paper-pure',
    dot: 'bg-studio-info',
  },
  neutral: {
    soft: 'border-studio-line bg-studio-hover text-studio-ink-muted',
    solid: 'border-transparent bg-studio-ink-muted text-studio-paper-pure',
    dot: 'bg-studio-ink-faint',
  },
};

export type DashboardTone = 'ok' | 'warn' | 'doing' | 'bad' | 'todo' | 'ai' | 'brand' | 'muted';

export interface ToneToken {
  tone: DashboardTone;
  text: string;
  chip: string;
  dot: string;
  fill: string;
  stroke: string;
}

export const toneTokens: Record<DashboardTone, ToneToken> = {
  ok: {
    tone: 'ok',
    text: 'text-studio-success',
    chip: 'bg-studio-mint-soft text-studio-success border-studio-success/30',
    dot: 'bg-studio-success',
    fill: 'fill-studio-success',
    stroke: 'stroke-studio-success',
  },
  warn: {
    tone: 'warn',
    text: 'text-studio-warning',
    chip: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
    dot: 'bg-studio-warning',
    fill: 'fill-studio-warning',
    stroke: 'stroke-studio-warning',
  },
  doing: {
    tone: 'doing',
    text: 'text-studio-info',
    chip: 'bg-studio-info/10 text-studio-info border-studio-info/30',
    dot: 'bg-studio-info',
    fill: 'fill-studio-info',
    stroke: 'stroke-studio-info',
  },
  bad: {
    tone: 'bad',
    text: 'text-studio-danger',
    chip: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
    dot: 'bg-studio-danger',
    fill: 'fill-studio-danger',
    stroke: 'stroke-studio-danger',
  },
  todo: {
    tone: 'todo',
    text: 'text-studio-ink-muted',
    chip: 'bg-studio-hover text-studio-ink-muted border-studio-line',
    dot: 'bg-studio-line-card',
    fill: 'fill-studio-line-card',
    stroke: 'stroke-studio-line-card',
  },
  ai: {
    tone: 'ai',
    text: 'text-studio-ai',
    chip: 'bg-studio-ai-soft text-studio-ai border-studio-ai-line',
    dot: 'bg-studio-ai',
    fill: 'fill-studio-ai',
    stroke: 'stroke-studio-ai',
  },
  brand: {
    tone: 'brand',
    text: 'text-studio-accent-text',
    chip: 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    dot: 'bg-studio-accent',
    fill: 'fill-studio-accent',
    stroke: 'stroke-studio-accent',
  },
  muted: {
    tone: 'muted',
    text: 'text-studio-ink-muted',
    chip: 'bg-studio-hover text-studio-ink-muted border-studio-line',
    dot: 'bg-studio-ink-faint',
    fill: 'fill-studio-ink-faint',
    stroke: 'stroke-studio-ink-faint',
  },
};

import type { EditorQueueKind } from '@/types/editorDashboard';
export type { EditorQueueKind };

export interface EditorQueueKindToken {
  kind: EditorQueueKind;
  labelKey: string;
  defaultLabel: string;
  chip: string;
  dot: string;
  fill: string;
  stroke: string;
}

export const editorQueueKindTokens: Record<EditorQueueKind, EditorQueueKindToken> = {
  Bible: {
    kind: 'Bible',
    labelKey: 'dashboard.editorQueueKind.Bible',
    defaultLabel: 'Thiết lập',
    chip: 'bg-studio-track text-studio-ink border-studio-line',
    dot: 'bg-studio-ink-faint',
    fill: 'fill-studio-ink-faint',
    stroke: 'stroke-studio-ink-faint',
  },
  Script: {
    kind: 'Script',
    labelKey: 'dashboard.editorQueueKind.Script',
    defaultLabel: 'Kịch bản',
    chip: 'bg-studio-track text-studio-ink border-studio-line',
    dot: 'bg-studio-ink-muted',
    fill: 'fill-studio-ink-muted',
    stroke: 'stroke-studio-ink-muted',
  },
  Pencil: {
    kind: 'Pencil',
    labelKey: 'dashboard.editorQueueKind.Pencil',
    defaultLabel: 'Pencil',
    chip: 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    dot: 'bg-studio-accent',
    fill: 'fill-studio-accent',
    stroke: 'stroke-studio-accent',
  },
  Page: {
    kind: 'Page',
    labelKey: 'dashboard.editorQueueKind.Page',
    defaultLabel: 'Trang',
    chip: 'bg-studio-info/10 text-studio-info border-studio-info/30',
    dot: 'bg-studio-info',
    fill: 'fill-studio-info',
    stroke: 'stroke-studio-info',
  },
  Resubmitted: {
    kind: 'Resubmitted',
    labelKey: 'dashboard.editorQueueKind.Resubmitted',
    defaultLabel: 'Nộp lại',
    chip: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
    dot: 'bg-studio-warning',
    fill: 'fill-studio-warning',
    stroke: 'stroke-studio-warning',
  },
  Dispute: {
    kind: 'Dispute',
    labelKey: 'dashboard.editorQueueKind.Dispute',
    defaultLabel: 'Tranh luận',
    chip: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
    dot: 'bg-studio-danger',
    fill: 'fill-studio-danger',
    stroke: 'stroke-studio-danger',
  },
  Translation: {
    kind: 'Translation',
    labelKey: 'dashboard.editorQueueKind.Translation',
    defaultLabel: 'Bản dịch',
    chip: 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    dot: 'bg-studio-accent',
    fill: 'fill-studio-accent',
    stroke: 'stroke-studio-accent',
  },
};

export interface LangToken {
  code: string;
  colorClass: string;
  fill: string;
  stroke: string;
}

const fallbackPalette: LangToken[] = [
  {
    code: 'indigo',
    colorClass: 'bg-studio-chart-9',
    fill: 'fill-studio-chart-9',
    stroke: 'stroke-studio-chart-9',
  },
  {
    code: 'emerald',
    colorClass: 'bg-studio-chart-3',
    fill: 'fill-studio-chart-3',
    stroke: 'stroke-studio-chart-3',
  },
  {
    code: 'purple',
    colorClass: 'bg-studio-chart-10',
    fill: 'fill-studio-chart-10',
    stroke: 'stroke-studio-chart-10',
  },
  {
    code: 'cyan',
    colorClass: 'bg-studio-chart-11',
    fill: 'fill-studio-chart-11',
    stroke: 'stroke-studio-chart-11',
  },
  {
    code: 'rose',
    colorClass: 'bg-studio-chart-6',
    fill: 'fill-studio-chart-6',
    stroke: 'stroke-studio-chart-6',
  },
  {
    code: 'yellow',
    colorClass: 'bg-studio-chart-12',
    fill: 'fill-studio-chart-12',
    stroke: 'stroke-studio-chart-12',
  },
];

export const langTokens: Record<string, LangToken> = {
  vi: {
    code: 'vi',
    colorClass: 'bg-studio-chart-2',
    fill: 'fill-studio-chart-2',
    stroke: 'stroke-studio-chart-2',
  },
  en: {
    code: 'en',
    colorClass: 'bg-studio-chart-8',
    fill: 'fill-studio-chart-8',
    stroke: 'stroke-studio-chart-8',
  },
  ja: {
    code: 'ja',
    colorClass: 'bg-studio-chart-5',
    fill: 'fill-studio-chart-5',
    stroke: 'stroke-studio-chart-5',
  },
  ko: {
    code: 'ko',
    colorClass: 'bg-studio-chart-7',
    fill: 'fill-studio-chart-7',
    stroke: 'stroke-studio-chart-7',
  },
};

export function getLangToken(langCode: string): LangToken {
  const normalized = (langCode || '').toLowerCase().trim();
  if (langTokens[normalized]) {
    return langTokens[normalized];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash << 5) - hash + normalized.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % fallbackPalette.length;
  return fallbackPalette[index];
}

const knownLangNames: Record<string, string> = {
  vi: 'Tiếng Việt',
  en: 'English',
  ja: '日本語',
  ko: '한국어',
};

export function getLanguageName(langCode: string, displayLocale = 'vi'): string {
  const normalized = (langCode || '').toLowerCase().trim();
  try {
    const dn = new Intl.DisplayNames([displayLocale, 'vi'], { type: 'language' });
    const name = dn.of(normalized);
    if (name) return name;
  } catch {
    // fallback if Intl.DisplayNames fails
  }
  return knownLangNames[normalized] || langCode.toUpperCase();
}

export type AnyStatusKey = DashboardTone | TaskStatus | ProductionPhaseKey | EditorQueueKind;

export function getStatusFillClass(
  key?: AnyStatusKey,
  defaultClass = 'fill-studio-accent',
): string {
  if (!key) return defaultClass;
  if (key in taskStatusTokens) return taskStatusTokens[key as TaskStatus].fill;
  if (key in phaseTokens) return phaseTokens[key as ProductionPhaseKey].fill;
  if (key in toneTokens) return toneTokens[key as DashboardTone].fill;
  if (key in editorQueueKindTokens) return editorQueueKindTokens[key as EditorQueueKind].fill;
  return defaultClass;
}

export function getStatusStrokeClass(
  key?: AnyStatusKey,
  defaultClass = 'stroke-studio-accent',
): string {
  if (!key) return defaultClass;
  if (key in taskStatusTokens) return taskStatusTokens[key as TaskStatus].stroke;
  if (key in phaseTokens) return phaseTokens[key as ProductionPhaseKey].stroke;
  if (key in toneTokens) return toneTokens[key as DashboardTone].stroke;
  if (key in editorQueueKindTokens) return editorQueueKindTokens[key as EditorQueueKind].stroke;
  return defaultClass;
}

export function getStatusBgClass(
  key?: AnyStatusKey,
  defaultClass = 'bg-studio-accent',
): string {
  if (!key) return defaultClass;
  if (key in taskStatusTokens) return taskStatusTokens[key as TaskStatus].dot;
  if (key in phaseTokens) return phaseTokens[key as ProductionPhaseKey].dot;
  if (key in toneTokens) return toneTokens[key as DashboardTone].dot;
  if (key in editorQueueKindTokens) return editorQueueKindTokens[key as EditorQueueKind].dot;
  return defaultClass;
}
