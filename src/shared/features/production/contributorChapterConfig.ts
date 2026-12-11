import type { MyTaskLotDto } from '@/services/assignment.service';
import { stageKindOf } from '@/shared/features/pipeline-board/productionBoard.utils';
import { isLettererLot } from '@/shared/lib/myTodos';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';

export type ContributorRole = 'WRITER' | 'ARTIST' | 'LETTERER';

/** Tab của khung chương. Tab "Việc của tôi" giữ id cũ của từng vai để link cũ và thông báo vẫn đúng. */
export type ContributorChapterTab = 'work' | 'letter' | 'loc' | 'board' | 'script' | 'read';

type StageLike = { name: string; slug?: string; allowedRole?: string | null };

export const isLetterStage = (stage: StageLike) =>
  stage.allowedRole?.toUpperCase() === 'LETTERER' ||
  stageKindOf(stage.slug ?? '') === 'letter' ||
  stageKindOf(stage.name) === 'letter';

export interface ContributorRoleConfig {
  /** Id tab "Việc của tôi" của vai. */
  mineTab: 'work' | 'letter';
  /** Khoá i18n nhãn tab "Việc của tôi" (Viết kịch bản / Vẽ / Đặt chữ). */
  mineLabelKey: string;
  /** Letterer có thêm tab Bản dịch (BR-34). */
  hasTranslations: boolean;
  /** Artist không thấy công đoạn Letter trong lịch sử và tab Kịch bản. */
  hidesLetterStages: boolean;
  testId: string;
  frameTestId: string;
  /** Lô việc của vai trong series. */
  ownsLot: (lot: Pick<MyTaskLotDto, 'assignedRole' | 'stageName'>) => boolean;
  defaultTab: (phase: ChapterProductionPhase) => ContributorChapterTab;
}

export const CONTRIBUTOR_ROLE_CONFIG: Record<ContributorRole, ContributorRoleConfig> = {
  WRITER: {
    mineTab: 'work',
    mineLabelKey: 'production.contributorFrame.mine.writer',
    hasTranslations: false,
    hidesLetterStages: false,
    testId: 'author-chapter-production',
    frameTestId: 'author-chapter-frame',
    ownsLot: (lot) => lot.assignedRole?.toUpperCase() === 'WRITER',
    defaultTab: () => 'work',
  },
  ARTIST: {
    mineTab: 'work',
    mineLabelKey: 'production.contributorFrame.mine.artist',
    hasTranslations: false,
    hidesLetterStages: true,
    testId: 'author-chapter-production',
    frameTestId: 'author-chapter-frame',
    ownsLot: (lot) => lot.assignedRole?.toUpperCase() === 'ARTIST',
    defaultTab: () => 'work',
  },
  LETTERER: {
    mineTab: 'letter',
    mineLabelKey: 'production.lettererProduction.tabs.letter',
    hasTranslations: true,
    hidesLetterStages: false,
    testId: 'letterer-chapter-production',
    frameTestId: 'letterer-chapter-frame',
    ownsLot: isLettererLot,
    defaultTab: (phase) => (phase === 'production' ? 'letter' : 'loc'),
  },
};

/** Tab hợp lệ của vai, theo thứ tự hiện. */
export const contributorTabs = (config: ContributorRoleConfig): ContributorChapterTab[] => [
  config.mineTab,
  ...(config.hasTranslations ? (['loc'] as const) : []),
  'board',
  'script',
  'read',
];

/** Tab Lưới chương và Tiến độ chương đã gộp vào Bảng việc; link cũ (thông báo, nút quay lại) vẫn mở đúng. */
const LEGACY_TAB_ALIASES: Record<string, ContributorChapterTab> = { grid: 'board', pipe: 'board' };

/**
 * Đọc `tab` trên URL: `mine` là bí danh của tab "Việc của tôi" của vai; tab không có ở vai thì `null`
 * để khung dùng tab mặc định.
 */
export const resolveContributorTab = (
  config: ContributorRoleConfig,
  raw: string | null,
): ContributorChapterTab | null => {
  if (raw === 'mine') return config.mineTab;
  if (raw && LEGACY_TAB_ALIASES[raw]) return LEGACY_TAB_ALIASES[raw];
  const tabs = contributorTabs(config);
  return raw && (tabs as string[]).includes(raw) ? (raw as ContributorChapterTab) : null;
};

const TAB_LABEL_KEYS: Record<Exclude<ContributorChapterTab, 'work' | 'letter'>, string> = {
  loc: 'production.lettererProduction.tabs.loc',
  board: 'production.contributorFrame.tabs.board',
  script: 'production.lettererProduction.tabs.script',
  read: 'production.contributorFrame.tabs.read',
};

export const contributorTabLabelKey = (
  config: ContributorRoleConfig,
  tab: ContributorChapterTab,
) => (tab === 'work' || tab === 'letter' ? config.mineLabelKey : TAB_LABEL_KEYS[tab]);
