import type { ComponentProps } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/lib/i18n';
import type { SeriesDto } from '@/services/series.service';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { languageService } from '@/services/language.service';
import { EditSeriesModal } from './SeriesModals';

const CATALOG = [
  {
    code: 'vi',
    nativeName: 'Tiếng Việt',
    nameVi: 'Tiếng Việt',
    nameEn: 'Vietnamese',
    isOriginal: true,
  },
  { code: 'en', nativeName: 'English', nameVi: 'Tiếng Anh', nameEn: 'English', isOriginal: false },
  { code: 'ja', nativeName: '日本語', nameVi: 'Tiếng Nhật', nameEn: 'Japanese', isOriginal: false },
];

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
    vi.spyOn(languageService, 'getContentLanguages').mockResolvedValue(CATALOG);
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
    vi.spyOn(languageService, 'getContentLanguages').mockResolvedValue(CATALOG);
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

describe('EditSeriesModal languages (TASK-56.3)', () => {
  beforeEach(() => {
    localStorage.setItem('panelforge_lang', 'vi');
    vi.spyOn(languageService, 'getContentLanguages').mockResolvedValue(CATALOG);
  });

  it('lists release languages from the catalog with the original fixed to Vietnamese', async () => {
    const user = userEvent.setup();
    const onReleaseLanguagesChange = vi.fn();
    render(
      modal(
        editProps({
          originalLanguage: 'vi',
          releaseLanguages: ['vi', 'en'],
          onReleaseLanguagesChange,
        }),
      ),
    );

    const ja = await screen.findByRole('checkbox', { name: /Tiếng Nhật \(JA\)/ });
    expect(ja).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Tiếng Việt \(VI\)/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Tiếng Anh \(EN\)/ })).toBeChecked();
    expect(screen.queryByRole('combobox', { name: /Ngôn Ngữ Gốc/i })).not.toBeInTheDocument();

    await user.click(ja);
    expect(onReleaseLanguagesChange).toHaveBeenCalledWith(['vi', 'en', 'ja']);
  });
});
