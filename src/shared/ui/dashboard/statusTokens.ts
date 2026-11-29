import { chapterStatusToPhase, type ChapterProductionPhase } from '@/shared/lib/productionPhase';

export type TaskStatus = 'todo' | 'doing' | 'review' | 'fix' | 'done';

export interface TaskStatusToken {
  key: TaskStatus;
  labelKey: string;
  defaultLabel: string;
  dot: string;
  chip: string;
  text: string;
  hex: string;
}

export const taskStatusTokens: Record<TaskStatus, TaskStatusToken> = {
  done: {
    key: 'done',
    labelKey: 'dashboard.status.done',
    defaultLabel: 'Xong',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    text: 'text-emerald-600 dark:text-emerald-400',
    hex: '#10b981',
  },
  review: {
    key: 'review',
    labelKey: 'dashboard.status.review',
    defaultLabel: 'Chờ duyệt',
    dot: 'bg-amber-500 dark:bg-amber-400',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    text: 'text-amber-600 dark:text-amber-400',
    hex: '#f59e0b',
  },
  doing: {
    key: 'doing',
    labelKey: 'dashboard.status.doing',
    defaultLabel: 'Đang làm',
    dot: 'bg-blue-500 dark:bg-blue-400',
    chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    text: 'text-blue-600 dark:text-blue-400',
    hex: '#3b82f6',
  },
  fix: {
    key: 'fix',
    labelKey: 'dashboard.status.fix',
    defaultLabel: 'Cần sửa',
    dot: 'bg-rose-500 dark:bg-rose-400',
    chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    text: 'text-rose-600 dark:text-rose-400',
    hex: '#f43f5e',
  },
  todo: {
    key: 'todo',
    labelKey: 'dashboard.status.todo',
    defaultLabel: 'Chưa làm',
    dot: 'bg-stone-300 dark:bg-stone-600',
    chip: 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
    text: 'text-stone-600 dark:text-stone-400',
    hex: '#a8a29e',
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
  hex: string;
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
    dot: 'bg-violet-500 dark:bg-violet-400',
    chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    text: 'text-violet-600 dark:text-violet-400',
    hex: '#8b5cf6',
  },
  production: {
    key: 'production',
    fullLabelKey: 'dashboard.phase.production',
    shortLabelKey: 'dashboard.phaseShort.production',
    lowerLabelKey: 'dashboard.phaseLower.production',
    defaultFullLabel: 'Sản xuất',
    defaultShortLabel: 'Sản xuất',
    defaultLowerLabel: 'sản xuất',
    dot: 'bg-blue-500 dark:bg-blue-400',
    chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    text: 'text-blue-600 dark:text-blue-400',
    hex: '#3b82f6',
  },
  postProduction: {
    key: 'postProduction',
    fullLabelKey: 'dashboard.phase.postProduction',
    shortLabelKey: 'dashboard.phaseShort.postProduction',
    lowerLabelKey: 'dashboard.phaseLower.postProduction',
    defaultFullLabel: 'Hậu kỳ',
    defaultShortLabel: 'Hậu kỳ',
    defaultLowerLabel: 'hậu kỳ',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    text: 'text-emerald-600 dark:text-emerald-400',
    hex: '#10b981',
  },
  published: {
    key: 'published',
    fullLabelKey: 'dashboard.phase.published',
    shortLabelKey: 'dashboard.phaseShort.published',
    lowerLabelKey: 'dashboard.phaseLower.published',
    defaultFullLabel: 'Đã phát hành',
    defaultShortLabel: 'Đã phát hành',
    defaultLowerLabel: 'đã phát hành',
    dot: 'bg-stone-400 dark:bg-stone-500',
    chip: 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
    text: 'text-stone-600 dark:text-stone-400',
    hex: '#78716c',
  },
};

export { chapterStatusToPhase };

export type DashboardTone = 'ok' | 'warn' | 'doing' | 'bad' | 'todo' | 'ai' | 'brand' | 'muted';

export interface ToneToken {
  tone: DashboardTone;
  text: string;
  chip: string;
  dot: string;
  hex: string;
}

