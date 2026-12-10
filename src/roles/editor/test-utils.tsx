import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import type { UseEditorQueueResult } from '@/roles/editor/hooks/useEditorQueue';
import type { SeriesDto } from '@/services/series.service';
import type {
  ChapterDto,
  ChapterReadinessDto,
  PagedResult,
  ReadinessCheckDto,
} from '@/services/chapter.service';

/** Kết quả `useEditorQueue` rỗng; test ghi đè trường cần thiết. */
export const makeEditorQueueResult = (
  overrides: Partial<UseEditorQueueResult> = {},
): UseEditorQueueResult => ({
  queue: [],
  waitingOnOthers: [],
  heldByOthers: [],
  countsByKind: {
    bible: 0,
    script: 0,
    pencil: 0,
    page: 0,
    resubmitted: 0,
    dispute: 0,
    translation: 0,
  },
  countsBySeries: {},
  countsByChapter: {},
  queueCountsBySeries: [],
  queueCountsByChapter: [],
  openChangeRequests: 0,
  resubmittedCount: 0,
  disputedCount: null,
  avgReviewHours: null,
  avgReviewHoursPrevWeek: null,
  processedByDay: [],
  errors: {},
  isLoading: false,
  isError: false,
  error: null,
  refetch: vi.fn(),
  ...overrides,
});

export const makeSeries = (overrides: Partial<SeriesDto> & { id: string }): SeriesDto => ({
  workspaceId: 'ws-1',
  title: overrides.id,
  readingDirection: 'RightToLeft',
  genre: 'Action',
  format: 'Manga',
  createdAt: '2026-01-01T00:00:00Z',
  chaptersCount: 0,
  originalLanguage: 'vi',
  releaseLanguages: ['vi'],
  ...overrides,
});

export const makeChapter = (overrides: Partial<ChapterDto> & { id: string }): ChapterDto => ({
  seriesId: 'ser-1',
  chapterNumber: 1,
  title: null,
  versionVector: 1,
  createdAt: '2026-11-01T00:00:00Z',
  scenesCount: 0,
  pagesCount: 24,
  status: 'InProduction',
  ...overrides,
});

export const paged = <T,>(items: T[]): PagedResult<T> => ({
  items,
  totalCount: items.length,
  pageIndex: 1,
  pageSize: 100,
  totalPages: 1,
});

export const makeCheck = (
  group: string,
  passed: boolean,
  code = `${group}_CHECK`,
): ReadinessCheckDto => ({
  code,
  group,
  label: code,
  passed,
  mandatory: true,
  statusText: passed ? 'OK' : 'Thiếu',
});

export const makeReadiness = (
  overrides: Partial<ChapterReadinessDto> & { chapterId: string },
): ChapterReadinessDto => ({
  seriesId: 'ser-1',
  chapterNumber: 1,
  chapterTitle: '',
  chapterStatus: 'PreProduction',
  isHandedOff: false,
  status: 'NOT_READY',
  canStartProduction: false,
  checks: [],
  blockers: [],
  warnings: [],
  summary: { required: 0, passed: 0, remaining: 0 },
  script: {
    scriptStatus: 'Draft',
    isScriptFrozen: false,
    hasUnpushedDraftChanges: false,
    sceneCount: 0,
    pageCount: 0,
    panelCount: 0,
    lineCount: 0,
    unresolvedCommentsCount: 0,
    openFindingsCount: 0,
  },
  bible: {
    requiredTotal: 0,
    readyCount: 0,
    missingDefinitionCount: 0,
    missingArtCount: 0,
    pendingApprovalCount: 0,
    reworkCount: 0,
    crowdOptionalCount: 0,
    nonVisualReadyCount: 0,
    byCategory: [],
  },
  production: {
    totalTasks: 0,
    approvedTasks: 0,
    submittedTasks: 0,
    inProgressTasks: 0,
    reworkTasks: 0,
    unassignedTasks: 0,
    overdueTasks: 0,
    taskProgressPercent: 0,
    totalPages: 0,
    completedPages: 0,
    pageProgressPercent: 0,
    totalPanels: 0,
    approvedPanels: 0,
    panelProgressPercent: 0,
    stages: [],
  },
  evaluatedAt: '2026-11-30T00:00:00Z',
  ...overrides,
});

/** Hiện pathname + search hiện tại để kiểm điều hướng. */
export const LocationProbe: React.FC = () => {
  const location = useLocation();
  return <div data-testid='location'>{`${location.pathname}${location.search}`}</div>;
};

export const renderWithProviders = (
  ui: React.ReactElement,
  { path, url }: { path: string; url: string },
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route
              path={path}
              element={
                <>
                  {ui}
                  <LocationProbe />
                </>
              }
            />
            <Route path='*' element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { ...utils, queryClient };
};
