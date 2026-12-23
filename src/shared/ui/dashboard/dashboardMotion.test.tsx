import { StrictMode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { NeedsYouPanel } from '@/shared/features/needs-you/NeedsYouPanel';
import {
  BulletBar,
  DashboardErrorState,
  KpiCard,
  Panel,
  PhaseBar,
  SegTabPanel,
  SegTabs,
} from './index';

describe('KpiCard number', () => {
  it('shows numbers as static fixed-width digits', () => {
    render(<KpiCard label='Chương' value={1204} />);
    const n = screen.getByText('1204');
    expect(n.className).toContain('tabular-nums');
  });

  it('renders placeholders as-is', () => {
    render(<KpiCard label='Chương' value='—' />);
    expect(screen.getByText('—').className).not.toContain('tabular-nums');
  });
});

describe('skeleton', () => {
  it('shows pulsing bones while loading, then the content', () => {
    const { rerender } = render(<KpiCard label='Thành viên' value='12' loading />);
    const skeleton = screen.getByTestId('kpi-card-skeleton');
    expect(skeleton.firstElementChild?.className).toContain('animate-pulse');
    expect(screen.queryByText('12')).toBeNull();

    rerender(<KpiCard label='Thành viên' value='12' />);
    expect(screen.queryByTestId('kpi-card-skeleton')).toBeNull();
    expect(screen.getByText('12')).toBeDefined();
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

describe('PhaseBar', () => {
  it('splits the track into thirds in percent mode', () => {
    render(<PhaseBar phases={[100, 50, 0]} />);
    const segs = screen.getByRole('progressbar').children as HTMLCollectionOf<HTMLElement>;
    expect(segs[0].style.width).toBe(`${100 / 3}%`);
    expect(segs[1].style.width).toBe(`${50 / 3}%`);
  });

  it('draws an empty track when every count is zero', () => {
    render(<PhaseBar mode='counts' phases={[0, 0, 0]} />);
    const segs = screen.getByRole('progressbar').children as HTMLCollectionOf<HTMLElement>;
    expect(Array.from(segs).map((el) => el.style.width)).toEqual(['0%', '0%', '0%']);
  });
});

// act() flushes React effects only when it exits, so each tick of the countdown needs its own act.
const tick = async (ms = 1000) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe('DashboardErrorState', () => {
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

describe('bullet bar', () => {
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

  it('remounts the panel when the selected tab changes', () => {
    const order = items.map((i) => i.id);
    const { rerender, container } = render(
      <SegTabPanel value='script' order={order}>
        <p>Kịch bản</p>
      </SegTabPanel>,
    );
    const first = container.firstElementChild;
    rerender(
      <SegTabPanel value='read' order={order}>
        <p>Đọc</p>
      </SegTabPanel>,
    );
    expect(container.firstElementChild).not.toBe(first);
    expect(screen.getByText('Đọc')).toBeDefined();
  });
});
