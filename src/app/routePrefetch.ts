const prefetched = new Set<string>();

function prefetchOnce(key: string, loader: () => Promise<unknown>) {
  if (prefetched.has(key)) return;
  prefetched.add(key);
  void loader().catch(() => {
    prefetched.delete(key);
  });
}

/** Prefetches the lazy JS chunk for a sidebar route on hover/focus so tab switches feel instant. */
export function prefetchRoute(href: string, role?: string) {
  const pathname = href.split('?')[0].replace(/\/+$/, '') || '/';
  const normalizedRole = (role ?? '').toUpperCase();

  if (pathname === '/workspaces') {
    prefetchOnce('WorkspaceListView', () => import('@/shared/views/WorkspaceListView'));
    return;
  }
  if (pathname === '/my-work' || pathname.endsWith('/my-work')) {
    if (normalizedRole === 'PUBLISHER') {
      prefetchOnce('PublisherDeskView', () => import('@/roles/publisher/views/PublisherDeskView'));
    } else {
      prefetchOnce('MyWorkHubView', () => import('@/shared/views/MyWorkHubView'));
    }
    return;
  }
  if (pathname === '/notifications') {
    prefetchOnce('NotificationCenterView', () => import('@/shared/views/NotificationCenterView'));
    return;
  }
  if (pathname === '/profile') {
    prefetchOnce('UserProfileView', () => import('@/shared/views/UserProfileView'));
    return;
  }
  if (pathname === '/admin') {
    prefetchOnce('AdminDashboard', () => import('@/roles/admin/views/AdminDashboard'));
    return;
  }

  // Studio-level home: /workspaces/:id
  if (/^\/workspaces\/[^/]+$/.test(pathname)) {
    if (normalizedRole === 'EDITOR') {
      prefetchOnce(
        'EditorStudioOverview',
        () => import('@/roles/editor/views/studio/EditorStudioOverview'),
      );
    } else if (normalizedRole === 'PUBLISHER') {
      prefetchOnce(
        'PublisherSeriesCatalogView',
        () => import('@/roles/publisher/views/PublisherSeriesCatalogView'),
      );
    } else {
      prefetchOnce('StudioOverviewView', () => import('@/shared/views/StudioOverviewView'));
    }
    return;
  }

  const isSeriesPath = /\/series\/[^/]+/.test(pathname);
  const tail = pathname.split('/').pop() ?? '';

  if (tail === 'board' || tail === 'work') {
    prefetchOnce('TaskBoard', () => import('@/shared/features/task-board/TaskBoard'));
    return;
  }
  if (tail === 'schedule') {
    prefetchOnce('StudioScheduleView', () => import('@/roles/producer/views/StudioScheduleView'));
    return;
  }
  if (tail === 'members') {
    prefetchOnce('StudioMembersView', () => import('@/roles/producer/views/StudioMembersView'));
    return;
  }
  if (tail === 'review-queue') {
    prefetchOnce(
      'EditorReviewQueueView',
      () => import('@/roles/editor/views/studio/EditorReviewQueueView'),
    );
    return;
  }
  if (tail === 'overview' && isSeriesPath) {
    if (normalizedRole === 'EDITOR') {
      prefetchOnce(
        'EditorSeriesOverview',
        () => import('@/roles/editor/views/series/EditorSeriesOverview'),
      );
    } else if (normalizedRole === 'PUBLISHER') {
      prefetchOnce(
        'PublisherSeriesDetailView',
        () => import('@/roles/publisher/views/PublisherSeriesDetailView'),
      );
    } else if (['WRITER', 'ARTIST', 'LETTERER'].includes(normalizedRole)) {
      prefetchOnce(
        'ContributorSeriesOverview',
        () => import('@/shared/features/contributor-series/ContributorSeriesOverview'),
      );
    } else {
      prefetchOnce('SeriesOverviewView', () => import('@/roles/producer/views/SeriesOverviewView'));
    }
    return;
  }
  if (tail === 'production' && isSeriesPath) {
    if (normalizedRole === 'EDITOR') {
      prefetchOnce(
        'EditorChapterProductionView',
        () => import('@/roles/editor/views/production/EditorChapterProductionView'),
      );
    } else if (['WRITER', 'ARTIST', 'LETTERER'].includes(normalizedRole)) {
      prefetchOnce(
        'ContributorChapterFrame',
        () => import('@/shared/features/production/ContributorChapterFrame'),
      );
    } else {
      prefetchOnce(
        'ChapterProductionView',
        () => import('@/roles/producer/views/ChapterProductionView'),
      );
    }
    return;
  }
  if (tail === 'bible') {
    if (normalizedRole === 'EDITOR' || normalizedRole === 'LETTERER') {
      prefetchOnce(
        'EditorSeriesBibleView',
        () => import('@/roles/editor/views/series/EditorSeriesBibleView'),
      );
    } else {
      prefetchOnce(
        'SeriesBibleView',
        () => import('@/shared/features/series-bible/SeriesBibleView'),
      );
    }
    return;
  }
  if (tail === 'crew') {
    if (normalizedRole === 'EDITOR') {
      prefetchOnce(
        'EditorSeriesCrewView',
        () => import('@/roles/editor/views/series/EditorSeriesCrewView'),
      );
    } else if (['WRITER', 'ARTIST', 'LETTERER'].includes(normalizedRole)) {
      prefetchOnce(
        'SeriesMembersView',
        () => import('@/shared/features/series-crew/SeriesMembersView'),
      );
    } else {
      prefetchOnce('SeriesCrewView', () => import('@/roles/producer/views/SeriesCrewView'));
    }
    return;
  }
  if (tail === 'revenue') {
    if (isSeriesPath) {
      if (normalizedRole === 'PUBLISHER') {
        prefetchOnce(
          'PublisherSeriesInsightsView',
          () => import('@/roles/publisher/views/PublisherSeriesInsightsView'),
        );
      } else {
        prefetchOnce('SeriesRevenueView', () => import('@/roles/producer/views/SeriesRevenueView'));
      }
    } else if (normalizedRole === 'PUBLISHER') {
      prefetchOnce(
        'PublisherRevenueView',
        () => import('@/roles/publisher/views/PublisherRevenueView'),
      );
    } else {
      prefetchOnce('StudioRevenueView', () => import('@/roles/producer/views/StudioRevenueView'));
    }
    return;
  }
  if (tail === 'settings') {
    if (isSeriesPath) {
      prefetchOnce('SeriesSettingsView', () => import('@/roles/producer/views/SeriesSettingsView'));
    } else {
      prefetchOnce('StudioSettingsView', () => import('@/roles/producer/views/StudioSettingsView'));
    }
    return;
  }
  if (tail === 'ai-images') {
    if (normalizedRole === 'EDITOR') {
      prefetchOnce(
        'EditorAiStudioView',
        () => import('@/roles/editor/views/ai-studio/EditorAiStudioView'),
      );
    } else {
      prefetchOnce('SeriesAiImagesView', () => import('@/roles/producer/views/SeriesAiImagesView'));
    }
    return;
  }
  if (tail === 'read') {
    prefetchOnce(
      'SeriesReaderView',
      () => import('@/shared/features/series-reader/SeriesReaderView'),
    );
  }
}
