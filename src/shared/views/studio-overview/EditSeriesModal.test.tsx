import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import type { SeriesDto } from '@/services/series.service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditSeriesModal } from './SeriesModals';

const series = { id: 's1', title: 'Trang Giấy Trắng', colorMode: 'FullColor' } as SeriesDto;

const editProps = (
  overrides: Partial<ComponentProps<typeof EditSeriesModal>> = {},
): ComponentProps<typeof EditSeriesModal> => ({
  series,
  onClose: vi.fn(),
  onSubmit: vi.fn(),
  title: series.title,
  onTitleChange: vi.fn(),
  synopsis: '',
  onSynopsisChange: vi.fn(),
  storyArc: '',
  onStoryArcChange: vi.fn(),
  genre: 'Action / Sci-Fi',
  onGenreChange: vi.fn(),
  format: 'Manga (B&W Standard)',
  onFormatChange: vi.fn(),
  direction: 0,
  onDirectionChange: vi.fn(),
  schedule: '',
  onScheduleChange: vi.fn(),
  isCompleted: false,
  onCompletedChange: vi.fn(),
  colorMode: 'FullColor',
  onColorModeChange: vi.fn(),
  colorFirstPageCount: 4,
  onColorFirstPageCountChange: vi.fn(),
  updating: false,
  ...overrides,
});

const modal = (props: ComponentProps<typeof EditSeriesModal>) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider>
      <EditSeriesModal {...props} />
    </I18nProvider>
  </QueryClientProvider>
);

describe('EditSeriesModal colour mode', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('shows the current colour mode and reports a change', async () => {
    const user = userEvent.setup();
    const onColorModeChange = vi.fn();
    render(modal(editProps({ onColorModeChange })));

    expect(screen.getByRole('radio', { name: /Có màu/i })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Không màu/i }));

    expect(onColorModeChange).toHaveBeenCalledWith('Monochrome');
  });

  it('edits the page count for colour-first-pages mode', async () => {
    const user = userEvent.setup();
    const onColorFirstPageCountChange = vi.fn();
    render(
      modal(
        editProps({
          colorMode: 'ColorFirstPages',
          colorFirstPageCount: 4,
          onColorFirstPageCountChange,
        }),
      ),
    );

    const input = screen.getByLabelText('Số trang màu đầu mỗi chương');
    await user.type(input, '2');

    expect(onColorFirstPageCountChange).toHaveBeenLastCalledWith(42);
  });

  it('hides the colour choice when no handler is given', () => {
    render(modal(editProps({ onColorModeChange: undefined })));

    expect(screen.queryByRole('radio', { name: /Không màu/i })).not.toBeInTheDocument();
  });
});

describe('EditSeriesModal reading direction', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('maps options to the backend ReadingDirection enum', async () => {
    const user = userEvent.setup();
    const onDirectionChange = vi.fn();
    render(modal(editProps({ direction: 0, onDirectionChange })));

    const select = screen.getByLabelText('Hướng Đọc');
    expect(select).toHaveDisplayValue('Phải sang Trái (Manga RTL)');

    await user.selectOptions(select, 'Trái sang Phải (Comic LTR)');
    expect(onDirectionChange).toHaveBeenLastCalledWith(1);
    expect(select.querySelectorAll('option')).toHaveLength(2);
  });

  it('locks the reading direction once the series has chapters', () => {
    render(modal(editProps({ direction: 0, directionLocked: true })));

    expect(screen.getByLabelText('Hướng Đọc')).toBeDisabled();
    expect(
      screen.getByText('Series đã có chương nên không đổi được hướng đọc.'),
    ).toBeInTheDocument();
  });

  it('edits the reader layout apart from the direction', async () => {
    const user = userEvent.setup();
    const onReaderLayoutChange = vi.fn();
    render(modal(editProps({ readerLayout: 'VerticalScroll', onReaderLayoutChange })));

    const select = screen.getByLabelText('Kiểu hiển thị');
    expect(select).toHaveDisplayValue('Cuộn dọc');
    await user.selectOptions(select, 'Lật trang');
    expect(onReaderLayoutChange).toHaveBeenLastCalledWith('Paged');
  });
});

describe('EditSeriesModal AI switch (plan 28 AIU-11)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('hides the switch when the caller is not the Producer', () => {
    render(modal(editProps({ aiEnabled: true })));

    expect(screen.queryByTestId('edit-series-ai-enabled')).not.toBeInTheDocument();
  });

  it('shows the current state with its description and reports turning AI off', async () => {
    const user = userEvent.setup();
    const onAiEnabledChange = vi.fn();
    render(modal(editProps({ aiEnabled: true, onAiEnabledChange })));

    const toggle = screen.getByRole('checkbox', { name: 'Cho phép dùng AI trong Series này' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveAccessibleDescription(/không gọi được AI để viết, rút gọn thoại, dịch/);

    await user.click(toggle);
    expect(onAiEnabledChange).toHaveBeenLastCalledWith(false);
  });

  it('shows AI as off for a series the Producer turned off', () => {
    render(modal(editProps({ aiEnabled: false, onAiEnabledChange: vi.fn() })));

    expect(screen.getByTestId('edit-series-ai-enabled')).not.toBeChecked();
  });
});

describe('EditSeriesModal AI image switch (TASK-445 / Q45)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('hides the AI image switch when the caller is not the Producer', () => {
    render(modal(editProps({ aiImageLevel: 'DraftPerStep' })));

    expect(screen.queryByTestId('edit-series-ai-image-switch')).not.toBeInTheDocument();
  });

  it('toggles aiImageLevel between Off and DraftPerStep for Producer', async () => {
    const user = userEvent.setup();
    const onAiImageLevelChange = vi.fn();
    render(modal(editProps({ aiImageLevel: 'Off', onAiImageLevelChange })));

    const toggle = screen.getByTestId('edit-series-ai-image-switch');
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(onAiImageLevelChange).toHaveBeenLastCalledWith('DraftPerStep');
  });

  it('shows checked state for DraftPerStep and reports Off when turned off', async () => {
    const user = userEvent.setup();
    const onAiImageLevelChange = vi.fn();
    render(modal(editProps({ aiImageLevel: 'DraftPerStep', onAiImageLevelChange })));

    const toggle = screen.getByTestId('edit-series-ai-image-switch');
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(onAiImageLevelChange).toHaveBeenLastCalledWith('Off');
  });

  it('shows the legacy SuggestOnly notice and disables when admin turned AI images off', () => {
    render(
      modal(
        editProps({
          series: { ...series, aiImageDisabledByAdmin: true },
          aiImageLevel: 'SuggestOnly',
          onAiImageLevelChange: vi.fn(),
        }),
      ),
    );

    expect(screen.getByTestId('edit-series-ai-legacy-suggest')).toBeInTheDocument();
    expect(screen.getByTestId('edit-series-ai-image-switch')).toBeDisabled();
  });
});
