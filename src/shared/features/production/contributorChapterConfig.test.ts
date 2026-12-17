import { describe, expect, it } from 'vitest';
import {
  CONTRIBUTOR_ROLE_CONFIG,
  contributorTabs,
  resolveContributorTab,
} from './contributorChapterConfig';

describe('contributorChapterConfig', () => {
  it('gộp Lưới chương và Tiến độ chương vào tab Bảng việc', () => {
    expect(contributorTabs(CONTRIBUTOR_ROLE_CONFIG.ARTIST)).toEqual([
      'work',
      'board',
      'script',
      'read',
    ]);
    expect(contributorTabs(CONTRIBUTOR_ROLE_CONFIG.LETTERER)).toEqual([
      'letter',
      'loc',
      'board',
      'script',
      'read',
    ]);
  });

  it('link cũ tab=grid và tab=pipe mở tab Bảng việc', () => {
    for (const role of ['WRITER', 'ARTIST', 'LETTERER'] as const) {
      const config = CONTRIBUTOR_ROLE_CONFIG[role];
      expect(resolveContributorTab(config, 'grid')).toBe('board');
      expect(resolveContributorTab(config, 'pipe')).toBe('board');
      expect(resolveContributorTab(config, 'mine')).toBe(config.mineTab);
    }
  });
});
