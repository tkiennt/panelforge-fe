export const paymentsKey = (workspaceId: string | null) =>
  ['payments', workspaceId ?? 'platform'] as const;

export const studioBankAccountKey = (workspaceId: string) =>
  ['workspace', workspaceId, 'payments', 'bank-account'] as const;
