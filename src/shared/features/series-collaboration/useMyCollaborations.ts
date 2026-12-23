import { useQuery } from '@tanstack/react-query';
import {
  seriesCollaborationService,
  type SeriesCollaborationDto,
} from '@/services/seriesCollaboration.service';

export const MY_COLLABORATIONS_KEY = ['series-collaborations', 'mine'] as const;

export const useMyCollaborations = () =>
  useQuery({
    queryKey: MY_COLLABORATIONS_KEY,
    queryFn: () => seriesCollaborationService.mine(),
    retry: false,
  });

/** COL-06: mỗi Series có nhiều nhất một đề nghị đang chờ hoặc đang hợp tác. */
export const openCollaborationOf = (list: SeriesCollaborationDto[], seriesId: string) =>
  list.find(
    (c) => c.sourceSeriesId === seriesId && (c.status === 'Active' || c.status === 'Pending'),
  );