export const toneTokens: Record<DashboardTone, ToneToken> = {
  ok: {
    tone: 'ok',
    text: 'text-emerald-600 dark:text-emerald-400',
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    hex: '#10b981',
  },
  warn: {
    tone: 'warn',
    text: 'text-amber-600 dark:text-amber-400',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500 dark:bg-amber-400',
    hex: '#f59e0b',
  },
  doing: {
    tone: 'doing',
    text: 'text-blue-600 dark:text-blue-400',
    chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    dot: 'bg-blue-500 dark:bg-blue-400',
    hex: '#3b82f6',
  },
  bad: {
    tone: 'bad',
    text: 'text-rose-600 dark:text-rose-400',
    chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dot: 'bg-rose-500 dark:bg-rose-400',
    hex: '#f43f5e',
  },
  todo: {
    tone: 'todo',
    text: 'text-stone-600 dark:text-stone-400',
    chip: 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700',
    dot: 'bg-stone-300 dark:bg-stone-600',
    hex: '#a8a29e',
  },
  ai: {
    tone: 'ai',
    text: 'text-violet-600 dark:text-violet-400',
    chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    dot: 'bg-violet-500 dark:bg-violet-400',
    hex: '#8b5cf6',
  },
  brand: {
    tone: 'brand',
    text: 'text-orange-600 dark:text-orange-400',
    chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
    dot: 'bg-orange-500 dark:bg-orange-400',
    hex: '#f97316',
  },
  muted: {
    tone: 'muted',
    text: 'text-stone-500 dark:text-stone-400',
    chip: 'bg-stone-100 text-stone-500 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700',
    dot: 'bg-stone-400 dark:bg-stone-500',
    hex: '#78716c',
  },
};

export type EditorQueueKind =
  'Bible' | 'Script' | 'Layout' | 'Page' | 'Resubmitted' | 'Dispute' | 'Translation';

export interface EditorQueueKindToken {
  kind: EditorQueueKind;
  labelKey: string;
  defaultLabel: string;
  chip: string;
  dot: string;
  hex: string;
}

export const editorQueueKindTokens: Record<EditorQueueKind, EditorQueueKindToken> = {
  Bible: {
    kind: 'Bible',
    labelKey: 'dashboard.editorQueueKind.Bible',
    defaultLabel: 'Thiết lập',
    chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    dot: 'bg-violet-500 dark:bg-violet-400',
    hex: '#8b5cf6',
  },
  Script: {
    kind: 'Script',
    labelKey: 'dashboard.editorQueueKind.Script',
    defaultLabel: 'Kịch bản',
    chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60',
    dot: 'bg-violet-500 dark:bg-violet-400',
    hex: '#8b5cf6',
  },
  Layout: {
    kind: 'Layout',
    labelKey: 'dashboard.editorQueueKind.Layout',
    defaultLabel: 'Bố cục',
    chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
    dot: 'bg-orange-500 dark:bg-orange-400',
    hex: '#f97316',
  },
  Page: {
    kind: 'Page',
    labelKey: 'dashboard.editorQueueKind.Page',
    defaultLabel: 'Trang',
    chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60',
    dot: 'bg-blue-500 dark:bg-blue-400',
    hex: '#3b82f6',
  },
  Resubmitted: {
    kind: 'Resubmitted',
    labelKey: 'dashboard.editorQueueKind.Resubmitted',
    defaultLabel: 'Nộp lại',
    chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
    dot: 'bg-amber-500 dark:bg-amber-400',
    hex: '#f59e0b',
  },
  Dispute: {
    kind: 'Dispute',
    labelKey: 'dashboard.editorQueueKind.Dispute',
    defaultLabel: 'Tranh luận',
    chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dot: 'bg-rose-500 dark:bg-rose-400',
    hex: '#f43f5e',
  },
  Translation: {
    kind: 'Translation',
    labelKey: 'dashboard.editorQueueKind.Translation',
    defaultLabel: 'Bản dịch',
    chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800/60',
    dot: 'bg-orange-500 dark:bg-orange-400',
    hex: '#f97316',
  },
};

export interface LangToken {
  code: string;
  colorClass: string;
  hex: string;
}

const fallbackPalette: LangToken[] = [
  { code: 'indigo', colorClass: 'bg-indigo-500', hex: '#6366f1' },
  { code: 'emerald', colorClass: 'bg-emerald-500', hex: '#10b981' },
  { code: 'purple', colorClass: 'bg-purple-500', hex: '#a855f7' },
  { code: 'cyan', colorClass: 'bg-cyan-500', hex: '#06b6d4' },
  { code: 'rose', colorClass: 'bg-rose-500', hex: '#f43f5e' },
  { code: 'yellow', colorClass: 'bg-yellow-500', hex: '#eab308' },
];

export const langTokens: Record<string, LangToken> = {
  vi: { code: 'vi', colorClass: 'bg-blue-500', hex: '#3b82f6' },
  en: { code: 'en', colorClass: 'bg-pink-500', hex: '#ec4899' },
  ja: { code: 'ja', colorClass: 'bg-amber-600', hex: '#d97706' },
  ko: { code: 'ko', colorClass: 'bg-teal-600', hex: '#0d9488' },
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
