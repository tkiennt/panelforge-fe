import type React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  ConsistencyChecks,
  PageStageList,
  ReturnTaskForm,
  ReviewChecklist,
} from './PageReviewTools';
import { assignmentService } from '@/services/assignment.service';
import { renderWithProviders } from '@/roles/editor/test-utils';
import type { PanelDto, StageTaskDto, StageTaskStatus, TaskGridStageDto } from '@/types';

vi.mock('@/services/assignment.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/assignment.service')>()),
  assignmentService: {
    reopenStageTask: vi.fn(),
    requestStageTaskChanges: vi.fn(),
    runConsistencyCheck: vi.fn(),
    runVisualConsistencyCheck: vi.fn(),
    getVisualConsistencyReport: vi.fn(),
  },
}));

const renderUi = (ui: React.ReactElement) => renderWithProviders(ui, { path: '/', url: '/' });

const stage = (id: string, name: string, allowedRole: string): TaskGridStageDto => ({
  id,
  name,
  stageOrder: 1,
  allowedRole,
  isApprovalGate: false,
  granularity: 'Page',
  isEnabled: true,
  prerequisiteStageIds: [],
});
const task = (
  id: string,
  pipelineStageId: string,
  status: StageTaskStatus,
  extra: Partial<StageTaskDto> = {},
): StageTaskDto => ({
  id,
  pipelineStageId,
  pageId: 'p-1',
  status,
  assigneeUserId: 'artist-1',
  isInputOutdated: false,
  isStartable: true,
  rowVersion: 1,
  ...extra,
});
const panel = (n: number): PanelDto => ({
  id: `panel-${n}`,
  pageId: 'p-1',
  panelNumber: n,
  boundingBox: '{}',
  readingOrder: n,
  createdAt: '2026-11-01T00:00:00Z',
});

const stages = [stage('ink', 'Đi nét', 'Artist'), stage('letter', 'Đặt chữ', 'Letterer')];
const base = {
  chapterId: 'ch-1',
  stages,
  panels: [panel(1), panel(2)],
  onSuccess: vi.fn(),
  onError: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('PageStageList', () => {
  const renderList = (tasks: StageTaskDto[], canReopen = true) =>
    renderUi(
      <PageStageList
        {...base}
        tasks={tasks}
        pageNumber={3}
        memberNamesMap={new Map([['artist-1', 'Hà']])}
        canReopen={canReopen}
      />,
    );

  it('mở lại ô đã duyệt, bắt buộc có lý do', async () => {
    vi.mocked(assignmentService.reopenStageTask).mockResolvedValue({} as never);
    renderList([task('t-ink', 'ink', 'Approved')]);
    expect(screen.getByText(/Hà/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('reopen-stage-t-ink'));

    const confirm = screen.getByTestId('reopen-stage-task-confirm-btn');
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByTestId('reopen-stage-task-reason-input'), {
      target: { value: 'Sai trang phục' },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(assignmentService.reopenStageTask).toHaveBeenCalledWith(
        'ch-1',
        't-ink',
        'Sai trang phục',
        undefined,
        undefined,
      ),
    );
    expect(base.onSuccess).toHaveBeenCalled();
  });

  it('409 sau Gate 3: giữ form và báo cần Producer mở lại chương', async () => {
    vi.mocked(assignmentService.reopenStageTask).mockRejectedValue({
      status: 409,
      message: 'Khoá',
    });
    renderList([task('t-ink', 'ink', 'Approved')]);
    fireEvent.click(screen.getByTestId('reopen-stage-t-ink'));
    fireEvent.change(screen.getByTestId('reopen-stage-task-reason-input'), {
      target: { value: 'Sai nét' },
    });
    fireEvent.click(screen.getByTestId('reopen-stage-task-confirm-btn'));
    expect(await screen.findByText(/Gate 3/)).toBeInTheDocument();
    expect(base.onError).toHaveBeenCalled();
  });

  it('không cho mở lại ô chưa duyệt, ô có đầu vào đã đổi, hoặc khi chỉ được xem', () => {
    const { unmount } = renderList([
      task('t-ink', 'ink', 'Submitted'),
      task('t-letter', 'letter', 'Approved', { isInputOutdated: true }),
    ]);
    expect(screen.queryByTestId(/^reopen-stage-t-/)).not.toBeInTheDocument();
    unmount();
    renderList([task('t-ink', 'ink', 'Approved')], false);
    expect(screen.queryByTestId('reopen-stage-t-ink')).not.toBeInTheDocument();
  });
});

describe('ReturnTaskForm', () => {
  const renderForm = (tasks: StageTaskDto[], onRegionsSent = vi.fn(), onDirtyChange = vi.fn()) => {
    const view = renderUi(
      <ReturnTaskForm
        {...base}
        tasks={tasks}
        currentUserId='editor-1'
        regions={[{ id: 'r1', panelId: 'panel-2', box: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } }]}
        onRegionsSent={onRegionsSent}
        onDirtyChange={onDirtyChange}
      />,
    );
    return { ...view, onRegionsSent, onDirtyChange };
  };
  const pickPanel = (id: string) =>
    fireEvent.click(within(screen.getByTestId(`return-items-panel-${id}`)).getByRole('checkbox'));

  it('trả đúng ô đã chọn, đúng lớp, nhận xét từng khung kèm vùng khoanh', async () => {
    vi.mocked(assignmentService.requestStageTaskChanges).mockResolvedValue({} as never);
    const { onRegionsSent, onDirtyChange } = renderForm([
      task('t-ink', 'ink', 'Submitted'),
      task('t-letter', 'letter', 'Submitted'),
    ]);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 't-letter' } });
    const submit = screen.getByRole('button', { name: 'Trả về' });
    expect(submit).toBeDisabled();
    pickPanel('panel-2');
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/khung 2/i, { selector: 'textarea' }), {
      target: { value: 'Chữ che mặt' },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(submit);

    await waitFor(() =>
      expect(assignmentService.requestStageTaskChanges).toHaveBeenCalledWith(
        'ch-1',
        't-letter',
        expect.objectContaining({
          comment: null,
          items: [
            {
              panelId: 'panel-2',
              layer: 'Lettering',
              comment: 'Chữ che mặt',
              region: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
            },
          ],
        }),
      ),
    );
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false));
    expect(onRegionsSent).toHaveBeenCalledWith(['panel-2']);
  });

  it('giữ nháp chưa gửi khi mở lại trang', () => {
    const tasks = [task('t-ink', 'ink', 'Submitted')];
    const { unmount } = renderForm(tasks);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 't-ink' } });
    pickPanel('panel-1');
    unmount();
    renderForm(tasks);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 't-ink' } });
    expect(
      within(screen.getByTestId('return-items-panel-panel-1')).getByRole('checkbox'),
    ).toBeChecked();
  });

  it('ẩn khi chỉ còn ô của mình, ô người khác đang duyệt hoặc ô đã duyệt', () => {
    renderForm([
      task('a', 'ink', 'Submitted', { assigneeUserId: 'editor-1' }),
      task('b', 'ink', 'UnderReview', { reviewerUserId: 'editor-2' }),
      task('c', 'letter', 'Approved'),
    ]);
    expect(screen.queryByTestId('return-task-form')).not.toBeInTheDocument();
  });
});

