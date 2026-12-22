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
    dot: 'bg-teal-500 dark:bg-teal-400',
    chip: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60',
    text: 'text-teal-600 dark:text-teal-400',
    fill: 'fill-teal-500 dark:fill-teal-400',
    stroke: 'stroke-teal-500 dark:stroke-teal-400',
  },
};

export { chapterStatusToPhase };

/**
 * Màu cho `Badge`/`StatusBadge` theo `SurfaceTone`. Mọi pill trạng thái (Badge, StatusBadge,
 * StatusPill, PhasePill) lấy màu từ file này. Trang reader cũng dùng `Badge`, nên màu Studio mới
 * chỉ áp ở bộ `v3`; lớp không có tiền tố giữ nguyên như trước.
 */
export interface SurfaceToneToken {
  soft: string;
  solid: string;
  dot: string;
}

export const surfaceToneTokens: Record<SurfaceTone, SurfaceToneToken> = {
  brand: {
    soft: 'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-300 v3:bg-studio-accent-soft v3:text-studio-accent-text v3:border-studio-accent-border',
    solid:
      'border-transparent bg-orange-700 text-white dark:bg-orange-500 dark:text-stone-950 v3:border-transparent v3:bg-studio-accent-text v3:text-studio-paper-pure',
    dot: 'bg-orange-500 dark:bg-orange-400 v3:bg-studio-accent',
  },
  ai: {
    soft: 'border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/60 dark:bg-violet-950/40 dark:text-violet-300',
    solid: 'border-transparent bg-violet-600 text-white',
    dot: 'bg-violet-500 dark:bg-violet-400',
  },
  success: {
    soft: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 v3:bg-studio-mint-soft v3:text-studio-success v3:border-studio-success/30',
    solid:
      'border-transparent bg-emerald-700 text-white dark:bg-emerald-500 dark:text-stone-950 v3:border-transparent v3:bg-studio-success v3:text-studio-paper-pure',
    dot: 'bg-emerald-500 dark:bg-emerald-400 v3:bg-studio-success',
  },
  warning: {
    soft: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300 v3:bg-studio-warning-soft v3:text-studio-warning v3:border-studio-warning-line',
    solid:
      'border-transparent bg-amber-700 text-white dark:bg-amber-400 dark:text-stone-950 v3:border-transparent v3:bg-studio-warning v3:text-studio-paper-pure',
    dot: 'bg-amber-500 dark:bg-amber-400 v3:bg-studio-warning',
  },
  danger: {
    soft: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300 v3:bg-studio-danger-soft v3:text-studio-danger v3:border-studio-danger/30',
    solid:
      'border-transparent bg-rose-600 text-white v3:border-transparent v3:bg-studio-danger v3:text-studio-paper-pure',
    dot: 'bg-rose-500 dark:bg-rose-400 v3:bg-studio-danger',
  },
  info: {
    soft: 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-300 v3:bg-studio-info/10 v3:text-studio-info v3:border-studio-info/30',
    solid:
      'border-transparent bg-blue-600 text-white v3:border-transparent v3:bg-studio-info v3:text-studio-paper-pure',
    dot: 'bg-blue-500 dark:bg-blue-400 v3:bg-studio-info',
  },
  neutral: {
    soft: 'border-stone-200 bg-stone-100 text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300 v3:border-studio-line v3:bg-studio-hover v3:text-studio-ink-muted',
    solid:
      'border-transparent bg-stone-700 text-white dark:bg-stone-300 dark:text-stone-950 v3:border-transparent v3:bg-studio-ink-muted v3:text-studio-paper-pure',
    dot: 'bg-stone-400 dark:bg-stone-500 v3:bg-studio-ink-faint',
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
    text: 'text-violet-600 dark:text-violet-400',
    chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    dot: 'bg-violet-500 dark:bg-violet-400',
    fill: 'fill-violet-500 dark:fill-violet-400',
    stroke: 'stroke-violet-500 dark:stroke-violet-400',
  },
  brand: {
    tone: 'brand',
    text: 'text-studio-accent-text',
    chip: 'bg-studio-accent-soft text-studio-accent-text border-studio-accent-border',
    dot: 'bg-studio-accent',
    fill: 'fill-[var(--studio-accent)]',
    stroke: 'stroke-[var(--studio-accent)]',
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
    fill: 'fill-[var(--studio-accent)]',
    stroke: 'stroke-[var(--studio-accent)]',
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
    fill: 'fill-[var(--studio-accent)]',
    stroke: 'stroke-[var(--studio-accent)]',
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
    colorClass: 'bg-indigo-500',
    fill: 'fill-indigo-500 dark:fill-indigo-400',
    stroke: 'stroke-indigo-500 dark:stroke-indigo-400',
  },
  {
    code: 'emerald',
    colorClass: 'bg-emerald-500',
    fill: 'fill-emerald-500 dark:fill-emerald-400',
    stroke: 'stroke-emerald-500 dark:stroke-emerald-400',
  },
  {
    code: 'purple',
    colorClass: 'bg-purple-500',
    fill: 'fill-purple-500 dark:fill-purple-400',
    stroke: 'stroke-purple-500 dark:stroke-purple-400',
  },
  {
    code: 'cyan',
    colorClass: 'bg-cyan-500',
    fill: 'fill-cyan-500 dark:fill-cyan-400',
    stroke: 'stroke-cyan-500 dark:stroke-cyan-400',
  },
  {
    code: 'rose',
    colorClass: 'bg-rose-500',
    fill: 'fill-rose-500 dark:fill-rose-400',
    stroke: 'stroke-rose-500 dark:stroke-rose-400',
  },
  {
    code: 'yellow',
    colorClass: 'bg-yellow-500',
    fill: 'fill-yellow-500 dark:fill-yellow-400',
    stroke: 'stroke-yellow-500 dark:stroke-yellow-400',
  },
];

export const langTokens: Record<string, LangToken> = {
  vi: {
    code: 'vi',
    colorClass: 'bg-blue-500',
    fill: 'fill-blue-500 dark:fill-blue-400',
    stroke: 'stroke-blue-500 dark:stroke-blue-400',
  },
  en: {
    code: 'en',
    colorClass: 'bg-pink-500',
    fill: 'fill-pink-500 dark:fill-pink-400',
    stroke: 'stroke-pink-500 dark:stroke-pink-400',
  },
  ja: {
    code: 'ja',
    colorClass: 'bg-amber-600',
    fill: 'fill-amber-600 dark:fill-amber-400',
    stroke: 'stroke-amber-600 dark:stroke-amber-400',
  },
  ko: {
    code: 'ko',
    colorClass: 'bg-teal-600',
    fill: 'fill-teal-600 dark:fill-teal-400',
    stroke: 'stroke-teal-600 dark:stroke-teal-400',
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
  defaultClass = 'fill-[var(--studio-accent)]',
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
  defaultClass = 'stroke-[var(--studio-accent)]',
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
  defaultClass = 'bg-[var(--studio-accent)]',
): string {
  if (!key) return defaultClass;
  if (key in taskStatusTokens) return taskStatusTokens[key as TaskStatus].dot;
  if (key in phaseTokens) return phaseTokens[key as ProductionPhaseKey].dot;
  if (key in toneTokens) return toneTokens[key as DashboardTone].dot;
  if (key in editorQueueKindTokens) return editorQueueKindTokens[key as EditorQueueKind].dot;
  return defaultClass;
}
