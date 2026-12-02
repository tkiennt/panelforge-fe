import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardEmptyState, DashboardErrorState, KpiCard, Panel, PhaseBar } from './index';

describe('KpiCard odometer (#426)', () => {
  it('keeps the plain number as text and rolls digit columns to it', () => {
    const { container } = render(<KpiCard label='Chương' value={1204} />);
    expect(screen.getByText('1204')).toBeDefined();
    const cols = container.querySelectorAll<HTMLElement>('.u426-col');
    expect(cols).toHaveLength(4);
    expect(cols[0].style.getPropertyValue('--d')).toBe('11');
    expect(cols[3].style.getPropertyValue('--d')).toBe('14');
  });

  it('rolls numbers already formatted as strings', () => {
    const { container } = render(<KpiCard label='Token' value='1.250' />);
    expect(screen.getByText('1.250')).toBeDefined();
    expect(container.querySelectorAll('.u426-col')).toHaveLength(4);
    expect(container.querySelector('.u426-sep')?.getAttribute('data-c')).toBe('.');
  });

  it('renders placeholders as-is', () => {
    const { container } = render(<KpiCard label='Chương' value='—' />);
    expect(container.querySelector('.u426-n')).toBeNull();
    expect(screen.getByText('—')).toBeDefined();
  });
});

describe('skeleton (#439)', () => {
  it('shows bones while loading and fades content in afterwards', () => {
    const { rerender } = render(<KpiCard label='Thành viên' value='12' loading />);
    expect(screen.getByTestId('kpi-card-skeleton')).toBeDefined();
    expect(screen.queryByText('12')).toBeNull();

    rerender(<KpiCard label='Thành viên' value='12' />);
    expect(screen.queryByTestId('kpi-card-skeleton')).toBeNull();
    expect(screen.getByText('12').closest('.u439-in')).not.toBeNull();
  });

  it('does not fade in a card that never loaded', () => {
    render(<KpiCard label='Thành viên' value='12' />);
    expect(screen.getByText('12').closest('.u439-in')).toBeNull();
  });

  it('replaces the panel body with skeleton rows', () => {
    render(
      <Panel title='Tiến độ' loading skeletonRows={4}>
        <p>Nội dung</p>
      </Panel>,
    );
    expect(screen.getByText('Tiến độ')).toBeDefined();
    expect(screen.getByTestId('panel-skeleton').children).toHaveLength(4);
    expect(screen.queryByText('Nội dung')).toBeNull();
  });
});

describe('PhaseBar segments (#472)', () => {
  it('staggers segments and starts them once in view', () => {
    const { container } = render(<PhaseBar phases={[100, 50, 0]} />);
    const segs = container.querySelectorAll<HTMLElement>('.u472-s');
    expect(segs[1].style.getPropertyValue('--u472-i')).toBe('1');
    expect(container.querySelector('.u472-bar')?.getAttribute('data-in')).toBe('true');
  });
});

describe('DashboardEmptyState (#440)', () => {
  it('drops the page into the folder and calls the action', () => {
    const onAction = vi.fn();
    render(
      <DashboardEmptyState title='Chưa có series' actionLabel='Tạo series' onAction={onAction} />,
    );
    const root = screen.getByTestId('dashboard-empty-state');
    expect(root.getAttribute('data-done')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo series' }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(root.getAttribute('data-done')).toBe('true');
  });
});

// act() flushes React effects only when it exits, so each tick of the countdown needs its own act.
const tick = async (ms = 1000) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('DashboardErrorState (#090)', () => {
  afterEach(() => vi.useRealTimers());

  it('retries automatically after the countdown and plugs in on success', async () => {
    vi.useFakeTimers();
    const onRetry = vi.fn().mockResolvedValue(undefined);
    render(<DashboardErrorState onRetry={onRetry} autoRetrySeconds={2} />);
    const root = screen.getByTestId('dashboard-error-state');
    expect(root.getAttribute('data-s')).toBe('wait');

    await tick();
    await tick();
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(root.getAttribute('data-s')).toBe('try');

    await tick();
    expect(root.getAttribute('data-s')).toBe('ok');
  });

  it('bounces back and doubles the wait when the retry fails', async () => {
    vi.useFakeTimers();
    const onRetry = vi.fn().mockRejectedValue(new Error('503'));
    render(<DashboardErrorState onRetry={onRetry} autoRetrySeconds={3} />);
    fireEvent.click(screen.getByRole('button'));

    await tick();
    const root = screen.getByTestId('dashboard-error-state');
    expect(root.getAttribute('data-s')).toBe('wait');
    expect(root.getAttribute('data-zap')).toBe('true');
    expect(screen.getByTestId('dashboard-error-status').textContent).toContain('6');
  });

  it('still records the result under StrictMode double-mounting', async () => {
    vi.useFakeTimers();
    const onRetry = vi.fn().mockResolvedValue(undefined);
    render(
      <StrictMode>
        <DashboardErrorState onRetry={onRetry} autoRetrySeconds={0} />
      </StrictMode>,
    );
    fireEvent.click(screen.getByRole('button'));
    await tick();
    expect(screen.getByTestId('dashboard-error-state').getAttribute('data-s')).toBe('ok');
  });
});
