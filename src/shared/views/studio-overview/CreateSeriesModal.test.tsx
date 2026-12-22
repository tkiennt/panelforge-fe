import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import { CreateSeriesModal } from './SeriesModals';

const createProps = (
  overrides: Partial<ComponentProps<typeof CreateSeriesModal>> = {},
): ComponentProps<typeof CreateSeriesModal> => ({
  isOpen: true,
  onClose: vi.fn(),
  onSubmit: vi.fn(),
  title: '',
  onTitleChange: vi.fn(),
  format: 'WEBTOON',
  onFormatChange: vi.fn(),
  onDirectionChange: vi.fn(),
  colorMode: 'FullColor',
  onColorModeChange: vi.fn(),
  colorFirstPageCount: 4,
  onColorFirstPageCountChange: vi.fn(),
  genre: 'Shonen / Action',
  onGenreChange: vi.fn(),
  synopsis: '',
  onSynopsisChange: vi.fn(),
  creating: false,
  ...overrides,
});

const modal = (props: ComponentProps<typeof CreateSeriesModal>) => (
  <I18nProvider>
    <CreateSeriesModal {...props} />
  </I18nProvider>
);

describe('CreateSeriesModal', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
  });

  it('renders the three colour options and reports the selected mode', async () => {
    const user = userEvent.setup();
    const onColorModeChange = vi.fn();
    render(modal(createProps({ onColorModeChange })));

    expect(screen.getByRole('radio', { name: /Không màu/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Có màu/i })).toBeInTheDocument();
    const firstPages = screen.getByRole('radio', { name: /Màu vài trang đầu/i });

    await user.click(firstPages);

    expect(onColorModeChange).toHaveBeenCalledWith('ColorFirstPages');
  });

  it('offers only the manual mode: no AI image level choice (spec V3 §6.3 X12)', () => {
    render(modal(createProps()));

    expect(screen.queryByText(/AI/)).not.toBeInTheDocument();
  });

  it('shows the page-count input only for colour-first-pages mode', () => {
    const { rerender } = render(modal(createProps()));

    expect(screen.queryByLabelText('Số trang màu đầu mỗi chương')).not.toBeInTheDocument();

    rerender(modal(createProps({ colorMode: 'ColorFirstPages' })));

    const input = screen.getByLabelText('Số trang màu đầu mỗi chương');
    expect(input).toHaveAttribute('type', 'number');
    expect(input).toHaveAttribute('min', '1');
    expect(input).toHaveAttribute('max', '100');
    expect(input).toBeRequired();
  });

  it('picking a format presets direction and reader layout separately', async () => {
    const user = userEvent.setup();
    const onDirectionChange = vi.fn();
    const onReaderLayoutChange = vi.fn();
    render(modal(createProps({ format: 'WEBTOON', onDirectionChange, onReaderLayoutChange })));

    await user.click(screen.getByRole('radio', { name: /Manga khổ B5/i }));
    expect(onDirectionChange).toHaveBeenLastCalledWith(0);
    expect(onReaderLayoutChange).toHaveBeenLastCalledWith('Paged');
  });

  it('offers only RTL/LTR as direction and a separate reader layout choice', async () => {
    const user = userEvent.setup();
    const onReaderLayoutChange = vi.fn();
    render(modal(createProps({ direction: 1, readerLayout: 'Paged', onReaderLayoutChange })));

    const direction = screen.getByLabelText('Hướng Đọc');
    expect(direction.querySelectorAll('option')).toHaveLength(2);

    await user.selectOptions(screen.getByLabelText('Kiểu hiển thị'), 'Cuộn dọc');
    expect(onReaderLayoutChange).toHaveBeenLastCalledWith('VerticalScroll');
  });

  it('shows the AI image switch when onAiImageEnabledChange is passed and reports toggles', async () => {
    const user = userEvent.setup();
    const onAiImageEnabledChange = vi.fn();
    render(modal(createProps({ aiImageEnabled: false, onAiImageEnabledChange })));

    const toggle = screen.getByTestId('create-series-ai-image-switch');
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(onAiImageEnabledChange).toHaveBeenLastCalledWith(true);
  });

  it('hides the AI image switch when no handler is passed', () => {
    render(modal(createProps()));

    expect(screen.queryByTestId('create-series-ai-image-switch')).not.toBeInTheDocument();
  });
});
