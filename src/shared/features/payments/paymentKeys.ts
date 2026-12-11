export const paymentsKey = (workspaceId: string | null) =>
  ['payments', workspaceId ?? 'platform'] as const;