describe('ConsistencyChecks', () => {
  it('chạy hai loại kiểm tra và mở đúng trang có khung lệch', async () => {
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue({
      totalEvaluated: 5,
      passedCount: 4,
      deviationCount: 1,
      deviations: [
        {
          findingId: 'f1',
          isDeviation: true,
          status: 'Open',
          characterName: 'Aiko',
          pageNumber: 3,
          panelNumber: 2,
          similarityScore: 0.62,
        },
        { findingId: 'f2', isDeviation: true, status: 'Ignored', characterName: 'Ren' },
      ],
    } as never);
    vi.mocked(assignmentService.runVisualConsistencyCheck).mockResolvedValue({} as never);
    vi.mocked(assignmentService.runConsistencyCheck).mockResolvedValue({
      newCount: 1,
      openCount: 2,
    } as never);
    const onOpenPage = vi.fn();
    renderUi(
      <ConsistencyChecks
        chapterId='ch-1'
        canRun
        onOpenPage={onOpenPage}
        onSuccess={base.onSuccess}
        onError={base.onError}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Khung 3.2' }));
    expect(onOpenPage).toHaveBeenCalledWith(3);
    expect(screen.queryByText('Ren')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('run-visual-check'));
    await waitFor(() =>
      expect(assignmentService.runVisualConsistencyCheck).toHaveBeenCalledWith('ch-1', 0.75),
    );
    await waitFor(() => expect(screen.getByTestId('run-script-check')).toBeEnabled());
    fireEvent.click(screen.getByTestId('run-script-check'));
    await waitFor(() => expect(assignmentService.runConsistencyCheck).toHaveBeenCalledWith('ch-1'));
  });
});

describe('ConsistencyChecks — ảnh của độ lệch', () => {
  it('chỉ hiện character sheet và ảnh đã chấm khi mở mục ảnh', async () => {
    vi.mocked(assignmentService.getVisualConsistencyReport).mockResolvedValue({
      totalEvaluated: 1,
      passedCount: 0,
      deviationCount: 1,
      deviations: [
        {
          findingId: 'f1',
          chapterId: 'ch-1',
          isDeviation: true,
          status: 'Open',
          characterName: 'Aiko',
          similarityScore: 0.62,
          characterSheetImageUrl: 'https://img.test/sheet.png',
          artworkUrl: 'https://img.test/art.png',
        },
      ],
    } as never);
    renderUi(
      <ConsistencyChecks
        chapterId='ch-1'
        canRun={false}
        onSuccess={base.onSuccess}
        onError={base.onError}
      />,
    );
    const item = await screen.findByTestId('visual-deviation-f1');
    expect(within(item).queryByRole('img')).not.toBeInTheDocument();

    fireEvent.click(within(item).getByText('Xem ảnh đã chấm'));
    expect(await within(item).findByRole('img', { name: 'Character sheet' })).toHaveAttribute(
      'src',
      'https://img.test/sheet.png',
    );
    expect(within(item).getByRole('img', { name: 'Ảnh cũ đã chấm' })).toHaveAttribute(
      'src',
      'https://img.test/art.png',
    );
  });
});

describe('ReviewChecklist', () => {
  it('nhớ dấu tích theo chương', () => {
    const { unmount } = renderUi(<ReviewChecklist chapterId='ch-1' />);
    fireEvent.click(screen.getByLabelText('Thoại đúng kịch bản'));
    unmount();
    renderUi(<ReviewChecklist chapterId='ch-1' />);
    expect(screen.getByLabelText('Thoại đúng kịch bản')).toBeChecked();
    expect(screen.getByText('Danh sách tự kiểm (1/5)')).toBeInTheDocument();
  });
});
