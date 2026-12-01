import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  StageStackBar,
  StageLegend,
  KpiRow,
  KpiCard,
  AvatarInitials,
  extractInitials,
  getAvatarColor,
  fmt,
  money,
  mil,
  formatDate,
  formatDateTime,
  formatWeek,
  formatMonth,
  formatMonthLabel,
  formatRelativeWait,
  PhasePill,
  StatusPill,
  PhaseBar,
  SegTabs,
  FilterChips,
  WaitChip,
  BarChart,
  StackedBarChart,
  LineChart,
  HBarList,
  chapterStatusToPhase,
} from './index';

describe('StageStackBar & StageLegend', () => {
  it('renders segments in correct order: Xong -> Chờ duyệt -> Đang làm -> Cần sửa -> Chưa làm', () => {
    render(
      <StageStackBar
        label='Chương 1'
        stages={{
          done: 10,
          review: 5,
          doing: 3,
          fix: 2,
          todo: 5,
        }}
      />,
    );

    const track = screen.getByTestId('stage-stack-track');
    const segments = track.querySelectorAll('[data-status]');
    expect(segments.length).toBe(5);

    expect(segments[0].getAttribute('data-status')).toBe('done');
    expect(segments[1].getAttribute('data-status')).toBe('review');
    expect(segments[2].getAttribute('data-status')).toBe('doing');
    expect(segments[3].getAttribute('data-status')).toBe('fix');
    expect(segments[4].getAttribute('data-status')).toBe('todo');

    // Total = 25, done = 10 -> 40%
    expect(screen.getByText('40%')).toBeDefined();
  });

  it('renders "Chưa có việc" when total is 0', () => {
    render(
      <StageStackBar
        label='Chương 2'
        stages={{
          done: 0,
          review: 0,
          doing: 0,
          fix: 0,
          todo: 0,
        }}
      />,
    );

    expect(screen.getByText('Chưa có việc')).toBeDefined();
    expect(screen.getByText('-')).toBeDefined();
  });

  it('omits segments with 0 count while preserving order', () => {
    render(
      <StageStackBar
        label='Chương 3'
        stages={{
          done: 5,
          review: 0,
          doing: 5,
          fix: 0,
          todo: 0,
        }}
      />,
    );

    const track = screen.getByTestId('stage-stack-track');
    const segments = track.querySelectorAll('[data-status]');
    expect(segments.length).toBe(2);
    expect(segments[0].getAttribute('data-status')).toBe('done');
    expect(segments[1].getAttribute('data-status')).toBe('doing');
    expect(screen.getByText('50%')).toBeDefined();
  });

  it('renders StageLegend with all 5 statuses and suffix', () => {
    render(<StageLegend />);
    expect(screen.getByText('Xong')).toBeDefined();
    expect(screen.getByText('Chờ duyệt')).toBeDefined();
    expect(screen.getByText('Đang làm')).toBeDefined();
    expect(screen.getByText('Cần sửa')).toBeDefined();
    expect(screen.getByText('Chưa làm')).toBeDefined();
    expect(screen.getByText('% = đã xong')).toBeDefined();
  });
});

describe('KpiRow & KpiCard', () => {
  it('automatically sets columns based on card count (< 4 dồn cột)', () => {
    const { rerender } = render(
      <KpiRow>
        <KpiCard label='Thẻ 1' value='10' />
      </KpiRow>,
    );
    expect(screen.getByTestId('kpi-row').className).toContain('grid-cols-1');

    rerender(
      <KpiRow>
        <KpiCard label='Thẻ 1' value='10' />
        <KpiCard label='Thẻ 2' value='20' />
      </KpiRow>,
    );
    expect(screen.getByTestId('kpi-row').className).toContain('grid-cols-2');

    rerender(
      <KpiRow>
        <KpiCard label='Thẻ 1' value='10' />
        <KpiCard label='Thẻ 2' value='20' />
        <KpiCard label='Thẻ 3' value='30' />
      </KpiRow>,
    );
    expect(screen.getByTestId('kpi-row').className).toContain('grid-cols-3');

    rerender(
      <KpiRow>
        <KpiCard label='Thẻ 1' value='10' />
        <KpiCard label='Thẻ 2' value='20' />
        <KpiCard label='Thẻ 3' value='30' />
        <KpiCard label='Thẻ 4' value='40' />
      </KpiRow>,
    );
    expect(screen.getByTestId('kpi-row').className).toContain('grid-cols-4');
  });

  it('renders KpiCard subValue, subLine, and progress bar', () => {
    render(
      <KpiCard
        label='Tiến độ'
        value='48'
        subValue='/ 64'
        subLine='Hoàn thành tốt'
        subLineTone='ok'
        bar={{ value: 48, max: 64, tone: 'ok' }}
      />,
    );

    expect(screen.getByText('Tiến độ')).toBeDefined();
    expect(screen.getByText('48')).toBeDefined();
    expect(screen.getByText('/ 64')).toBeDefined();
    expect(screen.getByText('Hoàn thành tốt')).toBeDefined();
    expect(screen.getByRole('progressbar')).toBeDefined();
  });
});

