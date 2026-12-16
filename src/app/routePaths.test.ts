import { describe, expect, it } from 'vitest';
import {
  buildArtistTaskGridUrl,
  buildBibleUrl,
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildRoleChapterReaderUrl,
  buildScriptReviewUrl,
  buildSeriesOverviewUrl,
  buildSeriesReviewQueueUrl,
  buildSeriesWorkBoardUrl,
  buildStudioBoardUrl,
  buildStudioOverviewUrl,
  buildStudioScheduleUrl,
} from './routePaths';

describe('canonical studio routes', () => {
  it('builds the studio and series overviews of the studio › series hierarchy', () => {
    expect(buildStudioOverviewUrl('ws-1')).toBe('/workspaces/ws-1');
    expect(buildSeriesOverviewUrl('ws-1', 'ser-1')).toBe('/workspaces/ws-1/series/ser-1/overview');
    expect(buildSeriesOverviewUrl('workspace 1', 'series/1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/overview',
    );
  });

  it('builds the studio board, review queue and schedule', () => {
    expect(buildStudioBoardUrl('ws-1')).toBe('/workspaces/ws-1/board');
    expect(buildStudioBoardUrl('ws-1', { seriesId: 'ser-1', flags: 'overdue' })).toBe(
      '/workspaces/ws-1/board?series=ser-1&flags=overdue',
    );
    expect(buildEditorReviewQueueUrl('ws-1')).toBe('/workspaces/ws-1/review-queue');
    expect(buildEditorReviewQueueUrl('ws-1', 'ser-1')).toBe(
      '/workspaces/ws-1/review-queue?series=ser-1',
    );
    expect(buildSeriesReviewQueueUrl('ws-1', 'ser-1')).toBe(
      '/workspaces/ws-1/series/ser-1/review-queue',
    );
    expect(buildStudioScheduleUrl('ws-1', { view: 'release' })).toBe(
      '/workspaces/ws-1/schedule?view=release',
    );
    expect(buildStudioScheduleUrl('ws-1', { seriesId: 'ser-1' })).toBe(
      '/workspaces/ws-1/schedule?series=ser-1',
    );
  });
});

describe('canonical series routes', () => {
  it('keeps the selected chapter across the production flow', () => {
    expect(buildSeriesWorkBoardUrl('ws-1', 'ser-1', { chapterId: 'ch-1' })).toBe(
      '/workspaces/ws-1/series/ser-1/work?chapter=ch-1',
    );
    expect(buildScriptReviewUrl('workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/production?chapter=chapter%3F1&tab=script',
    );
    expect(buildRoleChapterReaderUrl('writer', 'workspace 1', 'series/1', 'chapter?1')).toBe(
      '/workspaces/workspace%201/series/series%2F1/writer/chapters/chapter%3F1/reader',
    );
    expect(buildArtistTaskGridUrl('ws-1', 'ser-1', 'ch-1')).toBe(
      '/workspaces/ws-1/series/ser-1/production?chapter=ch-1&tab=grid',
    );
    expect(
      buildChapterProductionUrl('ws-1', 'ser-1', {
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
  });

  it('links Bible entries by entry id', () => {
    expect(buildBibleUrl('ws-1', 'ser-1', { entry: 'ent-1' })).toBe(
      '/workspaces/ws-1/series/ser-1/bible?entry=ent-1',
    );
  });

  it('opens the Bible workbench at a revision for every role (TASK-44.10)', () => {
    expect(buildBibleUrl('ws-1', 'ser-1', { workbench: 'ent-1', revisionId: 'rev-2' })).toBe(
      '/workspaces/ws-1/series/ser-1/bible?workbench=ent-1&revisionId=rev-2',
    );
    expect(buildBibleUrl('ws-1', 'ser-1', { workbench: 'ent-1', revisionId: null })).toBe(
      '/workspaces/ws-1/series/ser-1/bible?workbench=ent-1',
    );
    expect(buildBibleUrl('ws-1', 'ser-1', { revisionId: 'rev-2' })).toBe(
      '/workspaces/ws-1/series/ser-1/bible',
    );
  });
});
