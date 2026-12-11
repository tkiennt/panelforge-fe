import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminService, type WorkspaceAiConfigDto } from '@/services/admin.service';
import { ProducerTranslationQuota } from './ProducerTranslationQuota';

function renderWithQuery(node: React.ReactNode) {
  return render(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);
}

describe('Producer translation controls', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the shared token balance once while listing each provider separately', () => {
    renderWithQuery(
      <ProducerTranslationQuota
        workspaceId='studio-1'
        usage={{
          workspaceId: 'studio-1',
          storage: { used: 0, quota: 0, isUnlimited: true, percentUsed: null },
          aiTokens: null,
          images: null,
          translationCharacters: {
            used: 0,
            reserved: 0,
            quota: null,
            remaining: 0,
            exhausted: true,
          },
          translationTokens: { used: 10, reserved: 5, quota: 25, remaining: 10, exhausted: false },
          translationProviderUsage: [
            { provider: 'Gemini', meter: 'TranslationTokens', used: 10, reserved: 0 },
            { provider: 'OpenAI', meter: 'TranslationTokens', used: 0, reserved: 5 },
          ],
        }}
      />,
    );
    expect(screen.getAllByText('Còn 10 / 25')).toHaveLength(1);
    expect(screen.getByText('Gemini · Token')).toBeInTheDocument();
    expect(screen.getByText('OpenAI · Token')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
