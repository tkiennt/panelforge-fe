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
  direction: 2,
  onDirectionChange: vi.fn(),
  colorMode: 'FullColor',
  onColorModeChange: vi.fn(),
  colorFirstPageCount: 4,
  onColorFirstPageCountChange: vi.fn(),
  genre: 'Shonen / Action',
  onGenreChange: vi.fn(),
  synopsis: '',
  onSynopsisChange: vi.fn(),
  storyArc: '',
  onStoryArcChange: vi.fn(),
  pipelineTemplates: [],
  templateId: '',
  onTemplateIdChange: vi.fn(),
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

  it('hides the pipeline template while AI image generation is enabled', () => {
    const { rerender } = render(modal(createProps({ aiImageEnabled: true })));

    expect(screen.queryByLabelText('Mẫu quy trình')).not.toBeInTheDocument();

    rerender(modal(createProps({ aiImageEnabled: false })));

    expect(screen.getByLabelText('Mẫu quy trình')).toBeInTheDocument();
  });
});
