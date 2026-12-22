import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { seriesService } from '@/services/series.service';
import { workspaceService, CreateWorkspaceRequest } from '@/services/workspace.service';

export const WORKSPACE_QUERY_KEYS = {
  all: ['workspaces'] as const,
  detail: (id: string) => ['workspaces', id] as const,
  usage: (id: string) => ['workspaces', id, 'usage'] as const,
  members: (id: string) => ['workspaces', id, 'members'] as const,
  sessions: (id: string) => ['workspaces', id, 'sessions'] as const,
};

export function useMyWorkspaces() {
  return useQuery({
    queryKey: WORKSPACE_QUERY_KEYS.all,
    queryFn: () => workspaceService.getMyWorkspaces(),
  });
}

/** Mọi workspace của tài khoản, giữ trạng thái lỗi (bản `['workspaces', 'mine']` đổi lỗi thành []). */
export function useAccountWorkspaces() {
  return useQuery({
    queryKey: ['workspaces', 'mine', 'strict'],
    queryFn: () => workspaceService.fetchMyWorkspaces(),
    staleTime: 60 * 1000,
  });
}

/** Series của tôi ở mọi workspace. */
export function useAccountSeries(enabled = true) {
  return useQuery({
    queryKey: ['me', 'series', null],
    queryFn: () => seriesService.getMySeries(),
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useWorkspaceUsage(workspaceId?: string | null, isProducer = true) {
  return useQuery({
    queryKey: WORKSPACE_QUERY_KEYS.usage(workspaceId || ''),
    queryFn: () => workspaceService.getWorkspaceUsage(workspaceId!),
    enabled: !!workspaceId && isProducer,
  });
}

export function useWorkspaceMembers(workspaceId?: string | null) {
  return useQuery({
    queryKey: WORKSPACE_QUERY_KEYS.members(workspaceId || ''),
    queryFn: () => workspaceService.getMembers(workspaceId!),
    enabled: !!workspaceId,
  });
}

export function useCreateWorkspace() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (req: CreateWorkspaceRequest) => workspaceService.createWorkspace(req),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: WORKSPACE_QUERY_KEYS.all });
    },
  });
}

/**
 * COL-01: workspace trên URL có phải không gian viết riêng không. Dùng chung cache
 * `['workspaces', 'mine']` với AppShell và Tổng quan studio.
 */
export function useIsPersonalWorkspace(workspaceId?: string | null): boolean {
  const { data } = useQuery({
    queryKey: ['workspaces', 'mine'],
    queryFn: () => workspaceService.getMyWorkspaces(),
    enabled: Boolean(workspaceId),
    staleTime: 60 * 1000,
  });
  return data?.find((ws) => ws.id === workspaceId)?.kind === 'Personal';
}
