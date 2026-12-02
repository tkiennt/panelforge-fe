import { describe, expect, it } from 'vitest';
import {
  buildChapterManagementUrl,
  buildChapterProductionUrl,
  buildChapterReaderUrl,
  buildRoleChapterReaderUrl,
  buildProductionWorkspaceUrl,
  buildScriptReviewUrl,
  buildSeriesExportUrl,
  buildEditorOverviewUrl,
  buildEditorReviewQueueUrl,
  buildEditorProductionUrl,
  buildSeriesBibleEntityUrl,
} from './routePaths';

describe('canonical Producer and Editor routes', () => {
  it('keeps the selected chapter across the production flow', () => {
    expect(
      buildProductionWorkspaceUrl('workspace 1', 'series/1', {
        chapterId: 'chapter?1',
        tab: 'crew',
      }),
    ).toBe('/workspaces/workspace%201/series/series%2F1/workspace?chapterId=chapter%3F1&tab=crew');

    expect(buildChapterManagementUrl('workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/chapters?chapterId=chapter%3F1',
    );

    expect(buildScriptReviewUrl('workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/chapters/chapter%3F1/script/review',
    );
    expect(buildChapterReaderUrl('workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/chapters/chapter%3F1/reader',
    );
    expect(buildRoleChapterReaderUrl('writer', 'workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/writer/chapters/chapter%3F1/reader',
    );
    expect(buildRoleChapterReaderUrl('editor', 'workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/editor/chapters/chapter%3F1/reader',
    );
    expect(buildRoleChapterReaderUrl('producer', 'workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/producer/chapters/chapter%3F1/reader',
    );
    expect(buildSeriesExportUrl('workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/export?chapterId=chapter%3F1',
    );
    expect(buildEditorOverviewUrl('ws-1')).toBe('/workspaces/ws-1/overview');
    expect(buildEditorReviewQueueUrl('ws-1')).toBe('/workspaces/ws-1/review-queue');
    expect(buildEditorReviewQueueUrl('ws-1', 'ser-1')).toBe(
      '/workspaces/ws-1/review-queue?series=ser-1',
    );
    expect(
      buildEditorProductionUrl('ws-1', 'ser-1', {
        chapterId: 'ch-12',
        tab: 'review',
        page: 7,
        lang: 'en',
        sub: 'script',
      }),
    ).toBe(
      '/workspaces/ws-1/series/ser-1/production?chapter=ch-12&tab=review&page=7&lang=en&sub=script',
    );

    expect(
      buildChapterProductionUrl('workspace 1', 'series/1', {
        chapterId: 'c1',
        tab: 'pipeline',
        page: 2,
        lang: 'en',
        stage: 'sketch',
      }),
    ).toBe(
      '/workspaces/workspace%201/series/series%2F1/production?chapter=c1&tab=pipeline&page=2&lang=en&stage=sketch',
    );

    expect(buildChapterProductionUrl('ws-1', 'ser-1')).toBe(
      '/workspaces/ws-1/series/ser-1/production',
    );

    expect(
      buildSeriesBibleEntityUrl('ws-1', 'ser-1', {
        tab: 'characters',
        entityId: 'ent-1',
      }),
    ).toBe('/workspaces/ws-1/series/ser-1/bible?tab=characters&entityId=ent-1');
  });
});
