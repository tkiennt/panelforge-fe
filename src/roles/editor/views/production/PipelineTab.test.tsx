import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n';
import { PipelineTab, type PipelineTabProps } from './PipelineTab';
import type { PipelineStageDto } from '@/services/pipeline.service';
import type { StageTaskDto, StageTaskStatus, TaskGridDto } from '@/types';

const stage = (
  id: string,
  name: string,
  stageOrder: number,
  extra: Partial<PipelineStageDto> = {},
): PipelineStageDto => ({
  id,
  name,
  slug: id,
  stageOrder,
  isApprovalGate: false,
  isInitial: stageOrder === 1,
  isTerminal: false,
  isEnabled: true,
  ...extra,
});

const stages: PipelineStageDto[] = [
  stage('ink', 'Đi nét', 2),
  stage('sketch', 'Phác thảo', 1),
  stage('color', 'Tô màu', 3, { isEnabled: false }),
  stage('letter', 'Chữ', 4),
];

let seq = 0;
const task = (pipelineStageId: string, pageId: string, status: StageTaskStatus): StageTaskDto => ({
  id: `t-${++seq}`,
  pipelineStageId,
  pageId,
  status,
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
});

const grid: TaskGridDto = {
  chapterId: 'ch-12',
  stages: [],
  pages: [
    { id: 'p1', pageNumber: 1 },
    { id: 'p2', pageNumber: 2 },
    { id: 'p3', pageNumber: 3 },
  ],
  lots: [],
  tasks: [
    // Phác thảo: 2 xong, 1 chờ duyệt bố cục
    task('sketch', 'p1', 'Approved'),
    task('sketch', 'p2', 'Approved'),
    task('sketch', 'p3', 'Submitted'),
    // Đi nét: 1 xong, 1 cần sửa, 1 chưa làm
    task('ink', 'p1', 'Approved'),
    task('ink', 'p2', 'ReworkRequired'),
    task('ink', 'p3', 'Assigned'),
    // Chữ: trang 1 xong
    task('letter', 'p1', 'Approved'),
    task('letter', 'p2', 'InProgress'),
    task('letter', 'p3', 'Cancelled'),
  ],
};

const renderTab = (overrides: Partial<PipelineTabProps> = {}) => {
  const props: PipelineTabProps = {
    chapterNumber: 12,
    phase: 'production',
    stages,
    isStagesLoading: false,
    stagesError: null,
    onRetryStages: vi.fn(),
    taskGrid: grid,
    isTaskGridLoading: false,
    taskGridError: null,
    onRetryTaskGrid: vi.fn(),
    gate1StageId: 'sketch',
    onOpenReview: vi.fn(),
    onOpenScript: vi.fn(),
    ...overrides,
  };
  render(
    <I18nProvider>
      <PipelineTab {...props} />
    </I18nProvider>,
  );
  return props;
};

const stageCard = (name: string) => screen.getByText(name, { selector: 'div' }).closest('button')!;

describe('E09 · PipelineTab (chỉ xem)', () => {
  it('chương Tiền SX: EmptyState và nút Xem kịch bản', () => {
    const props = renderTab({ phase: 'preProduction', chapterNumber: 13 });
    expect(screen.getByText('Chương 13 chưa bắt đầu sản xuất.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xem kịch bản' }));
    expect(props.onOpenScript).toHaveBeenCalled();
  });

  it('tiêu đề số trang, thứ tự công đoạn theo pipeline và bỏ công đoạn tắt', () => {
    renderTab();
    expect(screen.getByText('Pipeline sản xuất · 3 trang · chỉ xem')).toBeInTheDocument();
    const names = screen.getAllByRole('button').map((b) => b.querySelector('div')?.textContent);
    expect(names).toEqual(['Phác thảo', 'Đi nét', 'Chữ']);
    expect(screen.queryByText('Tô màu')).not.toBeInTheDocument();
  });

  it('thẻ công đoạn đếm xong / sửa / chờ; công đoạn hiện tại viền accent', () => {
    renderTab();
    const sketch = stageCard('Phác thảo');
    expect(sketch).toHaveTextContent('2/3 xong');
    expect(sketch).toHaveTextContent('1 chờ');
    expect(sketch.className).toContain('border-orange-500');

    const ink = stageCard('Đi nét');
    expect(ink).toHaveTextContent('1/3 xong');
    expect(ink).toHaveTextContent('1 sửa');
    expect(ink.className).not.toContain('border-orange-500');

    // ô Cancelled không tính
    expect(stageCard('Chữ')).toHaveTextContent('1/2 xong');
  });

  it('cổng Gate 1 “Editor duyệt bố cục” viền nét đứt, đứng trước công đoạn kế và đếm chờ', () => {
    renderTab();
    const gate = screen.getByText('Editor duyệt bố cục').parentElement!;
    expect(gate.className).toContain('border-dashed');
    expect(gate).toHaveTextContent('Cổng trước Đi nét');
    expect(gate).toHaveTextContent('1 chờ');
  });

  it('không có cổng Gate 1 khi pipeline không có công đoạn Gate 1', () => {
    renderTab({ gate1StageId: null });
    expect(screen.queryByText('Editor duyệt bố cục')).not.toBeInTheDocument();
  });

  it('“Editor duyệt trang cuối” đếm trang mà mọi ô đã Approved', () => {
    renderTab();
    const finalGate = screen.getByText('Editor duyệt trang cuối').parentElement!;
    expect(finalGate).toHaveTextContent('1/3 xong');
  });

  it('chip Producer chốt theo giai đoạn chương', () => {
    renderTab();
    expect(screen.getByText('Chờ duyệt xong')).toBeInTheDocument();
  });

  it('chip Producer chốt ở Hậu kỳ', () => {
    renderTab({ phase: 'postProduction' });
    expect(screen.getByText('Chờ Producer chốt')).toBeInTheDocument();
  });

  it('bấm thẻ công đoạn mở tab Duyệt trang', () => {
    const props = renderTab();
    fireEvent.click(stageCard('Đi nét'));
    expect(props.onOpenReview).toHaveBeenCalledTimes(1);
  });
});
