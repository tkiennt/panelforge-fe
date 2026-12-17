import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { I18nProvider } from '@/lib/i18n';
import {
  storyService,
  type PlotThreadDto,
  type StoryboardLine,
  type StoryboardPanel,
} from '@/services/story.service';
import { PanelLinksColumn } from './PanelLinksColumn';
import type { StoryWriteContext } from './PanelBeatControls';

vi.mock('@/services/story.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  storyService: { addBeat: vi.fn(), retractBeat: vi.fn(), createThread: vi.fn() },
}));

const line: StoryboardLine = {
  scriptLineId: 'l1',
  lineOrder: 1,
  type: 'dialogue',
  characterName: 'Mai',
  text: 'The red box was here before me.',
  narrationMode: null,
  bibleLinks: [],
};
const panel: StoryboardPanel = {
  panelId: 'p1',
  panelNumber: 1,
  readingOrder: 1,
  direction: null,
  lines: [line],
  bibleEntries: [],
  beats: [
    {
      beatId: 'b1',
      threadId: 't1',
      threadTitle: 'The red box',
      threadKind: 'Mystery',
      beatKind: 'Hint',
      scriptLineId: 'l1',
      quotedText: 'red box',
      isRetracted: false,
    },
  ],
};
const thread = {
  id: 't1',
  title: 'The red box',
  kind: 'Mystery',
  status: 'Open',
  rowVersion: 7,
} as PlotThreadDto;

const conflict = (error: string, status = 409) =>
  new AxiosError('x', String(status), undefined, undefined, {
    status,
    statusText: '',
    data: { error },
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

function renderColumn(
  beatContext?: StoryWriteContext,
  selected: StoryboardLine | undefined = line,
) {
  render(
    <I18nProvider>
      <PanelLinksColumn
        panel={panel}
        line={selected}
        chapterBeats={[]}
        canEdit={false}
        onCreateEntry={vi.fn()}
        beatContext={beatContext}
      />
    </I18nProvider>,
  );
}

const context = (): StoryWriteContext => ({
  seriesId: 's1',
  chapterId: 'c1',
  threads: [thread],
  onChanged: vi.fn(),
});

describe('panel links column beats (MIG-12)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('attaches a beat quoting the selected line with the thread rowVersion and shows warnings', async () => {
    vi.mocked(storyService.addBeat).mockResolvedValue({
      thread: thread,
      warnings: [{ code: 'L1', message: 'raw' }],
    });
    const ctx = context();
    renderColumn(ctx);
    await userEvent.selectOptions(screen.getByLabelText('Tuyến truyện'), 't1');
    await userEvent.selectOptions(screen.getByLabelText('Dấu mốc'), 'Payoff');
    await userEvent.click(screen.getByRole('button', { name: 'Gắn dấu mốc' }));
    expect(storyService.addBeat).toHaveBeenCalledWith('s1', 't1', {
      chapterId: 'c1',
      scriptLineId: 'l1',
      quotedText: 'The red box was here before me.',
      beatKind: 'Payoff',
      rowVersion: 7,
    });
    expect(
      await screen.findByText('Dấu mốc trả tuyến đứng trước dấu mốc thiết lập theo thứ tự đọc.'),
    ).toBeInTheDocument();
    expect(ctx.onChanged).toHaveBeenCalled();
  });

  it('opens a new thread with Setup on the line', async () => {
    vi.mocked(storyService.createThread).mockResolvedValue({ thread, warnings: [] });
    renderColumn(context());
    await userEvent.selectOptions(screen.getByLabelText('Tuyến truyện'), 'new');
    await userEvent.type(screen.getByLabelText(/Tên tuyến/), 'Lost letter');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo tuyến từ dòng' }));
    expect(storyService.createThread).toHaveBeenCalledWith('s1', {
      title: 'Lost letter',
      kind: 'Foreshadowing',
      setup: { chapterId: 'c1', scriptLineId: 'l1', quotedText: 'The red box was here before me.' },
    });
  });

  it('shows a 409 error inline, keeps the picks and refetches without retrying', async () => {
    vi.mocked(storyService.addBeat).mockRejectedValue(
      conflict('Tuyến đã có dấu mốc trên dòng này.'),
    );
    const ctx = context();
    renderColumn(ctx);
    await userEvent.selectOptions(screen.getByLabelText('Tuyến truyện'), 't1');
    await userEvent.click(screen.getByRole('button', { name: 'Gắn dấu mốc' }));
    expect(await screen.findByText('Tuyến đã có dấu mốc trên dòng này.')).toBeInTheDocument();
    expect(screen.getByLabelText('Tuyến truyện')).toHaveValue('t1');
    expect(ctx.onChanged).toHaveBeenCalledTimes(1);
    expect(storyService.addBeat).toHaveBeenCalledTimes(1);
  });

  it('retracts a beat only with a reason', async () => {
    vi.mocked(storyService.retractBeat).mockResolvedValue({ thread, warnings: [] });
    renderColumn(context());
    const beats = screen.getByText('Dấu mốc tuyến').closest('section')!;
    await userEvent.click(within(beats).getByRole('button', { name: 'Rút dấu mốc' }));
    const submit = within(beats).getByRole('button', { name: 'Rút dấu mốc' });
    expect(submit).toBeDisabled();
    await userEvent.type(within(beats).getByLabelText(/Lý do/), 'Wrong line');
    await userEvent.click(submit);
    expect(storyService.retractBeat).toHaveBeenCalledWith('s1', 't1', 'b1', 'Wrong line', 7);
  });

  it('asks to save first when the line has no saved id', () => {
    renderColumn(context(), { ...line, scriptLineId: null });
    expect(screen.getByText('Dòng chưa lưu. Lưu kịch bản rồi gắn liên kết.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Gắn dấu mốc' })).not.toBeInTheDocument();
  });

  it('shows beats without attach or retract controls to other roles', () => {
    renderColumn(undefined);
    expect(screen.getByText('The red box')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rút dấu mốc' })).not.toBeInTheDocument();
    expect(screen.queryByText('Gắn dấu mốc tuyến')).not.toBeInTheDocument();
  });
});
