import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { NeedsYouPanel } from '@/shared/features/needs-you/NeedsYouPanel';
import {
  BulletBar,
  DashboardEmptyState,
  DashboardErrorState,
  KpiCard,
  Panel,
  PhaseBar,
  SegTabPanel,
  SegTabs,
} from './index';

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

  it('keeps a zero still instead of spinning a full lap', () => {
    const { container } = render(<KpiCard label='Lượt đọc' value={0} />);
    const col = container.querySelector<HTMLElement>('.u426-col');
    expect(col?.style.getPropertyValue('--d')).toBe('0');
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

describe('bullet bar (#163)', () => {
  it('places the target mark on the scale and labels the value for screen readers', () => {
    render(
      <BulletBar
        segments={[
          { value: 9, className: 'bg-amber-500' },
          { value: 3, className: 'bg-rose-500' },
        ]}
        target={8}
        max={16}
        label='12 việc, ngưỡng 8'
      />,
    );
    expect(screen.getByRole('img', { name: '12 việc, ngưỡng 8' })).toBeDefined();
    expect(screen.getByTestId('bullet-bar-target').style.left).toBe('50%');
  });
});

describe('sliding segmented tabs (#047)', () => {
  const items = [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ];

  it('draws one thumb only when sliding is on', () => {
    const { rerender } = render(
      <SegTabs items={items} value='a' onChange={() => {}} aria-label='Kỳ' />,
    );
    expect(screen.queryByTestId('segtabs-thumb')).toBeNull();
    rerender(<SegTabs sliding items={items} value='a' onChange={() => {}} aria-label='Kỳ' />);
    expect(screen.getByTestId('segtabs-thumb')).toBeDefined();
    expect(screen.getByRole('tab', { name: 'A' }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('needs-you all done (#093)', () => {
  const labels = { title: 'Việc', empty: 'Xong hết', showAll: 'Tất cả', showLess: 'Bớt' };
  const item = { id: '1', severity: 'warn' as const, title: 'Duyệt Ch.2' };
  const renderPanel = (items: (typeof item)[]) => (
    <MemoryRouter>
      <NeedsYouPanel emphasis items={items} isLoading={false} labels={labels} />
    </MemoryRouter>
  );

  it('does not celebrate a list that loaded empty', () => {
    const { container } = render(renderPanel([]));
    expect(screen.getByText('Xong hết')).toBeDefined();
    expect(container.querySelector('.u093[data-play]')).toBeNull();
  });

  it('celebrates once the last item is cleared', () => {
    const { container, rerender } = render(renderPanel([item]));
    expect(container.querySelector('[data-tone="attention"]')).not.toBeNull();
    rerender(renderPanel([]));
    expect(container.querySelector('.u093[data-play="true"]')).not.toBeNull();
  });
});

describe('SegTabs switching (#047, #416)', () => {
  const items = [
    { id: 'pre', label: 'Tiền sản xuất' },
    { id: 'script', label: 'Kịch bản' },
    { id: 'read', label: 'Đọc chương' },
  ];

  it('reserves the bold width of every label so tabs do not shift', () => {
    render(<SegTabs items={items} value='pre' onChange={vi.fn()} aria-label='Tab' />);
    const label = screen.getByRole('tab', { name: 'Kịch bản' }).querySelector('[data-label]');
    expect(label?.getAttribute('data-label')).toBe('Kịch bản');
  });

  it('glides the panel in from the side the selection moved to', () => {
    const order = items.map((i) => i.id);
    const { rerender, container } = render(
      <SegTabPanel value='script' order={order}>
        <p>Kịch bản</p>
      </SegTabPanel>,
    );
    const panel = () => container.querySelector<HTMLElement>('.u416p')!;
    expect(panel().getAttribute('data-moved')).toBe('false');

    rerender(
      <SegTabPanel value='read' order={order}>
        <p>Đọc</p>
      </SegTabPanel>,
    );
    expect(panel().getAttribute('data-moved')).toBe('true');
    expect(panel().style.getPropertyValue('--d')).toBe('1');

    rerender(
      <SegTabPanel value='pre' order={order}>
        <p>Tiền</p>
      </SegTabPanel>,
    );
    expect(panel().style.getPropertyValue('--d')).toBe('-1');
  });
});