describe('AvatarInitials', () => {
  it('takes the first letter of each word and keeps the last 2 characters', () => {
    expect(extractInitials('Trung Kiên')).toBe('TK');
    expect(extractInitials('Nguyễn Văn An')).toBe('VA');
    expect(extractInitials('Kiên')).toBe('K');
    expect(extractInitials('John Robert Doe')).toBe('RD');
    expect(extractInitials('')).toBe('');
  });

  it('returns consistent stable colors by id/name', () => {
    const color1 = getAvatarColor('user-123');
    const color2 = getAvatarColor('user-123');
    const color3 = getAvatarColor('user-456');

    expect(color1).toBe(color2);
    expect(typeof color1).toBe('string');
    expect(color1.startsWith('bg-')).toBe(true);
    expect(typeof color3).toBe('string');
  });

  it('renders initials and fallback img when src provided', () => {
    const { rerender } = render(<AvatarInitials id='u1' name='Trung Kiên' />);
    expect(screen.getByText('TK')).toBeDefined();

    rerender(<AvatarInitials id='u1' name='Trung Kiên' src='https://example.com/avatar.png' />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('https://example.com/avatar.png');
    expect(img.getAttribute('alt')).toBe('Trung Kiên');
  });
});

describe('Format functions', () => {
  it('fmt formats numbers with locale separator', () => {
    const res = fmt(18400, 'vi-VN');
    expect(res.replace(/\s/g, '.')).toContain('18.400');
    expect(fmt(0)).toBe('0');
  });

  it('money formats integers and appends ₫', () => {
    const res = money(9200000, 'vi-VN');
    expect(res).toContain('9.200.000');
    expect(res).toContain('₫');
  });

  it('mil formats millions with max 1 decimal and "tr"', () => {
    expect(mil(71000000, 'vi-VN')).toBe('71 tr');
    expect(mil(1200000, 'vi-VN')).toBe('1,2 tr');
    expect(mil(500000, 'vi-VN')).toBe('0,5 tr');
    expect(mil(0, 'vi-VN')).toBe('0 tr');
  });

  it('formatDate formats as dd/MM', () => {
    const d = new Date(2026, 11, 6); // 06/12
    expect(formatDate(d)).toBe('06/12');
  });

  it('formatDateTime formats as dd/MM HH:mm', () => {
    const d = new Date(2026, 10, 28, 14, 20); // 28/11 14:20
    expect(formatDateTime(d)).toBe('28/11 14:20');
  });

  it('formatWeek formats as T<ISO week>', () => {
    const d = new Date(Date.UTC(2026, 10, 28)); // late November
    const week = formatWeek(d);
    expect(week.startsWith('T')).toBe(true);
    expect(parseInt(week.slice(1), 10)).toBeGreaterThan(40);
  });

  it('formatMonth and formatMonthLabel', () => {
    expect(formatMonth(11)).toBe('T11');
    expect(formatMonth(6)).toBe('T6');
    expect(formatMonthLabel(11, 'vi-VN')).toBe('Tháng 11');
    expect(formatMonthLabel(11, 'en-US')).toBe('Month 11');
  });

  it('formatRelativeWait formats relative waiting time', () => {
    const now = new Date(2026, 10, 29, 12, 0, 0);

    const m25 = new Date(2026, 10, 29, 11, 35, 0); // 25 mins ago
    expect(formatRelativeWait(m25, now, 'vi-VN')).toBe('chờ 25 phút');

    const h5 = new Date(2026, 10, 29, 7, 0, 0); // 5 hours ago
    expect(formatRelativeWait(h5, now, 'vi-VN')).toBe('chờ 5 giờ');

    const d2 = new Date(2026, 10, 27, 12, 0, 0); // 2 days ago
    expect(formatRelativeWait(d2, now, 'vi-VN')).toBe('chờ 2 ngày');
  });
});

describe('PhasePill & chapterStatusToPhase', () => {
  it('maps ChapterStatus correctly to 4 phases', () => {
    expect(chapterStatusToPhase('PreProduction')).toBe('preProduction');
    expect(chapterStatusToPhase('InProduction')).toBe('production');
    expect(chapterStatusToPhase('ChapterApproved')).toBe('postProduction');
    expect(chapterStatusToPhase('HandedOffAndPublished')).toBe('published');
    expect(chapterStatusToPhase({ status: 'InProduction' })).toBe('production');
  });

  it('renders PhasePill with full and short labels', () => {
    const { rerender } = render(<PhasePill chapterStatus='PreProduction' variant='full' />);
    expect(screen.getByText('Tiền sản xuất')).toBeDefined();

    rerender(<PhasePill chapterStatus='PreProduction' variant='short' />);
    expect(screen.getByText('Tiền SX')).toBeDefined();

    rerender(<PhasePill chapterStatus='InProduction' variant='short' />);
    expect(screen.getByText('Sản xuất')).toBeDefined();

    rerender(<PhasePill chapterStatus='ChapterApproved' variant='short' />);
    expect(screen.getByText('Hậu kỳ')).toBeDefined();

    rerender(<PhasePill chapterStatus='HandedOffAndPublished' variant='short' />);
    expect(screen.getByText('Đã phát hành')).toBeDefined();
  });
});

describe('SegTabs & FilterChips keyboard control', () => {
  it('SegTabs supports ArrowRight, ArrowLeft, Home, End navigation', () => {
    function Harness() {
      const [tab, setTab] = useState('tab1');
      return (
        <SegTabs
          aria-label='Danh mục'
          value={tab}
          onChange={setTab}
          items={[
            { id: 'tab1', label: 'Tất cả', count: 12 },
            { id: 'tab2', label: 'Chờ duyệt', count: 4 },
            { id: 'tab3', label: 'Đang làm' },
          ]}
        />
      );
    }

    render(<Harness />);

    const tab1 = screen.getByRole('tab', { name: /Tất cả/ });
    const tab2 = screen.getByRole('tab', { name: /Chờ duyệt/ });
    const tab3 = screen.getByRole('tab', { name: /Đang làm/ });

    expect(tab1.getAttribute('aria-selected')).toBe('true');
    expect(tab1.getAttribute('tabIndex')).toBe('0');
    expect(tab2.getAttribute('aria-selected')).toBe('false');
    expect(tab2.getAttribute('tabIndex')).toBe('-1');

    // ArrowRight moves to tab2
    fireEvent.keyDown(tab1, { key: 'ArrowRight' });
    expect(tab2.getAttribute('aria-selected')).toBe('true');

    // ArrowRight moves to tab3
    fireEvent.keyDown(tab2, { key: 'ArrowRight' });
    expect(tab3.getAttribute('aria-selected')).toBe('true');

    // End moves to last tab (tab3)
    fireEvent.keyDown(tab3, { key: 'Home' });
    expect(tab1.getAttribute('aria-selected')).toBe('true');

    // ArrowLeft wraps around to tab3
    fireEvent.keyDown(tab1, { key: 'ArrowLeft' });
    expect(tab3.getAttribute('aria-selected')).toBe('true');
  });

  it('FilterChips supports aria-pressed and click/keyboard selection', () => {
    function Harness() {
      const [filter, setFilter] = useState('all');
      return (
        <FilterChips
          aria-label='Lọc trạng thái'
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: 'Tất cả' },
            { id: 'urgent', label: 'Khẩn cấp', count: 3 },
            { id: 'normal', label: 'Bình thường' },
          ]}
        />
      );
    }

    render(<Harness />);

    const chipAll = screen.getByRole('button', { name: /Tất cả/ });
    const chipUrgent = screen.getByRole('button', { name: /Khẩn cấp/ });

    expect(chipAll.getAttribute('aria-pressed')).toBe('true');
    expect(chipUrgent.getAttribute('aria-pressed')).toBe('false');

    // Click to select
    fireEvent.click(chipUrgent);
    expect(chipUrgent.getAttribute('aria-pressed')).toBe('true');
    expect(chipAll.getAttribute('aria-pressed')).toBe('false');

    // Keyboard Space/Enter to select
    fireEvent.keyDown(chipAll, { key: 'Enter' });
    expect(chipAll.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('StatusPill & WaitChip & PhaseBar', () => {
  it('renders StatusPill for each task status', () => {
    const { rerender } = render(<StatusPill status='done' />);
    expect(screen.getByText('Xong')).toBeDefined();

    rerender(<StatusPill status='review' />);
    expect(screen.getByText('Chờ duyệt')).toBeDefined();

    rerender(<StatusPill status='doing' />);
    expect(screen.getByText('Đang làm')).toBeDefined();

    rerender(<StatusPill status='fix' />);
    expect(screen.getByText('Cần sửa')).toBeDefined();

    rerender(<StatusPill status='todo' />);
    expect(screen.getByText('Chưa làm')).toBeDefined();
  });

  it('renders WaitChip with relative wait text and arrow', () => {
    const now = new Date(2026, 10, 29, 12, 0, 0);
    const twoDaysAgo = new Date(2026, 10, 27, 12, 0, 0);

    render(<WaitChip since={twoDaysAgo} now={now} locale='vi-VN' />);
    expect(screen.getByText('chờ 2 ngày ›')).toBeDefined();
  });

  it('renders PhaseBar with 3 segments and percentage width', () => {
    render(<PhaseBar phases={[100, 50, 0]} showLabels />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toBeDefined();
    expect(screen.getByText('Tiền SX 100%')).toBeDefined();
    expect(screen.getByText('Sản xuất 50%')).toBeDefined();
    expect(screen.getByText('Hậu kỳ 0%')).toBeDefined();
  });
});

describe('Charts: BarChart, StackedBarChart, LineChart, HBarList', () => {
  it('renders BarChart with goal line and last column highlighted', () => {
    const data = [
      { label: 'T41', value: 20 },
      { label: 'T42', value: 25 },
      { label: 'T43', value: 30 },
    ];
    render(<BarChart data={data} goal={28} />);
    expect(screen.getByText('Mục tiêu 28')).toBeDefined();
    expect(screen.getByText('T41')).toBeDefined();
    expect(screen.getByText('T43')).toBeDefined();
    expect(screen.getByText('30')).toBeDefined();
  });

  it('renders StackedBarChart with totals', () => {
    const data = [
      { label: 'T1', values: { a: 10, b: 20 } },
      { label: 'T2', values: { a: 15, b: 25 } },
    ];
    const series = [
      { key: 'a', label: 'Chuỗi A', tone: 'brand' as const },
      { key: 'b', label: 'Chuỗi B', tone: 'doing' as const },
    ];
    render(<StackedBarChart data={data} series={series} />);
    expect(screen.getByText('30')).toBeDefined();
    expect(screen.getByText('40')).toBeDefined();
  });

  it('renders LineChart with last point labeled', () => {
    const data = [
      { label: 'T1', value: 5 },
      { label: 'T2', value: 12 },
    ];
    render(<LineChart data={data} unit=' tr' />);
    expect(screen.getByText('12 tr')).toBeDefined();
  });

  it('renders HBarList with rows and percentages', () => {
    const items = [
      { label: 'Mục 1', value: 10, max: 20 },
      { label: 'Mục 2', value: 20, max: 20 },
    ];
    render(<HBarList items={items} />);
    expect(screen.getByText('Mục 1')).toBeDefined();
    expect(screen.getByText('Mục 2')).toBeDefined();
    expect(screen.getByText('10')).toBeDefined();
    expect(screen.getByText('20')).toBeDefined();
  });
});
