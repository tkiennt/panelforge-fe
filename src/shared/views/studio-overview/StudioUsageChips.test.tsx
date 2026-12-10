import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { WorkspaceUsageDto } from '@/services/workspace.service';
import { StudioUsageChips } from './StudioUsageChips';

const GB = 1024 ** 3;

const usage = (storagePct: number, aiPct: number): WorkspaceUsageDto => ({
  workspaceId: 'ws',
  storage: {
    used: storagePct * 0.1 * GB,
    quota: 10 * GB,
    isUnlimited: false,
    percentUsed: storagePct,
  },
  aiTokens: { used: aiPct * 100, quota: 10_000, isUnlimited: false, percentUsed: aiPct },
  aiEnabled: true,
  images: null,
});

const renderChips = (u: WorkspaceUsageDto) =>
  render(
    <MemoryRouter>
      <StudioUsageChips usage={u} />
    </MemoryRouter>,
  );

describe('StudioUsageChips usage meters (#299)', () => {
  it('draws a meter per resource and stays quiet below 80%', () => {
    renderChips(usage(40, 10));
    expect(screen.getAllByRole('progressbar')).toHaveLength(2);
    expect(screen.queryByTestId('studio-usage-near-limit')).toBeNull();
  });

  it('warns past 80% and names the resources near their limit', () => {
    renderChips(usage(86, 97));
    const warning = screen.getByTestId('studio-usage-near-limit');
    expect(warning.textContent).toContain('86%');
    expect(warning.textContent).toContain('97%');
    expect(screen.getByTestId('studio-usage-storage').className).toContain('amber');
    expect(screen.getByTestId('studio-usage-ai').className).toContain('rose');
  });
});
