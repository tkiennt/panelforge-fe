import React, { useEffect, useState } from 'react';
import { Navigate, useParams, useSearchParams } from 'react-router-dom';
import { publisherService } from '@/services/publisher.service';
import { RouteFallback } from '@/shared/components/RouteFallback';
import { publisherPaths } from '../lib/publisherPaths';

export type PublisherLegacyTarget =
  | 'queue'
  | 'overview'
  | 'revenue'
  | 'series'
  | 'seriesRevenue'
  | 'chapter'
  | 'workspaceRevenue'
  | 'workspaceReaders';

/**
 * Spec Q44: cổng `/publisher/*` cũ chuyển 1 bước sang màn tương ứng trong Studio.
 * Đường dẫn có series lấy Studio từ series; không có thì dùng Studio duy nhất của Publisher,
 * có từ hai Studio trở lên thì về danh bạ studio (cấp 1).
 */
export const PublisherLegacyRedirect: React.FC<{ target: PublisherLegacyTarget }> = ({
  target,
}) => {
  const { seriesId, chapterId, workspaceId: routeWorkspaceId } = useParams();
  const [search] = useSearchParams();
  const [resolved, setResolved] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const withQuery = (path: string) => (search.toString() ? `${path}?${search}` : path);
    const go = (path: string) => !cancelled && setResolved(path);

    if (routeWorkspaceId) {
      go(
        target === 'workspaceReaders'
          ? publisherPaths.readerStats(routeWorkspaceId)
          : publisherPaths.revenue(routeWorkspaceId),
      );
    } else if (seriesId) {
      publisherService
        .getSeriesDetail(seriesId)
        .then((detail) => {
          const ws = detail.workspaceId;
          if (target === 'chapter' && chapterId)
            go(withQuery(publisherPaths.chapter(ws, seriesId, chapterId)));
          else if (target === 'seriesRevenue')
            go(withQuery(publisherPaths.seriesRevenue(ws, seriesId)));
          else go(publisherPaths.series(ws, seriesId));
        })
        .catch(() => go('/workspaces'));
    } else {
      publisherService
        .getWorkspaces()
        .then((list) => {
          if (list.length !== 1) return go('/workspaces');
          const ws = list[0].id;
          go(
            target === 'queue'
              ? publisherPaths.queue(ws)
              : target === 'revenue'
                ? publisherPaths.revenue(ws)
                : publisherPaths.overview(ws),
          );
        })
        .catch(() => go('/workspaces'));
    }
    return () => {
      cancelled = true;
    };
  }, [target, seriesId, chapterId, routeWorkspaceId, search]);

  return resolved ? <Navigate to={resolved} replace /> : <RouteFallback />;
};
